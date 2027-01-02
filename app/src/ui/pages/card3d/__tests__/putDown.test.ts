/** A stiff card comes to rest on its lowest spots: only those that can be the lowest are asked (lowestOnes), and it lies as if all of them were, to the last bit. */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../../util/random';
import { lowestOnes, putDown } from '../book';
import type { V3 } from '../book';

/** Spots of something that is `high` mm thick or tall and stands askew. */
const things = (seed: number, n: number, high: number, askew: number): V3[] => {
  const r = mulberry32(seed), a = (r() - 0.5) * askew, b = (r() - 0.5) * askew;
  return Array.from({ length: n }, () => { const x = 150 * r() - 40, y = 200 * r() - 180; return [x, y, high * r() ** 2 + a * x + b * y]; });
};
/** The height of the plane under all of them, through their middle, that is tilted by a and b. */
const under = (P: readonly V3[], a: number, b: number): number => {
  const mid = [0, 1].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
  return P.reduce((m, p) => Math.min(m, p[2] - a * (p[0] - mid[0]) - b * (p[1] - mid[1])), Infinity);
};
/** From the middle of them all, as putDown asks. */
const fromMiddle = (P: readonly V3[]): Float64Array => { const [x, y] = [0, 1].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length); return Float64Array.from(P.flatMap((p) => [p[0] - x, p[1] - y, p[2]])); };

describe('putDown', () => {
  it.each([[4000, 150, 0.1], [4000, 0.3, 0.3], [4000, 0, 0], [500, 20, 0.6], [5, 10, 0.2], [1, 3, 0]])('%i spots, %f mm high, askew by %f: the lowest at every tilt is among those asked', (n, high, askew) => {
    const P = things(n + high, n, high, askew), at = lowestOnes(fromMiddle(P)), r = mulberry32(3);
    for (let k = 0; k < 400; k++) {
      // (the corners and the sides of what it may be tilted by as well)
      const [a, b] = [0, 1].map(() => Math.min(0.2, Math.max(-0.2, (r() - 0.5) * 0.5)));
      let m = Infinity;
      for (let i = 0; i < at.length; i += 3) m = Math.min(m, at[i + 2] - a * at[i] - b * at[i + 1]);
      expect(m).toBe(under(P, a, b));
    }
  });
  it('of a card that stands few are asked', () => {
    const at = lowestOnes(fromMiddle(things(7, 4000, 150, 0.1)));
    expect(at.length / 3).toBeLessThan(1000);
    expect(at.length).toBeGreaterThan(8);
  });
  it('rests: nothing below the table, and something on it', () => {
    const P = things(9, 900, 60, 0.3), [, , up, off] = putDown(P), z = P.map((p) => up[0] * p[0] + up[1] * p[1] + up[2] * p[2] + off[2]);
    expect(Math.min(...z)).toBeCloseTo(0, 9);
    expect(z.filter((h) => h < 0.05).length).toBeGreaterThanOrEqual(3);
  });
});
