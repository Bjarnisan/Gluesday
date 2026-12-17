/**
 * Live cut preview: runs the real cut tool (src/cut cutPiece) on a downscaled copy of the
 * selection, cropped exactly like the layer will be, and returns the outline in WORKING px so
 * the mat can draw it over the photo. OWNER: AI frontend agent.
 */
import type { CutResult, PieceSource } from '../../../build/types';
import type { PieceLook } from '../../../model/types';
import { cropMask, resampleMask, type Pt } from '../../../ai/maskOps';

type CutFn = (src: PieceSource, pxPerMm: number) => CutResult;
let cutFn: CutFn | null = null;
let cutLoad: Promise<CutFn> | null = null;

/** Loads the cut tools lazily so a broken/missing cut module only disables the preview. */
export function loadCutTools(): Promise<CutFn> {
  if (cutFn) return Promise.resolve(cutFn);
  if (!cutLoad) {
    cutLoad = import('../../../cut').then((m) => (cutFn = m.cutPiece));
    cutLoad.catch(() => (cutLoad = null));
  }
  return cutLoad;
}
import type { MatDoc } from './MatDoc';
import type { Placement } from './placement';

export interface CutPreview {
  rings: Pt[][];
  slits: { points: Pt[]; width: number }[];
  creases: { a: Pt; b: Pt; strength: number }[];
  flaps: Pt[][];
  /** Bounding box of all rings (working px): x0, y0, x1, y1. */
  bounds: [number, number, number, number];
  /** Milliseconds the cut tool took. */
  ms: number;
  /** Preview raster size used. */
  size: [number, number];
  key: string;
}

let adaptiveMaxDim = 720;

/**
 * @param pxPerMmCanvas canvas px per mm (card DPI)
 */
export async function computeCutPreview(doc: MatDoc, look: PieceLook, placement: Placement, pxPerMmCanvas: number, key: string): Promise<CutPreview | null> {
  const cutPiece = await loadCutTools();
  const { crop, printScale } = placement;
  // crop in working px
  const wx0 = Math.floor(crop.x * doc.k), wy0 = Math.floor(crop.y * doc.k);
  const wx1 = Math.ceil((crop.x + crop.w) * doc.k), wy1 = Math.ceil((crop.y + crop.h) * doc.k);
  const ww = Math.max(1, wx1 - wx0), wh = Math.max(1, wy1 - wy0);
  // canvas px per working px as printed
  const cpw = printScale / doc.k;
  // Preview raster: never finer than the real build (canvas px), and capped for speed.
  const maxDim = adaptiveMaxDim;
  const p = Math.min(cpw, maxDim / Math.max(ww, wh)); // preview px per working px
  const pw = Math.max(2, Math.round(ww * p)), ph = Math.max(2, Math.round(wh * p));
  const sub = cropMask(doc.mask, { x0: wx0, y0: wy0, x1: wx1, y1: wy1 });
  const raster = resampleMask(sub, pw, ph);
  const sx = ww / pw, sy = wh / ph; // working px per preview px
  const ppmPreview = pxPerMmCanvas * (pw / ww) / cpw;

  const src: PieceSource = {
    key: 'preview',
    mask: { width: pw, height: ph, data: raster.data },
    originX: 0,
    originY: 0,
    fill: { kind: 'color', color: '#ffffff' },
    look,
    elevationMm: 0,
    seed: look.cut.seed,
  };
  const t0 = performance.now();
  const cut = cutPiece(src, ppmPreview);
  const ms = performance.now() - t0;
  // keep the preview interactive: shrink the raster if the tool is slow
  if (ms > 140) adaptiveMaxDim = Math.max(280, Math.round(adaptiveMaxDim * 0.75));
  else if (ms < 35 && adaptiveMaxDim < 900) adaptiveMaxDim = Math.round(adaptiveMaxDim * 1.15);

  const map = ([x, y]: [number, number] | Pt): Pt => [wx0 + x * sx, wy0 + y * sy];
  const rings = cut.rings.map((r) => r.map(map));
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < bounds[0]) bounds[0] = x;
      if (y < bounds[1]) bounds[1] = y;
      if (x > bounds[2]) bounds[2] = x;
      if (y > bounds[3]) bounds[3] = y;
    }
  return {
    rings,
    bounds,
    slits: cut.slits.map((s) => ({ points: s.points.map(map), width: s.widthPx * sx })),
    creases: cut.creases.map((c) => ({ a: map(c.a), b: map(c.b), strength: c.strength })),
    flaps: cut.flaps.map((r) => r.map(map)),
    ms,
    size: [pw, ph],
    key,
  };
}
