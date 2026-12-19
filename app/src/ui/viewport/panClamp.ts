/**
 * Pan limit of the viewport (docs/ZOOM_TEXTURES.md 3.7, Q4, amended by the W1 check): the VIEW RECTANGLE must still
 * intersect the cutting mat, by at least MIN_MAT_OVERLAP_PX CSS px on each axis (less when the viewport or the mat is
 * smaller than that), so a drag, however far and in whatever direction (a diagonal at Fit included), never leaves the
 * user looking at bare table with no mat and no card on screen. The older rule bounded only the view CENTRE (to the mat
 * inflated by max(100 mm, half the short side)): at Fit the view is wider than the mat margin and a diagonal drag to that
 * limit showed nothing but table. PURE (no store, no DOM): viewActions.ts and the Viewport call it.
 *
 * Why this can never trap Fit or a first centring: the card lies on the mat, and Fit (or a project's first centring)
 * puts the card in the view, so the view already intersects the mat by at least the card; the clamp then leaves the pan
 * alone (the same numbers come back). The rule is separable per axis (two rectangles intersect when both their x and y
 * extents do), so a drag along the limit slides instead of sticking, and the wheel zoom keeps its anchoring: the zoom
 * computes the anchored pan first and only a pan outside the allowed band is pulled back.
 */
import type { WorkSurface } from '../../render/workSurface';

/** The least overlap of the view with the mat, per axis, in CSS px. */
export const MIN_MAT_OVERLAP_PX = 64;

export interface PanArgs {
  /** The current pan in CSS px (where the canvas origin, the card's top-left corner, lies in the viewport). */
  panX: number;
  panY: number;
  /** CSS px per canvas px. */
  zoom: number;
  /** The viewport in CSS px. */
  vw: number;
  vh: number;
  /** Canvas px per millimetre (dpi / 25.4). */
  pxPerMm: number;
}

/** The view centre in canvas millimetres. */
export function centreMm(a: PanArgs): { x: number; y: number } {
  const s = a.zoom * a.pxPerMm;
  return { x: (a.vw / 2 - a.panX) / s, y: (a.vh / 2 - a.panY) / s };
}

/** The view rectangle in canvas millimetres. */
export function viewRectMm(a: PanArgs): { x0: number; y0: number; x1: number; y1: number } {
  const s = a.zoom * a.pxPerMm;
  return { x0: -a.panX / s, y0: -a.panY / s, x1: (a.vw - a.panX) / s, y1: (a.vh - a.panY) / s };
}

/**
 * The allowed range of the view centre on one axis: the view (extent `view` mm) overlaps the mat interval [m0, m1] by at
 * least `ov` mm, i.e. centre in [m0 + ov - view / 2, m1 - ov + view / 2]. `ov` is capped by the view and the mat extents
 * so the range is never empty.
 */
function centreRange(m0: number, m1: number, view: number, ov: number): [number, number] {
  const o = Math.min(ov, view, m1 - m0);
  return [m0 + o - view / 2, m1 - o + view / 2];
}

/**
 * The pan with the view pulled back so that it still overlaps the mat; the same numbers when it already does (so callers
 * can skip a store write). Non-finite or degenerate input is returned untouched.
 */
export function clampPanToSurface(spec: Pick<WorkSurface, 'mat'>, a: PanArgs): { panX: number; panY: number } {
  if (!(Number.isFinite(a.panX) && Number.isFinite(a.panY) && a.zoom > 0 && a.pxPerMm > 0 && a.vw > 0 && a.vh > 0)) return { panX: a.panX, panY: a.panY };
  const s = a.zoom * a.pxPerMm;
  const { x0, x1, y0, y1 } = centreLimits(spec, a);
  const c = centreMm(a);
  const kx = c.x < x0 ? x0 : c.x > x1 ? x1 : c.x;
  const ky = c.y < y0 ? y0 : c.y > y1 ? y1 : c.y;
  return { panX: kx === c.x ? a.panX : a.vw / 2 - kx * s, panY: ky === c.y ? a.panY : a.vh / 2 - ky * s };
}

/** The extreme view centres (canvas mm) the clamp allows: for tests and the live checks. */
export function centreLimits(spec: Pick<WorkSurface, 'mat'>, a: Pick<PanArgs, 'zoom' | 'vw' | 'vh' | 'pxPerMm'>): { x0: number; x1: number; y0: number; y1: number } {
  const s = a.zoom * a.pxPerMm;
  const m = spec.mat;
  const ov = MIN_MAT_OVERLAP_PX / s;
  const [x0, x1] = centreRange(m.x, m.x + m.w, a.vw / s, ov);
  const [y0, y1] = centreRange(m.y, m.y + m.h, a.vh / s, ov);
  return { x0, x1, y0, y1 };
}
