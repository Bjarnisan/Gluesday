/**
 * Tab-swap motion policy (UI-30): switches less than SNAP_MS apart snap without animation, and nothing animates
 * until the user has changed tab at least once (no animation on first paint). Pure, so it is unit-testable.
 */
export const SNAP_MS = 90;

export interface SwapClock {
  /** time of the previous user switch, or null if none yet */
  last: number | null;
}

/** Record a user tab switch at `now`; returns true when the new pane should animate. */
export function registerSwap(clock: SwapClock, now: number): boolean {
  const animate = clock.last === null || now - clock.last >= SNAP_MS;
  clock.last = now;
  return animate;
}
