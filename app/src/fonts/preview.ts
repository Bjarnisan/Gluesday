/**
 * Quick flat Canvas2D previews of the cut-out fonts for pickers. OWNER: fonts agent.
 *
 * Runs the real lettering pipeline (same pieces as the card) and paints the pieces flat with a
 * soft paper shadow, so ransom chips, punched dots, folded strips and puffy layers look like
 * themselves. Results are cached per (font, text, size, colours).
 */
import type { PieceSource, Ring, SourceContext } from '../build/types';
import type { PieceLook, Project, TextLayer } from '../model/types';
import { boundsOf, translateRings } from './geom';
import { letteringSources } from './lettering';
import { getFont } from './registry';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { captureFinish, captureFor } from '../model/capture';

export interface PreviewOptions {
  height: number;
  colors?: string[];
  background?: string;
  /** Device pixel ratio for crisp previews (default window.devicePixelRatio). */
  dpr?: number;
  /** Max canvas width in CSS px (text is scaled down to fit). */
  maxWidth?: number;
  backing?: TextLayer['backing'];
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function pathOf(c: Ctx2D, rings: Ring[]): void {
  c.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }
}

/** Layer-px outline of a piece. */
export function pieceRings(p: PieceSource): Ring[] {
  return translateRings(p.outline ?? [], p.originX, p.originY);
}

/**
 * Paints pieces flat (layer px -> current transform of `c`). Margins are drawn as a rim of the
 * paper (printed fills) so printed letters show their cut rim. `pxPerMm` converts margins.
 */
