/** The flame: how it wavers, and when it may. Pure. */

export interface Flame {
  /** Brightness, 1 = steady. */
  k: number;
  /** How far the tip leans, mm. */
  lean: number;
}
/** What a picture, a print preview and a still screen show. */
export const STEADY: Flame = { k: 1, lean: 0 };

/** A candle in a quiet room at `t` seconds: slow, a few percent, now and then a small dip. It repeats after LOOP_S. */
export const LOOP_S = 12;
export function flameAt(t: number): Flame {
  const w = (n: number, ph = 0): number => Math.sin((2 * Math.PI * n * t) / LOOP_S + ph);
  // the dips: where two slow waves meet
  const dip = Math.max(0, w(5, 0.6) * w(7, 2.1) - 0.45) * 0.16;
  return { k: 1 + 0.035 * w(4) + 0.025 * w(11, 1.3) + 0.008 * w(29, 0.4) - dip, lean: 0.9 * w(3, 0.8) + 0.4 * w(13) };
}

/** Pictures per second of the flame on screen. */
export const FLAME_FPS = 15;
/** The flame stands still when nobody has touched mouse or keys for this long. */
export const FLAME_REST_MS = 60_000;

/** May the flame move now? */
export function flameMoves(s: { lit: boolean; hidden: boolean; reducedMotion: boolean; sinceInputMs: number; busy: boolean }): boolean {
  return s.lit && !s.hidden && !s.reducedMotion && !s.busy && s.sinceInputMs < FLAME_REST_MS;
}
