/** Scissors leave straight snips and bits of the rough first cut (cut/handSnips.ts). */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { straightSnips } from '../handSnips';
import { area, signedArea, hasSelfIntersections, type Ring } from '../../geometry/polygon';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const W = Math.round(112 * MM), C = W / 2;

/** The share of the outline (by length) that runs in straight stretches of at least 3 mm. */
function straight(ring: Ring): number {
  let all = 0, long = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    all += L;
    if (L >= 3 * MM) long += L;
  }
  return long / all;
}
/** How far the outline goes from the middle, farthest less nearest (mm). */
const spread = (ring: Ring): number => {
  const d = ring.map((p) => Math.hypot(p[0] - C, p[1] - C) / MM);
  return Math.max(...d) - Math.min(...d);
};

const cut = (skill: number, seed = 1, close = false, hand = true) => {
  const look = lookFor('scissors', skill, { seed, fillHoles: false, marginMm: close ? -0.2 : 1, v: 2, tagsFall: true, ...(hand ? { handCut: true as const } : {}), ...(close ? { marginFill: 'subject' as const } : {}) });
  const res = cutPiece(source(maskFromRings([circleRing(C, C, 46 * MM), circleRing(C, C, 29 * MM).reverse()], W, W), look), MM);
  const rings = res.rings.slice().sort((a, b) => area(b) - area(a));
  return { outer: rings[0], hole: rings[1] };
};

describe('a disc with a hole, cut by hand', () => {
  it.each([0, 0.25, 0.5, 0.75])('skill %s: both lines are chains of straight snips', (skill) => {
    const { outer, hole } = cut(skill);
    expect(straight(outer)).toBeGreaterThan(0.7);
    expect(straight(hole)).toBeGreaterThan(0.6);
    expect(hole.length).toBeGreaterThanOrEqual(5);
    for (const r of [outer, hole]) expect(hasSelfIntersections(r)).toBe(false);
    expect(signedArea(hole)).toBeLessThan(0);
  }, 120000);

  it('God-like keeps its round hole', () => {
    const ring = circleRing(C, C, 29 * MM);
    expect(straightSnips(ring, { pxPerMm: MM, ladder: 1, seed: 1 })).toBe(ring);
    expect(straight(cut(1).hole)).toBeLessThan(0.2);
  }, 120000);

  it('cut close to a photo by a practised hand, the line stays near the subject', () => {
    for (const seed of [1, 2, 3]) {
      const off = (hand: boolean) => cut(0.5, seed, true, hand).outer.map((p) => Math.hypot(p[0] - C, p[1] - C) / MM - 46);
      const now = off(true), before = off(false);
      console.log(`close cut, mm off the subject: before ${Math.min(...before).toFixed(2)}..${Math.max(...before).toFixed(2)}, by hand ${Math.min(...now).toFixed(2)}..${Math.max(...now).toFixed(2)}`);
      expect(Math.max(...now)).toBeLessThan(Math.max(...before) + 0.5);
      expect(Math.min(...now)).toBeGreaterThan(Math.min(...before) - 0.5);
    }
  }, 120000);

  it('at Weekend crafter a small round hole is 12 to 16 short snips, an uneven circle', () => {
    for (const seed of [1, 2, 3, 4]) {
      const out = straightSnips(circleRing(C, C, 6 * MM).reverse(), { pxPerMm: MM, ladder: 0.5, seed });
      expect(out.length).toBeGreaterThanOrEqual(12);
      expect(out.length).toBeLessThanOrEqual(16);
      expect(spread(out)).toBeLessThan(0.7);
    }
  });

  it('the same every time', () => {
    expect(cut(0.5).outer).toEqual(cut(0.5).outer);
    expect(spread(cut(0.5).outer)).toBeGreaterThan(spread(cut(1).outer));
  }, 120000);
});
