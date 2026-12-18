/**
 * Subject holes (holePlan.ts): detection and size, the seed-free decisions, rotation-invariant ranks, technique
 * shares, the fold axis and the access-slit targets.
 */
import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../model/types';
import { area, centroid, resample, type Ring } from '../../geometry/polygon';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch } from '../scale';
import {
  D_CUTOUT_TRACED,
  decideHoles,
  findHoles,
  holeMarginMm,
  mirrorAxis,
  rankHoles,
  scissorsAutoHoleMm,
  slitTargets,
  techniqueShares,
  type DecideHolesOptions,
  type SubjectHole,
} from '../holePlan';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

/** A synthetic circular subject hole (no local field: the area stands for the shrunk area). */
function hole(id: number, cx: number, cy: number, dMm: number, designed = true): SubjectHole {
  const ring = circleRing(cx, cy, (dMm / 2) * MM, 96).reverse();
  return {
    id,
    designed,
    ring,
    islands: [],
    areaMm2: Math.PI * (dMm / 2) ** 2,
    centroid: [cx, cy],
    interior: [cx, cy],
    diameterMm: dMm,
    diameterUpperMm: dMm,
  };
}

function opts(ladder: number, extra: Partial<DecideHolesOptions> = {}): DecideHolesOptions {
  return {
    fillHoles: 'auto',
    ladder,
    r: ladderToResearch(ladder),
    human: beyondHumanScale(ladder),
    physics: beyondPhysicsScale(ladder),
    marginMm: 2.5,
    aimMarginMm: 2.5,
    lookSeed: 7,
    cutSeed: 1234,
    grainAngle: 0,
    pieceCentroid: [0, 0],
    thicknessMm: 0.1,
    pxPerMm: MM,
    ...extra,
  };
}

const LEVELS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 1];

