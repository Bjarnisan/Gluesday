/** A steady hand follows a curve in long arcs with few soft corners (cut/steered.ts, CUT-235): no more polygons for circles. */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { steeredSnips } from '../steered';
import { hasSelfIntersections, resample, signedArea, type Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

/**
 * How bunched the turning of a round outline is: the share of its turn that lies in the fifth of its length where it turns most
 * (looked at over a few hundredths of the way round). A true circle about 0.2, a polygon of twelve 0.7 and more.
 */
function bunched(ring: Ring): number {
  const n = 360, step = ring.reduce((s, p, i) => s + Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), 0) / n;
  const p = resample(ring, step, true), m = p.length, w = 5;
  const dir = p.map((a, i) => Math.atan2(p[(i + w) % m][1] - a[1], p[(i + w) % m][0] - a[0]));
  const turn = dir.map((d, i) => {
    const t = dir[(i + w) % m] - d;
    return Math.max(0, (t - 2 * Math.PI * Math.round(t / (2 * Math.PI))) * Math.sign(signedArea(p)));
  });
  const all = turn.reduce((a, b) => a + b, 0);
  return turn.slice().sort((a, b) => b - a).slice(0, Math.round(m / 5)).reduce((a, b) => a + b, 0) / all;
}

const middle = (mm: number): number => Math.round((mm + 12) * MM) / 2;
function cut(shape: 'circle' | 'square', skill: number, mm: number, seed: number, steered = true): Ring {
  const c = middle(mm), W = 2 * c, r = (mm / 2) * MM;
  const ring: Ring = shape === 'circle' ? circleRing(c, c, r) : [[c - r, c - r], [c + r, c - r], [c + r, c + r], [c - r, c + r]];
  const look = lookFor('scissors', skill, { seed, marginMm: 0, v: 2, tagsFall: true, handCut: true, lips: true, ...(steered ? { steered: true as const } : {}) });
  look.paper.type = 'cardstock';
  return cutPiece(source(maskFromRings([ring], W, W), look, { seed: 1000 + seed * 17, outline: [ring] }), MM).rings[0];
}
const SEEDS = [1, 2, 3, 4, 5, 6];
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('a circle cut with scissors', () => {
  it('the measure knows a circle from a polygon', () => {
    expect(bunched(circleRing(0, 0, 200))).toBeLessThan(0.25);
    expect(bunched(circleRing(0, 0, 200, 12))).toBeGreaterThan(0.7);
  });

  it.each([8, 20, 40, 80])('%s mm: soft at Weekend crafter, softer at Master paper artist; it was a polygon', (mm) => {
    const at = (skill: number, steered = true): number => mean(SEEDS.map((s) => bunched(cut('circle', skill, mm, s, steered))));
    const weekend = at(0.5), master = at(0.75), was = at(0.5, false);
    console.log(`${mm} mm: before ${was.toFixed(2)}, Weekend crafter ${weekend.toFixed(2)}, Master ${master.toFixed(2)}`);
    expect(weekend).toBeLessThan(0.6);
    expect(weekend).toBeGreaterThan(0.3); // (not a compass circle either)
    expect(master).toBeLessThan(weekend);
    expect(was).toBeGreaterThan(weekend + 0.08);
  }, 120000);

  it('one nick in a circle does not make its whole edge a straight side', () => {
    const nicked = circleRing(400, 400, 240).map((p, i): [number, number] => (i === 7 ? [400 + (p[0] - 400) * 0.94, 400 + (p[1] - 400) * 0.94] : [p[0], p[1]]));
    for (const seed of SEEDS) expect(bunched(steeredSnips(nicked, { pxPerMm: MM, ladder: 0.75, seed }))).toBeLessThan(0.6);
  });

  it('stays near the line, whole, and the same every time', () => {
    const c = middle(40);
    const off = (ring: Ring): number => Math.max(...ring.map((p) => Math.abs(Math.hypot(p[0] - c, p[1] - c) / MM - 20)));
    for (const skill of [0.5, 0.75]) {
      const now = SEEDS.map((s) => cut('circle', skill, 40, s)), was = SEEDS.map((s) => cut('circle', skill, 40, s, false));
      for (const ring of now) expect(hasSelfIntersections(ring)).toBe(false);
      // (no further from the line than the straight snips were, all circles together)
      expect(mean(now.map(off))).toBeLessThan(mean(was.map(off)) + 0.05);
      expect(cut('circle', skill, 40, 3)).toEqual(now[2]);
    }
  }, 120000);

  it('Kindergarten, Daycare and God-like are cut as before', () => {
    for (const skill of [0, 0.25, 1]) expect(cut('circle', skill, 40, 2)).toEqual(cut('circle', skill, 40, 2, false));
    const ring = circleRing(300, 300, 200);
    expect(steeredSnips(ring, { pxPerMm: MM, ladder: 1, seed: 1 })).toBe(ring);
  }, 120000);
});

describe('what stays', () => {
  it('a photo cut close is not cut into: the line keeps beside the subject', () => {
    const c = 400, r = 20 * MM;
    for (const ladder of [0.5, 0.75])
      for (let seed = 0; seed < 40; seed++) {
        const off = steeredSnips(circleRing(c, c, r), { pxPerMm: MM, ladder, seed, close: true }).map((p) => Math.hypot(p[0] - c, p[1] - c) / MM - 20);
        expect(Math.min(...off)).toBeGreaterThan(-0.15);
        expect(Math.max(...off)).toBeLessThan(0.5);
      }
  });

  it('a straight side is still a few straight snips where it was', () => {
    for (const s of SEEDS) {
      const now = cut('square', 0.75, 40, s), was = cut('square', 0.75, 40, s, false);
      expect(now.length).toBeLessThan(40);
      const near = (p: readonly number[]): number => Math.min(...was.map((a, i) => {
        const b = was[(i + 1) % was.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
      }));
      expect(Math.max(...now.map(near)) / MM).toBeLessThan(0.4);
    }
  }, 120000);

  it('a new piece asks for it, one from before does not', () => {
    const p = createProject(), l = createShapeLayer(p, 'circle');
    expect(resolveLook(p, l).cut.steered).toBe(true);
    for (const drawV of [undefined, 2, 3, 4, 5, 6] as const) expect(resolveLook(p, { ...l, drawV }).cut.steered).toBeUndefined();
  });
});
