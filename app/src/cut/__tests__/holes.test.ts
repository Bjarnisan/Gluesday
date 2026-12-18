import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../model/types';
import { hasSelfIntersections, signedArea, type Ring } from '../../geometry/polygon';
import type { HolePlan } from '../planTypes';
import { holeAreaFloor } from '../holes';
import { getPaperType } from '../../model/papers';
import { Rng } from '../../util/random';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch } from '../scale';
import { planFromRings, scissorsCutPlan, type PlanFromRingsOptions } from '../scissors';
import type { ToolContext } from '../context';
import { circleRing, lookFor, MM } from './fixtures';

function cutRings(rings: Vec2[][], ladder: number, seed: number, o: Partial<PlanFromRingsOptions> = {}) {
  const plan = planFromRings(rings, { pxPerMm: MM, ladder, marginMm: 2, ...o });
  const look = lookFor('scissors', ladder);
  const ctx: ToolContext = { pxPerMm: MM, skill: ladderToResearch(ladder), ladder, human: beyondHumanScale(ladder), physics: beyondPhysicsScale(ladder), rough: 0.5, marginMm: 0, seed, rng: new Rng(seed), paper: getPaperType('printer'), look, debug: { events: [] } };
  return { cut: scissorsCutPlan(plan, ctx), plan, ctx };
}

const C = 50 * MM;
const outer = (): Vec2[] => circleRing(C, C, 30 * MM, 720);
const hole = (x: number, y: number, rMm: number): Vec2[] => circleRing(x, y, rMm * MM, Math.max(60, Math.round(rMm * 30))).reverse();

/** Distance (mm) from a point to a ring. */
function distToRing(q: Vec2, r: readonly Vec2[]): number {
  let bd = Infinity;
  for (let j = 0; j < r.length; j++) {
    const a = r[j], b = r[(j + 1) % r.length];
    const sx = b[0] - a[0], sy = b[1] - a[1];
    const l2 = sx * sx + sy * sy || 1;
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * sx + (q[1] - a[1]) * sy) / l2));
    bd = Math.min(bd, Math.hypot(q[0] - a[0] - sx * t, q[1] - a[1] - sy * t));
  }
  return bd / MM;
}

/** Joints (|turn| >= 12 deg over +-.4 mm) on a ring resampled at .1 mm: facets of a scissors-cut hole. */
function joints(r: readonly Vec2[]): number {
  const pts: Vec2[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.1 * MM)));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const n = pts.length, w = 4;
  const ang = (i: number, j: number) => Math.atan2(pts[(j + n) % n][1] - pts[(i + n) % n][1], pts[(j + n) % n][0] - pts[(i + n) % n][0]);
  let count = 0, last = -100;
  for (let i = 0; i < n; i++) {
    let d = ang(i, i + w) - ang(i - w, i);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    if (Math.abs(d) >= (12 * Math.PI) / 180 && i - last > 2 * w) {
      count++;
      last = i;
    }
  }
  return count;
}

