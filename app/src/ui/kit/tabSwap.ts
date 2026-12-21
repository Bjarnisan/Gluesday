/**
 * Tab-swap motion policy (UI-30): switches less than SNAP_MS apart snap without animation, and nothing animates
 * until the user has changed tab at least once (no animation on first paint). Pure, so it is unit-testable.
 */
export const SNAP_MS = 90;

export interface SwapClock {
  /** time of the previous user switch, or null if none yet */
  last: number | null;
}

/** UI-30: which way the new pane slides in. Switching to a tab to the LEFT mirrors the motion ('back'). */
export function swapDirection<T>(order: readonly T[], from: T, to: T): 'fwd' | 'back' {
  return order.indexOf(to) < order.indexOf(from) ? 'back' : 'fwd';
}

/** UI-27: the next pane to prewarm (first in `order` not yet mounted), or null when all are. */
export function nextToWarm<T>(order: readonly T[], mounted: ReadonlySet<T>): T | null {
  for (const id of order) if (!mounted.has(id)) return id;
  return null;
}

/** Record a user tab switch at `now`; returns true when the new pane should animate. */
export function registerSwap(clock: SwapClock, now: number): boolean {
  const animate = clock.last === null || now - clock.last >= SNAP_MS;
  clock.last = now;
  return animate;
}
