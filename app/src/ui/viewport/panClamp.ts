/**
 * Pan limit of the viewport (docs/ZOOM_TEXTURES.md 3.7, Q4): the view centre may roam inside the mat inflated by
 * max(100 mm, half the short mat side) (WorkSurface.panLimit), so the mat and its table always stay in reach and the
 * user cannot lose the card in an infinite table. PURE (no store, no DOM): viewActions.ts and the Viewport call it.
 */
import { clampToPanLimit, type WorkSurface } from '../../render/workSurface';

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

/**
 * The pan with the view centre pulled back inside the surface's pan limit; the same object values when it is already
 * inside (so callers can skip a store write). Non-finite input is returned untouched.
 */
export function clampPanToSurface(spec: Pick<WorkSurface, 'panLimit'>, a: PanArgs): { panX: number; panY: number } {
  if (!(Number.isFinite(a.panX) && Number.isFinite(a.panY) && a.zoom > 0 && a.pxPerMm > 0)) return { panX: a.panX, panY: a.panY };
  const c = centreMm(a);
  const k = clampToPanLimit(spec, c);
  if (k.x === c.x && k.y === c.y) return { panX: a.panX, panY: a.panY };
  const s = a.zoom * a.pxPerMm;
  return { panX: a.vw / 2 - k.x * s, panY: a.vh / 2 - k.y * s };
}
