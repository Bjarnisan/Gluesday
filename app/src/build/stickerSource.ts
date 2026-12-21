/**
 * Die-cut sticker (GLU-128): turns a piece source into a sticker source. The cut outline becomes stickerOutline(contour,
 * outlineMm), machine-clean at every skill (a die does the cutting, not a hand: laser tool, top skill, no roughness, no margin),
 * and the border between the picture's contour and that outline is printed on the backing (white vinyl, or clear film shown as
 * a faint cool white: the renderer has no see-through paper, so no shader work is needed). Layers without a sticker never get
 * here, so their outputs are unchanged.
 */
import type { PieceSource, Raster, Ring } from './types';
import type { StickerAttr } from '../model/sticker';
import { stickerOutline } from '../model/sticker';
import { contourFromAlpha } from '../model/stickerContour';
import { rasterizeCoverage } from '../geometry';

/** Colour of the backing (the border material). */
export const STICKER_BACKING_COLOR: Record<StickerAttr['backing'], string> = { white: '#fbfbf8', clear: '#eef3f5' };

const shift = (rings: readonly Ring[], d: number): Ring[] => rings.map((r) => r.map((p) => [p[0] + d, p[1] + d] as [number, number]));

/** The picture's own contour in mask px: the exact outline when the source has one, else the cleaned trace of its mask. */
export function sourceContour(src: PieceSource): Ring[] {
  if (src.outline && src.outline.length) return src.outline;
  return contourFromAlpha(src.mask.data, src.mask.width, src.mask.height);
}

/** A copy of `src` as a die-cut sticker; `src` itself when no contour can be found. */
export function applySticker(src: PieceSource, sticker: StickerAttr, pxPerMm: number): PieceSource {
  const contour = sourceContour(src);
  if (!contour.length || !(pxPerMm > 0)) return src;
  // the offset works in mm (its grid cell sizes are mm); the sources are in build px
  const mmRings = contour.map((r) => r.map((p) => [p[0] / pxPerMm, p[1] / pxPerMm] as [number, number]));
  const grown = stickerOutline(mmRings, sticker.outlineMm).map((r) => r.map((p) => [p[0] * pxPerMm, p[1] * pxPerMm] as [number, number]));
  if (!grown.length) return src;
  const pad = Math.ceil(sticker.outlineMm * pxPerMm) + 3;
  const w = src.mask.width + 2 * pad;
  const h = src.mask.height + 2 * pad;
  const outline = shift(grown, pad);
  const cov = rasterizeCoverage(outline, w, h);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(cov[i] * 255);
  const mask: Raster = { width: w, height: h, data };
  const f = src.fill;
  const draw = (ctx: OffscreenCanvasRenderingContext2D) => {
    ctx.save();
    ctx.translate(pad, pad);
    // the picture only inside its own contour; the rest of the sticker shows the backing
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
  // gloss 0..1 rides on the paper's existing gloss override (the renderer reads paper.gloss ?? the paper type's own)
  const look = {
    ...src.look,
    cut: { ...src.look.cut, tool: 'laser' as const, skill: 1, roughness: 0, marginMm: 0, fillHoles: true as const },
    // vinyl is a smooth film: no crumple, no wear, and the coated photo base (no fibre, no bump) so gloss reads as laminate not foil
    paper: { ...src.look.paper, type: 'glossy-photo' as const, wrinkle: 0, aging: 0, gloss: Math.min(1, Math.max(0, sticker.gloss)) },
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
