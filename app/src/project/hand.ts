/**
 * Whether a hand is dragging something just now: a piece, a slider, the brush, the card itself. Work that can wait a moment (the autosave)
 * waits until it is still. Only the pointer is watched: a press alone is no drag, and a hand that rests with the button down is still.
 */

/** Without a move for so long, the hand is still. */
export const STILL_MS = 300;

let movedAt = -Infinity;
let watched = false;

/** `now`: performance.now(). */
export const handMoves = (now = performance.now()): boolean => now - movedAt < STILL_MS;

export function watchHand(on: Pick<Window, 'addEventListener'>): void {
  if (watched) return;
  watched = true;
  const quiet = { capture: true, passive: true };
  // (buttons: a pointer that only passes over the page holds nothing)
  on.addEventListener('pointermove', (e) => void (e.buttons && (movedAt = performance.now())), quiet);
  for (const end of ['pointerup', 'pointercancel'] as const) on.addEventListener(end, () => void (movedAt = -Infinity), quiet);
}
