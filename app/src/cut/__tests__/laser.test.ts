/**
 * Laser (scissors v2 design section 9 + printadjust laser contract): skill is the set-up. Kerf as an inward offset
 * after island filtering (holes gain k), registration, incomplete torn stretches, second passes, corner over-burn,
 * web opening; God-like exact on subject + m - k/2.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece, lastCutDebug, setCutDebug } from '..';
import { laserCut, laserSetupLite, type LaserCutMeta } from '../laser';
import { circleRing, lookFor, maskFromRings, MM, source, treeSource } from './fixtures';
import { signedArea } from '../../geometry/polygon';
import type { Vec2 } from '../../model/types';

const LV = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
// design table (cardstock): kerf / registration / incomplete per 100 mm / second pass share / web min
const TABLE = [
  [0.42, 2.5, 1.5, 0.6, 0.5],
  [0.386, 1.8, 1.15, 0.46, 0.463],
  [0.352, 1.23, 0.84, 0.34, 0.425],
  [0.285, 0.47, 0.38, 0.15, 0.35],
  [0.217, 0.107, 0.09, 0.04, 0.275],
  [0.184, 0.044, 0.02, 0.01, 0.238],
  [0.15, 0.03, 0, 0, 0.2],
  [0.131, 0.026, 0, 0, 0.175],
  [0.112, 0.022, 0, 0, 0.15],
];

describe('laser set-up', () => {
  it('matches the design table on cardstock and only gets better up the ladder', () => {
    LV.forEach((s, i) => {
      const st = laserSetupLite(s, 'cardstock');
      const [k, reg, inc, sp, web] = TABLE[i];
      expect(st.kerfMm, `kerf ${s}`).toBeCloseTo(k, 2);
      expect(Math.abs(st.registrationMm - reg), `registration ${s}`).toBeLessThan(0.02 * reg + 0.004);
      expect(Math.abs(st.incompletePer100 - inc), `incomplete ${s}`).toBeLessThan(0.02 * inc + 0.006);
      expect(Math.abs(st.secondPassShare - sp), `second pass ${s}`).toBeLessThan(0.02 * sp + 0.006);
      expect(st.webMinMm, `web ${s}`).toBeCloseTo(web, 2);
      if (i > 0) {
        const p = laserSetupLite(LV[i - 1], 'cardstock');
        expect(st.kerfMm).toBeLessThan(p.kerfMm);
        expect(st.registrationMm).toBeLessThanOrEqual(p.registrationMm);
      }
    });
    // God-like: kerf at most .056 mm per side on cardstock
    expect(laserSetupLite(1, 'cardstock').kerfMm / 2).toBeLessThanOrEqual(0.0565);
  });
});

function disc(rMm: number, holeMm = 0) {
  const R = rMm * MM, W = Math.ceil(2 * R + 30 * MM);
  const rings = [circleRing(W / 2, W / 2, R, 1440)];
  if (holeMm > 0) rings.push(circleRing(W / 2, W / 2, holeMm * MM, 1440).reverse());
  return { mask: maskFromRings(rings, W, W), W };
}
const radii = (ring: Vec2[], cx: number, cy: number) => ring.map((p) => Math.hypot(p[0] - cx, p[1] - cy) / MM);

describe('laser cut', () => {
  it('God-like: the edge is exact on subject + m - k/2, the hole grows by k/2', () => {
    const { mask } = disc(20, 8);
    const look = lookFor('laser', 1, { marginMm: 0.3 });
    look.paper.type = 'cardstock';
    const res = cutPiece(source(mask, look), MM);
    const k = res.meta?.kerfMm as number;
    expect(k).toBeGreaterThan(0.1);
    const reg = (res.meta?.registrationMm as number) ?? 0;
    const outer = res.rings.find((r) => signedArea(r) > 0)!;
    const hole = res.rings.find((r) => signedArea(r) < 0)!;
    expect(hole).toBeDefined();
    // centre from the cut itself (the registration moves the whole cut)
    const cx = outer.reduce((a, p) => a + p[0], 0) / outer.length, cy = outer.reduce((a, p) => a + p[1], 0) / outer.length;
    const ro = radii(outer, cx, cy), rh = radii(hole, cx, cy);
    const devO = ro.map((r) => r - (20 + 0.3 - k / 2));
    const devH = rh.map((r) => (8 - 0.3 + k / 2) - r);
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    expect(Math.abs(mean(devO))).toBeLessThan(0.03);
    expect(Math.abs(mean(devH))).toBeLessThan(0.03);
    expect(Math.max(...devO.map(Math.abs))).toBeLessThan(0.1);
    expect(reg).toBeLessThan(0.03);
  });

  it('Daycare set-up: wide kerf, big registration, incomplete torn stretches (meta and debug)', () => {
    setCutDebug(true);
    let inc = 0, reg = 0;
    for (const seed of [1, 2, 3, 4]) {
      const res = cutPiece(treeSource(100, lookFor('laser', 0, { seed })), MM);
      inc += res.meta?.laserIncomplete as number;
      reg += res.meta?.registrationMm as number;
      const lm = (res as typeof res & { laser?: LaserCutMeta }).laser;
      expect(lm?.setup.kerfMm).toBeGreaterThan(0.3);
      expect(lm?.incomplete.length).toBe(res.meta?.laserIncomplete);
      expect((lastCutDebug.events ?? []).filter((e) => e.kind === 'incomplete').length).toBe(res.meta?.laserIncomplete);
    }
    setCutDebug(false);
    expect(inc / 4).toBeGreaterThan(1.5);
    expect(reg / 4).toBeGreaterThan(1);
  });

  it('a web narrower than webMin burns away at Daycare, survives at God-like', () => {
    // two 8 mm discs joined by a .35 mm bridge (one outline), cut on the line
    const W = Math.ceil(30 * MM), H = Math.ceil(16 * MM);
    const R = 4, hb = 0.175, t0 = Math.asin(hb / R);
    const ring: Vec2[] = [];
    for (let i = 0; i <= 90; i++) {
      const a = t0 + ((2 * Math.PI - 2 * t0) * i) / 90;
      ring.push([(8 + R * Math.cos(a)) * MM, (8 + R * Math.sin(a)) * MM]);
    }
    for (let i = 0; i <= 90; i++) {
      const a = Math.PI + t0 + ((2 * Math.PI - 2 * t0) * i) / 90;
      ring.push([(22 + R * Math.cos(a)) * MM, (8 + R * Math.sin(a)) * MM]);
    }
    const mask = maskFromRings([ring], W, H);    const pieces = (s: number) => cutPiece(source(mask, lookFor('laser', s, { marginMm: 0 })), MM).rings.filter((r) => signedArea(r) > 0).length;
    expect(pieces(1)).toBe(1);
    expect(pieces(0)).toBe(2);
  });

  it('cuts a crumb hardly larger than the burnt corner itself (its edge has fewer points than the bite is wide)', () => {
    for (const pxPerMm of [3, 5.9, 11.8])
      for (let size = 0.4; size < 1.2; size += 0.02)
        for (const skill of [0, 0.25, 0.5]) {
          const s = size * pxPerMm;
          const shapes: Vec2[][] = [[[0, 0], [s, 0], [s, s], [0, s]], [[0, 0], [s, 0], [s / 2, s]], [[0, 0], [3 * s, 0], [0, s]]];
          for (const ring of shapes) {
            const out = laserCut([ring], { pxPerMm, seed: 7, skill } as unknown as Parameters<typeof laserCut>[1]);
            for (const q of out.rings.flat()) expect(Number.isFinite(q[0] + q[1]), `${size} mm at skill ${skill}`).toBe(true);
          }
        }
  });
  it('is deterministic per seed at every level', () => {
    for (const s of [0, 0.5, 1]) {
      const a = cutPiece(treeSource(60, lookFor('laser', s, { seed: 4 })), MM);
      const b = cutPiece(treeSource(60, lookFor('laser', s, { seed: 4 })), MM);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});
