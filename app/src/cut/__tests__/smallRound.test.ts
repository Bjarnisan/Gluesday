/** A round piece of a few mm is a round, not a polygon (cut/smallRound.ts, CUT-237): from drawV 9, Weekend crafter up. */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { hasSelfIntersections, resample, signedArea, type Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

/** The sharpest corner of an outline: the most it turns within a twelfth of its length (degrees). A true round: 30. */
function sharpest(ring: Ring): number {
  const n = 120, around = ring.reduce((s, p, i) => s + Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), 0);
  const p = resample(ring, around / n, true), m = p.length;
  const dir = p.map((a, i) => Math.atan2(p[(i + 1) % m][1] - a[1], p[(i + 1) % m][0] - a[0]));
  let most = 0;
  for (let i = 0; i < m; i++) {
    const t = dir[(i + 10) % m] - dir[i];
    most = Math.max(most, Math.abs(t - 2 * Math.PI * Math.round(t / (2 * Math.PI))));
  }
  return (most * 180) / Math.PI;
}

const middle = (mm: number): number => Math.round((mm + 12) * MM) / 2;
function cut(ring: Ring, W: number, skill: number, seed: number, now = true): Ring {
  const look = lookFor('scissors', skill, { seed, marginMm: 0, v: 2, tagsFall: true, handCut: true, lips: true, steered: true, ...(now ? { smallRound: true as const } : {}) });
  look.paper.type = 'construction';
  return cutPiece(source(maskFromRings([ring], W, W), look, { seed: 1000 + seed * 17, outline: [ring] }), MM).rings[0];
}
const round = (mm: number, skill: number, seed: number, now = true, flatten = 1): Ring => {
  const c = middle(mm), ring = circleRing(c, c, (mm / 2) * MM).map(([x, y]): [number, number] => [x, c + (y - c) * flatten]);
  return cut(ring, 2 * c, skill, seed, now);
};
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('a small round cut with scissors', () => {
  it.each([[2.5, 1], [2.7, 1], [5, 1], [5, 0.7]])('%s mm (flattened to %s): no row of corners, but not a compass round', (mm, flatten) => {
    for (const skill of [0.5, 0.75]) {
      // an oval turns more at its ends by itself
      const own = sharpest(circleRing(0, 0, 100).map(([x, y]): [number, number] => [x, y * flatten]));
      let was = 0, is = 0;
      for (const seed of SEEDS) {
        const ring = round(mm, skill, seed, true, flatten);
        expect(hasSelfIntersections(ring)).toBe(false);
        expect(signedArea(ring)).toBeGreaterThan(0);
        expect(sharpest(ring)).toBeLessThan(own + (skill === 0.5 ? 32 : 20));
        is += sharpest(ring);
        was += sharpest(round(mm, skill, seed, false, flatten));
        const c = middle(mm), far = ring.map((p) => Math.hypot(p[0] - c, (p[1] - c) / flatten) / MM / (mm / 2));
        expect(Math.min(...far)).toBeGreaterThan(0.75);
        expect(Math.max(...far)).toBeLessThan(1.2);
        expect(Math.max(...far) - Math.min(...far)).toBeGreaterThan(0.01);
        expect(round(mm, skill, seed, true, flatten)).toEqual(ring);
      }
      expect(is).toBeLessThan(was);
    }
  }, 120000);

  it('Daycare, Kindergarten and God-like keep theirs, and so does a round of 8 mm and up', () => {
    for (const skill of [0, 0.25, 1]) expect(round(2.7, skill, 2)).toEqual(round(2.7, skill, 2, false));
    for (const mm of [8, 10, 20]) expect(round(mm, 0.5, 2)).toEqual(round(mm, 0.5, 2, false));
  }, 120000);

  it('a small square keeps its corners', () => {
    const c = middle(4), r = 2 * MM, ring: Ring = [[c - r, c - r], [c + r, c - r], [c + r, c + r], [c - r, c + r]];
    expect(cut(ring, 2 * c, 0.5, 3)).toEqual(cut(ring, 2 * c, 0.5, 3, false));
  });

  it('a new piece asks for it, one from before does not', () => {
    const p = createProject(), l = createShapeLayer(p, 'circle');
    expect(resolveLook(p, l).cut.smallRound).toBe(true);
    for (const drawV of [undefined, 2, 5, 7, 8] as const) expect(resolveLook(p, { ...l, drawV }).cut.smallRound).toBeUndefined();
  });
});
