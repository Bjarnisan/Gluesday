/** A pipe cleaner laid across another sits down among its hairs: it does not ride on their tips, with a shadow of its own on bare paper. */
import { describe, expect, it } from 'vitest';
import type { YarnLine } from '../../../craftbox/sprites';
import { topOf } from '../onGlue';
import { givenWay, pipeMeshes, pressUnder } from '../pipe';

const straight = (from: [number, number], to: [number, number]): YarnLine => ({ pts: Array.from({ length: 41 }, (_, i): [number, number] => [from[0] + ((to[0] - from[0]) * i) / 40, from[1] + ((to[1] - from[1]) * i) / 40]), lift: Array.from({ length: 41 }, () => 0), thin: 1 });

describe('a pipe cleaner on another', () => {
  it('lies near the wire of the lower one, well under the tips of its hairs', () => {
    const look = { sizeMm: 4.6, seed: 3 }, under = pipeMeshes([straight([0, 10], [20, 10])], look, 0.5, () => 0, 0).body;
    const held = topOf([givenWay(under)], under.positions, 5);
    const tips = topOf([under], under.positions, 5)(10, 10);
    expect(tips).toBeGreaterThan(2.5);
    expect(held(10, 10)).toBeLessThan(0.6 * tips);
    expect(held(10, 10)).toBeGreaterThan(0.3);
    const upper = pipeMeshes([straight([10, 7], [10, 13])], look, 0.5, held, 0).hairs.positions;
    let low = Infinity, high = 0;
    for (let i = 0; i < upper.length; i += 3) { low = Math.min(low, upper[i + 2]); high = Math.max(high, upper[i + 2]); }
    expect(low).toBeLessThan(0.5);
    expect(high).toBeLessThan(tips + 0.75 * look.sizeMm);
  });

  it('presses the hairs of the lower one flat where it crosses, and leaves them elsewhere', () => {
    const look = { sizeMm: 4.6, seed: 3 }, under = pipeMeshes([straight([0, 10], [20, 10])], look, 0.5, () => 0, 0).body;
    const before = Float32Array.from(under.positions), tips = topOf([{ ...under, positions: before }], before, 5);
    const over = [straight([10, 7], [10, 13])];
    pressUnder(under, over, () => 0.2, 2.3);
    const now = topOf([under], under.positions, 5);
    expect(now(10, 10)).toBeLessThanOrEqual(0.2 + 0.8 * 2.3 + 0.01);
    expect(tips(10, 10)).toBeGreaterThan(0.2 + 0.8 * 2.3);
    expect(now(3, 10)).toBe(tips(3, 10));
  });
});