describe('scissors holes', () => {
  it('pierce: a hole ring inside the outer, keeping its area, at every level', () => {
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      const { cut, plan } = cutRings([outer(), hole(C, C, 8)], s, 3, { marginMm: 1 });
      expect(cut.rings.length).toBe(2);
      const holes = cut.rings.filter((r) => signedArea(r) < 0);
      expect(holes.length).toBe(1);
      expect(hasSelfIntersections(holes[0])).toBe(false);
      const ratio = Math.abs(signedArea(holes[0])) / Math.abs(signedArea(plan.rings[1].pts));
      expect(ratio).toBeGreaterThanOrEqual(holeAreaFloor(s));
      expect(cut.meta?.['holes.pierce']).toBe(1);
    }
  });

  it('small holes and lettering counters get >= 5 facets with uneven lengths, even at Daycare', () => {
    for (const s of [0, 0.125, 0.25]) {
      for (let seed = 1; seed <= 4; seed++) {
        const { cut } = cutRings([outer(), hole(C, C, 2.5)], s, seed, { marginMm: 0 });
        const h = cut.rings.find((r) => signedArea(r) < 0);
        expect(h).toBeDefined();
        expect(joints(h as Ring)).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('slit: the access slit runs from the outer ring to the hole, both ends within .1 mm of the executed rings', () => {
    for (const s of [0, 0.125, 0.25, 0.375]) {
      for (let seed = 1; seed <= 3; seed++) {
        const holes: Record<number, Partial<HolePlan>> = { 1: { technique: 'slit', slitAnchor: 0, slitDir: [1, 0], slitTo: 0, outerIndex: 0, seed: 77 + seed } };
        // the hole's ring starts (index 0 of the reversed circle) at its rightmost point, toward the outer edge
        const h = hole(C + 15 * MM, C, 6);
        const rot = h.findIndex((q) => q[0] === Math.max(...h.map((p) => p[0])));
        const hr = [...h.slice(rot), ...h.slice(0, rot)];
        const { cut } = cutRings([outer(), hr], s, seed, { marginMm: 1, holes });
        expect(cut.meta?.['holes.slit']).toBe(1);
        const o = cut.rings.find((r) => signedArea(r) > 0) as Ring;
        const hh = cut.rings.find((r) => signedArea(r) < 0) as Ring;
        const access = cut.slits.filter((sl) => distToRing(sl.points[0], o) <= 0.1 && distToRing(sl.points[sl.points.length - 1], hh) <= 0.1);
        expect(access.length).toBe(1);
        const a = access[0];
        expect(Math.hypot(a.points[0][0] - a.points[4][0], a.points[0][1] - a.points[4][1]) / MM).toBeGreaterThan(5);
      }
    }
  });

  it('fold: a mirrored hole with a crease across the piece (small children) or a pinch crease', () => {
    const run = (s: number, across: boolean) => {
      const holes: Record<number, Partial<HolePlan>> = { 1: { technique: 'fold', fold: { p: [C, C], d: [0, 1], across }, outerIndex: 0, diameterMm: 16, seed: 5 } };
      return cutRings([outer(), hole(C, C, 8)], s, 2, { marginMm: 1, holes });
    };
    const kid = run(0.125, true);
    expect(kid.cut.meta?.['holes.fold']).toBe(1);
    expect(kid.cut.creases.length).toBe(1);
    const ck = kid.cut.creases[0];
    expect(Math.hypot(ck.b[0] - ck.a[0], ck.b[1] - ck.a[1]) / MM).toBeGreaterThan(55);
    expect(ck.strength).toBeGreaterThanOrEqual(0.25);
    const kh = kid.cut.rings.find((r) => signedArea(r) < 0) as Ring;
    expect(hasSelfIntersections(kh)).toBe(false);
    // the two halves mirror each other (up to the slip): the hole's x-extent is about symmetric around the axis
    const xs = kh.map((q) => q[0]);
    expect(Math.abs(Math.max(...xs) - C - (C - Math.min(...xs))) / MM).toBeLessThan(1.5);
    const adult = run(0.5, false);
    const ca = adult.cut.creases[0];
    const len = Math.hypot(ca.b[0] - ca.a[0], ca.b[1] - ca.a[1]) / MM;
    expect(len).toBeGreaterThan(16 + 9);
    expect(len).toBeLessThan(16 + 31);
    expect(ca.strength).toBeLessThanOrEqual(0.25);
  });

  it('holes keep >= 60 % of their area at Daycare and >= 85 % from Weekend crafter', () => {
    for (const s of [0, 0.125, 0.5, 0.625]) {
      for (let seed = 1; seed <= 3; seed++) {
        const { cut, plan } = cutRings([outer(), hole(C - 12 * MM, C, 3.5), hole(C + 10 * MM, C, 5)], s, seed, { marginMm: 0.5 });
        const cutHoles = cut.rings.filter((r) => signedArea(r) < 0);
        expect(cutHoles.length).toBe(2);
        const planned = plan.rings.filter((R) => R.hole).map((R) => Math.abs(signedArea(R.pts)));
        const got = cutHoles.map((r) => Math.abs(signedArea(r))).sort((a, b) => a - b);
        planned.sort((a, b) => a - b);
        got.forEach((g, i) => expect(g / planned[i]).toBeGreaterThanOrEqual(holeAreaFloor(s) - 1e-9));
      }
    }
  });

  it('is deterministic', () => {
    const a = cutRings([outer(), hole(C, C, 6)], 0.2, 9).cut;
    const b = cutRings([outer(), hole(C, C, 6)], 0.2, 9).cut;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
