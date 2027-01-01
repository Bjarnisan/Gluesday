/**
 * Die-cut sticker (GLU-128): turns a piece source into a sticker source. The cut outline becomes stickerOutline(contour,
 * outlineMm), machine-clean at every skill (a die does the cutting, not a hand: laser tool, top skill, no roughness, no margin),
 * and the border between the picture's contour and that outline is printed on the backing (white vinyl, or clear film shown as
 * a faint cool white that is see-through where there is no ink: look.paper.clearFilm, read by the piece shader's u_clear). Layers without a sticker never get
 * here, so their outputs are unchanged.
 */
import { handSkill } from '../model/tasks';
import type { PieceSource, Raster, Ring } from './types';
import type { StickerAttr } from '../model/sticker';
import { offsetOuter, stickerOutline, stickerRim, stickerBacking, STICKER_LINER_MARGIN_MM } from '../model/sticker';
import { defaultPressing } from '../glue/contact';
import { contourFromAlpha } from '../model/stickerContour';
import { rasterizeCoverage } from '../geometry';

/** Colour of the backing (the border material). */
export const STICKER_BACKING_COLOR: Record<StickerAttr['backing'], string> = { white: '#fbfbf8', clear: '#eef3f5' };

/** Colour of the peel-off backing sheet (cream silicone paper: set apart from the white vinyl on it). */
export const STICKER_LINER_COLOR = '#e7dcc0';

const shift =(rings: readonly Ring[], d: number): Ring[] => rings.map((r) => r.map((p) => [p[0] + d, p[1] + d] as [number, number]));

/** The picture's own contour in mask px: the exact outline when the source has one, else the cleaned trace of its mask. */
export function sourceContour(src: PieceSource): Ring[] {
  if (src.outline && src.outline.length) return src.outline;
  return contourFromAlpha(src.mask.data, src.mask.width, src.mask.height);
}

/** Supersampling of the picture's clip: 2x, 1 (none) once the 2x canvas would pass about 16 megapixels. */
export function stickerSupersample(w: number, h: number): number {
  return w * h * 4 <= 16_000_000 ? 2 : 1;
}

/** How thick a vinyl sticker is, mm. */
const VINYL_MM = 0.15;
/** Glues a sticker does not need: it has its own adhesive. Pads, tape, hot glue and thread stay, as ways to fix it otherwise. */
const WET_GLUES = new Set(['glue-stick', 'pva', 'rubber-cement', 'spray']);

/**
 * How well a sticker was rubbed down, 0..1: the maker's skill, moved by a Pressing that was set (glue.pressingV 2).
 * God-like never leaves anything under it.
 */
export function rubbedDown(skill: number, glue: PieceSource['look']['glue']): number {
  if (skill >= 1) return 1;
  const p = glue.pressingV === 2 && typeof glue.pressing === 'number' ? glue.pressing - defaultPressing(skill) : 0;
  return Math.min(1, Math.max(0, skill + p));
}

