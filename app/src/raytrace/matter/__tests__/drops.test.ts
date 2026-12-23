/** Ink-jet drops in a photo: they cover the share a tone asks for, and lie evenly. */
import { describe, expect, it } from 'vitest';
import { CELL, dropOrder } from '../drops';

const SIDE = 512, order = dropOrder(SIDE);
/** Covered share in every square of `n` places. */
const squares = (a: number, n: number): number[] => {
  const w = n * CELL, out: number[] = [];
  for (let y = 0; y + w <= SIDE; y += w) for (let x = 0; x + w <= SIDE; x += w) {
    let s = 0;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (order[(y + j) * SIDE + x + i] < a) s++;
    out.push(s / (w * w));
  }
  return out;
};
const spread = (v: number[]): number => { const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((s, q) => s + (q - m) ** 2, 0) / v.length); };

describe('ink-jet drops', () => {
  it('cover just the share of the sheet a tone asks for', () => {
    for (const a of [0.05, 0.3, 0.7, 1]) expect(order.filter((v) => v < a).length / order.length).toBeCloseTo(a, 3);
  });

  it('lie far more evenly than by chance, and are still grain', () => {
    // (by chance: the root of a (1 - a) over the number of places)
    for (const a of [0.2, 0.5]) {
      const got = spread(squares(a, 8));
      expect(got).toBeLessThan(0.5 * Math.sqrt((a * (1 - a)) / 64));
      expect(spread(squares(a, 2))).toBeGreaterThan(0.05);
    }
  });

  it('are the same every time', () => expect(dropOrder(64)).toEqual(dropOrder(64)));
});