export function drawPiecesFlat(
  c: Ctx2D,
  pieces: PieceSource[],
  pxPerMm: number,
  opts: { shadow?: boolean; outlines?: boolean; scale?: number } = {},
): void {
  const scale = opts.scale ?? 1;
  for (const p of pieces) {
    const rings = pieceRings(p);
    if (!rings.length) continue;
    const marginPx = (p.marginMm ?? p.look.cut.marginMm) * pxPerMm;
    const paperBase = p.look.paper.tint ?? getPaperType(p.look.paper.type).baseColor;
    const rim = p.fill.kind === 'printed' ? p.fill.paperColor : p.fill.kind === 'color' ? p.fill.color : paperBase;
    const elev = p.elevationMm;
    c.save();
    if (opts.shadow !== false) {
      c.shadowColor = 'rgba(30,20,10,0.38)';
      c.shadowBlur = Math.max(1.5, (2 + elev * 3) * scale);
      c.shadowOffsetX = (1 + elev * 1.5) * scale;
      c.shadowOffsetY = (1.4 + elev * 2) * scale;
    }
    pathOf(c, rings);
    c.fillStyle = rim;
    c.fill('evenodd');
    if (marginPx > 0.3) {
      c.lineJoin = 'round';
      c.lineWidth = marginPx * 2;
      c.strokeStyle = rim;
      c.stroke();
    }
    c.restore();
    // content
    c.save();
    pathOf(c, rings);
    if (marginPx > 0.3) {
      c.lineJoin = 'round';
      c.lineWidth = marginPx * 2;
      // clip to outline + margin: stroke-to-clip isn't available, so clip to a dilated bbox and
      // let the printed draw cover the rim with page colour
    }
    c.clip('evenodd');
    if (p.fill.kind === 'color') {
      c.fillStyle = p.fill.color;
      c.fillRect(-1e5, -1e5, 2e5, 2e5);
    } else if (p.fill.kind === 'printed') {
      c.translate(p.originX, p.originY);
      c.fillStyle = p.fill.paperColor;
      c.fillRect(-1e4, -1e4, 2e4, 2e4);
      try {
        p.fill.draw(c as OffscreenCanvasRenderingContext2D, p.mask.width, p.mask.height);
      } catch (e) {
        console.warn('preview draw failed', e);
      }
    } else {
      const f = p.fill;
      c.translate(p.originX, p.originY);
      c.drawImage(f.image, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
    }
    c.restore();
    // subtle cut edge
    c.save();
    pathOf(c, rings);
    c.lineWidth = Math.max(0.6, 0.9 * scale);
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.stroke();
    if (opts.outlines) {
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(0,120,255,0.9)';
      c.stroke();
    }
    c.restore();
  }
}

const DEFAULT_LOOK: PieceLook = {
  // skill is a ladder value (model/skill.ts): .475 = research .7, the pre-ladder preview look
  cut: { tool: 'scissors', skill: 0.475, marginMm: 0, marginFill: 'paper', fillHoles: false, roughness: 0.2, seed: 7 },
  paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
  glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
};

function mergeLayerLook(base: PieceLook, o: TextLayer['look']): PieceLook {
  const pick = <T extends object>(v: T | undefined): Partial<T> => Object.fromEntries(Object.entries(v ?? {}).filter(([, x]) => x !== undefined)) as Partial<T>;
  return { cut: { ...base.cut, ...pick(o.cut) }, paper: { ...base.paper, ...pick(o.paper) }, glue: { ...base.glue, ...pick(o.glue) } };
}

function previewProject(): Project {
  return {
    format: 'gluesday',
    version: 1,
    id: 'preview',
    name: 'preview',
    createdAt: 0,
    updatedAt: 0,
    styleId: 'cartoon',
    canvas: { widthPx: 1500, heightPx: 2100, dpi: 300, presetId: '5x7-portrait' },
    background: { paper: DEFAULT_LOOK.paper, color: '#f4efe2', imageAssetId: null, edge: 'clean', surface: 'none' },
    lighting: { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0, softness: 0.6 },
    finish: captureFinish(captureFor('clean'), false),
    layers: [],
    assets: {},
    referenceAssetIds: [],
  };
}

/** A text layer for previews/tests. */
export function previewLayer(fontId: string, text: string, colors?: string[], backing: TextLayer['backing'] = 'font'): TextLayer {
  const f = getFont(fontId);
  return {
    id: 'preview',
    kind: 'text',
    name: 'preview',
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: 20261224,
    text,
    fontId,
    sizeMm: 14,
    letterSpacing: 0.06,
    lineSpacing: 1.3,
    align: 'left',
    colorMode: colors && colors.length === 1 ? 'single' : 'alternate',
    palette: colors && colors.length ? colors : f.palette,
    letterColors: [],
    jitter: f.defaults?.jitter ?? 0.3,
    backing,
    backingColor: null,
  };
}

/**
 * Pieces of a text in a font at a given cap height in px (flat preview coordinates). The look is
 * the preview default (or the project style `styleId`'s) with the layer's own overrides on top.
 */
export async function previewPieces(layer: TextLayer, capPx: number, styleId?: string): Promise<{ pieces: PieceSource[]; pxPerMm: number }> {
  const pxPerMm = capPx / layer.sizeMm;
  const project = previewProject();
  if (styleId) project.styleId = styleId;
  const look = styleId ? resolveLook(project, layer) : mergeLayerLook(DEFAULT_LOOK, layer.look);
  const ctx: SourceContext = {
    project,
    style: undefined as unknown as SourceContext['style'],
    pxPerMm,
    buildScale: 1,
    look,
  };
  const pieces = await letteringSources(layer, ctx);
  return { pieces, pxPerMm };
}

const cache = new Map<string, Promise<HTMLCanvasElement>>();

export async function renderFontPreview(fontId: string, text: string, opts: PreviewOptions = { height: 48 }): Promise<HTMLCanvasElement> {
  const dpr = opts.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const key = JSON.stringify([fontId, text, opts.height, opts.colors ?? null, opts.background ?? null, dpr, opts.maxWidth ?? 0, opts.backing ?? 'font']);
  let p = cache.get(key);
  if (!p) {
    p = renderUncached(fontId, text, opts, dpr);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
  }
  return p;
}

async function renderUncached(fontId: string, text: string, opts: PreviewOptions, dpr: number): Promise<HTMLCanvasElement> {
  const H = opts.height;
  const layer = previewLayer(fontId, text || getFont(fontId).sample, opts.colors, opts.backing ?? 'font');
  const lines = Math.max(1, layer.text.split('\n').length);
  // leave room for chips, backings, jitter and accents
  const capPx = (H * dpr * 0.56) / (1 + (lines - 1) * layer.lineSpacing);
  const { pieces, pxPerMm } = await previewPieces(layer, capPx);
  const rings = pieces.flatMap(pieceRings);
  const c = document.createElement('canvas');
  const pad = 0.14 * capPx;
  const b = rings.length ? boundsOf(rings) : { x0: 0, y0: 0, x1: 1, y1: 1 };
  let s = 1;
  let w = b.x1 - b.x0 + pad * 2;
  const h = H * dpr;
  const fitH = (b.y1 - b.y0 + pad * 2) / h;
  if (fitH > 1) s = 1 / fitH;
  if (opts.maxWidth && w * s > opts.maxWidth * dpr) s = (opts.maxWidth * dpr) / w;
  w = Math.ceil(w * s);
  c.width = Math.max(1, w);
  c.height = Math.max(1, Math.round(h));
  c.style.width = `${c.width / dpr}px`;
  c.style.height = `${H}px`;
  // (its pixels are read back for an <img>: drawn by the processor, nothing has to be fetched from the graphics card)
  const g = c.getContext('2d', { willReadFrequently: true })!;
  if (opts.background) {
    g.fillStyle = opts.background;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.translate(c.width / 2, c.height / 2);
  g.scale(s, s);
  g.translate(-(b.x0 + b.x1) / 2, -(b.y0 + b.y1) / 2);
  drawPiecesFlat(g, pieces, pxPerMm, { scale: (capPx / 60) * s });
  return c;
}