/** A copy of `src` as a die-cut sticker; `src` itself when no contour can be found. */
export function applySticker(src: PieceSource, sticker: StickerAttr, pxPerMm: number): PieceSource {
  const contour = sourceContour(src);
  if (!contour.length || !(pxPerMm > 0)) return src;
  // the offset works in mm (its grid cell sizes are mm); the sources are in build px
  const mmRings = contour.map((r) => r.map((p) => [p[0] / pxPerMm, p[1] / pxPerMm] as [number, number]));
  const newer = sticker.v === 2 || sticker.v === 3;
  const dieMm = newer ? stickerRim(mmRings, sticker.outlineMm) : stickerOutline(mmRings, sticker.outlineMm);
  const grown = dieMm.map((r) => r.map((p) => [p[0] * pxPerMm, p[1] * pxPerMm] as [number, number]));
  if (!grown.length) return src;
  // peel-off liner (optional): the backing sheet, bigger than the die-cut by STICKER_LINER_MARGIN_MM; it becomes the piece's own
  // outline, with the die-cut shown as a thin cut line on it (undefined = no liner: every output below is the old one)
  const linerPx = sticker.liner
    ? (newer ? offsetOuter(dieMm, STICKER_LINER_MARGIN_MM) : stickerBacking(mmRings, sticker)).map((r) => r.map((p) => [p[0] * pxPerMm, p[1] * pxPerMm] as [number, number]))
    : undefined;
  const useLiner = !!linerPx && linerPx.length > 0;
  const pad = Math.ceil((sticker.outlineMm + (useLiner ? STICKER_LINER_MARGIN_MM : 0)) * pxPerMm) + 3;
  const w = src.mask.width + 2 * pad;
  const h = src.mask.height + 2 * pad;
  const outline = shift(useLiner ? linerPx! : grown, pad);
  const cov = rasterizeCoverage(outline, w, h);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(cov[i] * 255);
  const mask: Raster = { width: w, height: h, data };
  const f = src.fill;
  // the picture only inside its own contour; the rest of the sticker shows the backing
  const paintPicture = (ctx: OffscreenCanvasRenderingContext2D) => {
    ctx.save();
    ctx.translate(pad, pad);
    const path = new Path2D();
    for (const r of contour) {
      r.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
      path.closePath();
    }
    ctx.clip(path, 'evenodd');
    if (f.kind === 'image') {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(f.image, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
    } else if (f.kind === 'color') {
      ctx.fillStyle = f.color;
      ctx.fillRect(-pad, -pad, w, h);
    } else f.draw(ctx, src.mask.width, src.mask.height);
    ctx.restore();
  };
  // The inner picture / border edge: the picture is clipped and drawn at STICKER_SUPERSAMPLE x, then scaled down onto the sheet,
  // so the edge carries intermediate alpha instead of stair-steps (the clip alone is a hard edge on some canvases). Very large
  // stickers skip it (memory); the output size and the mask are unchanged either way.
  const ss = stickerSupersample(w, h);
  const ringPath = (rings: readonly Ring[]): Path2D => {
    const path = new Path2D();
    for (const r of rings) {
      r.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
      path.closePath();
    }
    return path;
  };
  // the backing paper under the whole sticker: liner paper out to the liner outline, the vinyl border inside the die-cut (a clear
  // film shows the liner through it), and the die-cut as a thin cut line
  const paintLiner = (ctx: OffscreenCanvasRenderingContext2D) => {
    ctx.save();
    ctx.translate(pad, pad);
    ctx.fillStyle = STICKER_LINER_COLOR;
    ctx.fill(ringPath(linerPx!), 'nonzero');
    const die = ringPath(grown);
    if (sticker.backing === 'white') {
      ctx.fillStyle = STICKER_BACKING_COLOR.white;
      ctx.fill(die, 'nonzero');
    }
    // the die's kiss cut into the liner: a narrow groove, dark on the side away from the light, its other lip catching it
    const cut = Math.max(1, 0.12 * pxPerMm);
    ctx.lineWidth = cut;
    ctx.save();
    ctx.translate(cut * 0.6, cut * 0.6);
    ctx.strokeStyle = 'rgba(255,253,245,0.9)';
    ctx.stroke(die);
    ctx.restore();
    ctx.strokeStyle = 'rgba(96,84,60,0.75)';
    ctx.stroke(die);
    ctx.restore();
  };
  const draw = (ctx: OffscreenCanvasRenderingContext2D) => {
    if (useLiner) paintLiner(ctx);
    if (ss <= 1 || typeof OffscreenCanvas === 'undefined') return paintPicture(ctx);
    const big = new OffscreenCanvas(w * ss, h * ss);
    const bctx = big.getContext('2d');
    if (!bctx) return paintPicture(ctx);
    bctx.scale(ss, ss);
    paintPicture(bctx);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(big, 0, 0, w * ss, h * ss, 0, 0, w, h);
    ctx.restore();
  };
  // gloss 0..1 rides on the paper's existing gloss override (the renderer reads paper.gloss ?? the paper type's own)
  const look = {
    ...src.look,
    ...(newer && WET_GLUES.has(src.look.glue.type) ? { glue: { ...src.look.glue, type: 'none' as const, lift: 0, mess: 0 } } : {}),
    cut: { ...src.look.cut, tool: 'laser' as const, skill: 1, roughness: 0, marginMm: 0, fillHoles: true as const },
    // vinyl is a smooth film: no crumple, no wear, and the coated photo base (no fibre, no bump) so gloss reads as laminate not foil
    paper: {
      ...src.look.paper,
      type: 'glossy-photo' as const,
      wrinkle: 0,
      aging: 0,
      gloss: Math.min(1, Math.max(0, sticker.gloss)),
      // clear film: the albedo alpha keeps the ink coverage (see drawFillBase / buildAlbedo) and the shader makes the rest see-through
      ...(sticker.backing === 'clear' ? { clearFilm: true, filmSkill: src.look.cut.skill } : {}),
      // (clear film has its own trapped air, sticker/filmContact.ts; one still on its backing sheet has none yet)
      ...(newer ? { vinyl: sticker.backing === 'white' && !useLiner ? rubbedDown(handSkill(src.look, 'gluing'), src.look.glue) : 1, thicknessMm: VINYL_MM } : {}),
      ...(sticker.v === 3 ? { evenSheen: true as const } : {}),
    },
  };
  return {
    ...src,
    mask,
    outline,
    originX: src.originX - pad,
    originY: src.originY - pad,
    fill: { kind: 'printed', paperColor: STICKER_BACKING_COLOR[sticker.backing], draw },
    look,
    marginMm: 0,
  };
}
