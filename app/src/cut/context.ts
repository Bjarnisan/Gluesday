import type { PaperType, PieceLook } from '../model/types';
import type { Rng } from '../util/random';

/** Everything a cut tool needs besides the ideal rings. */
export interface ToolContext {
  /** Mask px per mm. */
  pxPerMm: number;
  skill: number;
  rough: number;
  marginMm: number;
  seed: number;
  rng: Rng;
  paper: PaperType;
  look: PieceLook;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Piecewise-linear lookup of a value given at skill 0, .25, .5, .75 and 1 (reference tables). */
export function skillTable(sk: number, v: readonly [number, number, number, number, number]): number {
  const x = Math.min(1, Math.max(0, sk)) * 4;
  const i = Math.min(3, Math.floor(x));
  return lerp(v[i], v[i + 1], x - i);
}