describe('subject holes', () => {
  it('finds a designed hole and measures its inscribed diameter', () => {
    const R = 25 * MM, r = 6 * MM, W = Math.ceil(2 * R + 20 * MM);
    const rings = [circleRing(W / 2, W / 2, R), circleRing(W / 2, W / 2, r).reverse()];
    const src = source(maskFromRings(rings, W, W), lookFor('scissors', 0.5), { outline: rings });
    const hs = findHoles(src, MM);
    expect(hs.length).toBe(1);
    expect(hs[0].designed).toBe(true);
    // 2 x max EDT on the local grid (.25 mm cells here) reads ~1.5 cells small (the coverage EDT's sub-cell bias)
    expect(hs[0].diameterMm).toBeGreaterThan(11.2);
    expect(hs[0].diameterMm).toBeLessThan(12.2);
    expect(hs[0].areaMm2).toBeCloseTo(Math.PI * 36, 0);
    // below the useful size: not measured (area bound only)
    const small = findHoles(src, MM, { minUsefulDiameterMm: 20 });
    expect(Number.isNaN(small[0].diameterMm)).toBe(true);
    expect(small[0].diameterUpperMm).toBeCloseTo(12, 1);
  });

  it("'auto' cuts the holes the hand would bother with; traced holes need 1.3 x that", () => {
    const Ds = [2.5, 3.5, 4.6, 6.9, 9.2, 13.8, 23, 32];
    for (const s of LEVELS) {
      const dAuto = scissorsAutoHoleMm(ladderToResearch(s), beyondPhysicsScale(s));
      for (const designed of [true, false]) {
        const hs = Ds.map((d, i) => hole(i, i * 40 * MM, 0, d, designed));
        const dec = decideHoles(hs, opts(s));
        dec.forEach((d, i) => {
          expect(d.cut, `ladder ${s} D ${Ds[i]} designed ${designed}`).toBe(Ds[i] >= dAuto * (designed ? 1 : 1.3));
          expect(d.reason).toBe(d.cut ? 'auto' : 'small');
        });
      }
    }
  });

  it("'Cut out': every designed hole that stays open; traced holes from the level's floor; 'Leave': none", () => {
    const Ds = [0.4, 1, 2.5, 4.6, 6.9, 32];
    for (const s of LEVELS) {
      const des = decideHoles(Ds.map((d, i) => hole(i, i * 40 * MM, 0, d, true)), opts(s, { fillHoles: false }));
      des.forEach((d, i) => expect(d.cut, `designed ladder ${s} D ${Ds[i]}`).toBe(Ds[i] >= 0.5));
      const floor = D_CUTOUT_TRACED[Math.min(6, Math.round(Math.min(s, 0.75) * 8))] * beyondPhysicsScale(s);
      const tr = decideHoles(Ds.map((d, i) => hole(i, i * 40 * MM, 0, d, false)), opts(s, { fillHoles: false }));
      tr.forEach((d, i) => expect(d.cut, `traced ladder ${s} D ${Ds[i]}`).toBe(Ds[i] >= floor));
      const leave = decideHoles(Ds.map((d, i) => hole(i, i * 40 * MM, 0, d, true)), opts(s, { fillHoles: true }));
      expect(leave.every((d) => !d.cut && d.reason === 'leave')).toBe(true);
    }
  });

  it('decisions have no seed: another piece seed cuts the same holes with the same technique', () => {
    const hs = [3, 5, 8, 12, 20].map((d, i) => hole(i, i * 40 * MM, 0, d));
    for (const s of [0.25, 0.5, 1]) {
      const a = decideHoles(hs, opts(s, { fillHoles: false, cutSeed: 1 }));
      const b = decideHoles(hs, opts(s, { fillHoles: false, cutSeed: 999 }));
      expect(b.map((d) => [d.cut, d.technique])).toEqual(a.map((d) => [d.cut, d.technique]));
      // only the marks seed differs
      expect(b.map((d) => d.seed)).not.toEqual(a.map((d) => d.seed));
    }
  });

  it('hole margin: min(m_a, .2 D) on or outside the line, m inside it', () => {
    expect(holeMarginMm(2.5, 3, 20)).toBe(3);
    expect(holeMarginMm(2.5, 3, 5)).toBeCloseTo(1, 9);
    expect(holeMarginMm(0, 0, 5)).toBe(0);
    expect(holeMarginMm(-1, -1, 5)).toBe(-1);
  });

  it('ranks are rotation invariant (subject and grain rotated together)', () => {
    const pts: [number, number, number][] = [[30, 0, 8], [-20, 10, 8], [0, -25, 5], [15, 15, 12], [-10, -10, 3]];
    const make = (ang: number) =>
      pts.map(([x, y, d], i) => {
        const c = Math.cos(ang), s = Math.sin(ang);
        return hole(i, (x * c - y * s) * MM, (x * s + y * c) * MM, d);
      });
    const r0 = rankHoles(make(0), [0, 0], 0.2, MM);
    for (const ang of [Math.PI / 2, 0.65, 2.5]) expect(rankHoles(make(ang), [0, 0], 0.2 + ang, MM)).toEqual(r0);
    // biggest first
    expect(r0[3]).toBe(0);
  });

  it('technique shares by level (God-like always pokes; card halves the poke below Weekend crafter)', () => {
    const g = techniqueShares(1, 0.1);
    expect(g.pierce).toBe(1);
    expect(g.slit + g.fold).toBeCloseTo(0, 9);
    const d = techniqueShares(0, 0.1);
    expect(d).toMatchObject({ pierce: 0 });
    expect(d.slit).toBeCloseTo(0.9, 9);
    expect(d.fold).toBeCloseTo(0.1, 9);
    const t = techniqueShares(0.375, 0.1), card = techniqueShares(0.375, 0.3);
    expect(card.pierce).toBeCloseTo(0.5 * t.pierce, 9);
    expect(card.slit).toBeCloseTo(t.slit + 0.5 * t.pierce, 9);
    for (const s of LEVELS) {
      const sh = techniqueShares(s, 0.1);
      expect(sh.pierce + sh.slit + sh.fold).toBeCloseTo(1, 9);
    }
  });

  it('techniques over 48 holes are within +-.15 of the shares', () => {
    const hs: SubjectHole[] = [];
    for (let i = 0; i < 48; i++) hs.push(hole(i, (i % 8) * 30 * MM, Math.floor(i / 8) * 30 * MM, 8 + (i % 5) * 0.37));
    for (const s of [0, 0.25, 0.375, 0.5, 0.75]) {
      const sh = techniqueShares(s, 0.1);
      const dec = decideHoles(hs, opts(s, { fillHoles: false, pieceCentroid: [105 * MM, 75 * MM] }));
      const n = dec.length;
      const share = (t: string) => dec.filter((d) => d.technique === t).length / n;
      expect(Math.abs(share('pierce') - sh.pierce), `pierce at ${s}`).toBeLessThanOrEqual(0.15);
      expect(Math.abs(share('slit') - sh.slit), `slit at ${s}`).toBeLessThanOrEqual(0.15);
      expect(Math.abs(share('fold') - sh.fold), `fold at ${s}`).toBeLessThanOrEqual(0.15);
      for (const d of dec) if (d.technique === 'fold') expect(d.fold).toBeDefined();
    }
  });

  it('fold axis: a mirror axis through the centre, the one nearest the grain', () => {
    const disc = circleRing(100, 100, 40, 128);
    for (const g of [0, 0.4, Math.PI / 2]) {
      const ax = mirrorAxis(disc, 80, g)!;
      expect(ax).not.toBeNull();
      expect(Math.hypot(ax.p[0] - 100, ax.p[1] - 100)).toBeLessThan(0.5);
      expect(Math.abs(Math.sin(Math.atan2(ax.d[1], ax.d[0]) - g))).toBeLessThan(0.02);
    }
    // a scalene triangle has no mirror axis
    const tri: Ring = [[0, 0], [100, 10], [30, 70]];
    expect(mirrorAxis(tri, 40, 0)).toBeNull();
    // a rectangle: its axes only
    const rect: Ring = [[0, 0], [100, 0], [100, 40], [0, 40]];
    const ra = mirrorAxis(rect, 40, 0.3)!;
    expect(Math.abs(ra.d[1])).toBeLessThan(1e-2);
  });

  it('access slits open into the nearest open region: the edge, or an earlier slit hole (chain)', () => {
    // outer square 0..200; hole A near the left edge, hole B next to A (farther from the edge than from A)
    // plan rings are densely resampled (the closest pair is a vertex pair)
    const outer: Ring = resample([[0, 0], [200, 0], [200, 200], [0, 200]], 1);
    const A = circleRing(30, 100, 15, 64).reverse();
    const B = circleRing(70, 100, 15, 64).reverse();
    const rings: Ring[] = [outer, A, B];
    const t = slitTargets(rings, [{ ring: 1, outer: 0 }, { ring: 2, outer: 0 }], 2);
    expect(t.get(1)!.to).toBe(0);
    expect(t.get(2)!.to).toBe(1);
    expect(t.get(1)!.wallPx).toBeCloseTo(15, 0);
    expect(t.get(2)!.wallPx).toBeCloseTo(10, 0);
    // direction from the anchor toward the target
    const a = rings[1][t.get(1)!.anchor];
    expect(a[0]).toBeLessThan(17);
    expect(t.get(1)!.dir[0]).toBeLessThan(-0.95);
    // the area of the rings is not touched
    expect(area(rings[1])).toBeGreaterThan(0);
    const c: Vec2 = centroid(rings[2]);
    expect(c[0]).toBeCloseTo(70, 0);
  });
});
