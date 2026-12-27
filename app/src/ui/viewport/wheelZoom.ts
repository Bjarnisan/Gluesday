/**
 * Mouse-wheel zoom, as pure functions (no store, no DOM): how big one wheel event is, and how the zoom glides to
 * where the wheel sent it. The viewport (viewActions.zoomSmoothBy) and the cut-out mat share the step size, so a
 * notch feels the same everywhere.
 */

/** Zoom (natural log) per wheel pixel. One mouse notch is 100 px: about 10.5% bigger or smaller. */
export const WHEEL_ZOOM_RATE = 0.001;
/** Ctrl + wheel (and a trackpad pinch, which arrives as Ctrl + wheel with small deltas) zooms twice as fast. */
export const WHEEL_ZOOM_CTRL = 2;
/** A single event never moves the target more than this many pixels' worth (a free-spinning wheel sends big ones). */
export const WHEEL_MAX_PX = 300;
/** Time constant (ms) of the glide: the zoom closes 63% of the way to its target in this time. */
export const ZOOM_GLIDE_MS = 70;
/**
 * The end of the glide: an exponential creeps for ever, and a tenth of a second of a notch went by with nothing to see (less than a
 * screen pixel from picture to picture). It heads for a point this far (natural log) past the target instead and stops at the target:
 * one notch lands after about 210 ms, not 340. Only near the end; the larger part of a long glide runs as it did.
 */
export const ZOOM_GLIDE_PAST = 0.005;
const PAST_BELOW = [0.12, 0.3] as const;

type WheelLike = { deltaX: number; deltaY: number; deltaMode: number; shiftKey?: boolean };

/** The event's deltas in pixels (lines and pages converted), with Shift + wheel read as a sideways wheel. */
export function wheelPixels(e: WheelLike): { dx: number; dy: number } {
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  let dx = e.deltaX * k;
  let dy = e.deltaY * k;
  if (e.shiftKey && dx === 0) {
    dx = dy;
    dy = 0;
  }
  return { dx, dy };
}

/** Zoom factor of one wheel event (pixels up = zoom in = factor above 1). */
export function wheelZoomFactor(dy: number, ctrl = false): number {
  const d = Math.max(-WHEEL_MAX_PX, Math.min(WHEEL_MAX_PX, dy));
  return Math.exp(-d * WHEEL_ZOOM_RATE * (ctrl ? WHEEL_ZOOM_CTRL : 1));
}

/** Is this event a sideways scroll (pan) rather than a zoom? */
export function isSidewaysWheel(dx: number, dy: number): boolean {
  return Math.abs(dx) > Math.abs(dy);
}

/**
 * One step of the glide: the zoom moves towards `target` along the log scale (so zooming in and out feel alike),
 * closing 1 - exp(-dt / tau) of the remaining distance, and lands exactly on the target when it is close.
 */
export function stepZoom(current: number, target: number, dtMs: number, tauMs = ZOOM_GLIDE_MS): number {
  const gap = Math.log(target) - Math.log(current);
  if (!(Math.abs(gap) > 0.0008)) return target;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs), far = Math.abs(gap);
  const past = ZOOM_GLIDE_PAST * Math.min(1, Math.max(0, (PAST_BELOW[1] - far) / (PAST_BELOW[1] - PAST_BELOW[0])));
  const step = (far + past) * k;
  return step >= far ? target : Math.exp(Math.log(current) + Math.sign(gap) * step);
}
