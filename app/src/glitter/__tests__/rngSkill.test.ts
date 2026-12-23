/** The counter-based RNG and the skill table (lane G1). */
import { describe, expect, it } from 'vitest';
import { bell3, draw, hash4, mix32, noise1, rnd } from '../sim/rng';
import { AIM_ERR_DEG, blowDirForSkill, CLING_MULT, clingClassOfPaper, glitterSkillEffects, tanSmall, WANDER_MM } from '../skill';
import { BLOW_DIRS } from '../model';
import { blowsDown } from '../sim/blowDir';
import { SKILL_LADDER } from '../../model/skill';

describe('rng', () => {
  it('is a pure function of its inputs', () => {
    expect(hash4(1, 2, 3, 4)).toBe(hash4(1, 2, 3, 4));
    expect(rnd(9, 8, 7, 6)).toBe(rnd(9, 8, 7, 6));
    // asking in another order changes nothing
    const a = [rnd(1, 1, 0, 0), rnd(1, 2, 0, 0), rnd(1, 3, 0, 0)];
    const b = [rnd(1, 3, 0, 0), rnd(1, 2, 0, 0), rnd(1, 1, 0, 0)].reverse();
    expect(a).toEqual(b);
  });

  it('every argument matters', () => {
    const base = hash4(5, 5, 5, 5);
    expect(hash4(6, 5, 5, 5)).not.toBe(base);
    expect(hash4(5, 6, 5, 5)).not.toBe(base);
    expect(hash4(5, 5, 6, 5)).not.toBe(base);
    expect(hash4(5, 5, 5, 6)).not.toBe(base);
    expect(mix32(0)).toBe(0);
  });

  it('is uniform in [0, 1) (mean, spread and no empty tenth)', () => {
    const n = 20000;
    const bins = new Array(10).fill(0);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = rnd(42, i, 0, 0);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
      bins[Math.floor(v * 10)]++;
    }
    expect(sum / n).toBeGreaterThan(0.49);
    expect(sum / n).toBeLessThan(0.51);
    for (const b of bins) expect(Math.abs(b - n / 10)).toBeLessThan(n / 10 / 8);
  });

  it('neighbouring counters are not correlated', () => {
    let s = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) s += (rnd(1, i, 0, 0) - 0.5) * (rnd(1, i + 1, 0, 0) - 0.5);
    expect(Math.abs(s / n)).toBeLessThan(0.004);
  });

  it('draw() gives distinct numbers for distinct k', () => {
    const h = hash4(3, 1, 2, 3);
    const set = new Set<number>();
    for (let k = 0; k < 50; k++) set.add(draw(h, k));
    expect(set.size).toBe(50);
  });

  it('bell3 stays in [-1, 1] and peaks in the middle', () => {
    let mid = 0;
    let edge = 0;
    for (let i = 0; i < 20000; i++) {
      const v = bell3(hash4(7, i, 0, 0), 0);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      if (Math.abs(v) < 0.1) mid++;
      if (Math.abs(v) > 0.9) edge++;
    }
    expect(mid).toBeGreaterThan(edge * 8);
  });

  it('noise1 is smooth and bounded', () => {
    let prev = noise1(3, 0, 10);
    for (let x = 0.1; x < 200; x += 0.1) {
      const v = noise1(3, x, 10);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.1);
      prev = v;
    }
  });
});

describe('skill table', () => {
  const levels = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
  const effects = levels.map(glitterSkillEffects);

  it('the five levels and the four midpoints are monotone: mistakes fall, coverage rises, cling falls, seam catch falls', () => {
    for (let i = 1; i < effects.length; i++) {
      expect(effects[i].wanderMm).toBeLessThanOrEqual(effects[i - 1].wanderMm);
      expect(effects[i].aimErrDeg).toBeLessThanOrEqual(effects[i - 1].aimErrDeg);
      expect(effects[i].aimTan).toBeLessThanOrEqual(effects[i - 1].aimTan);
      expect(effects[i].puffCoverage).toBeGreaterThanOrEqual(effects[i - 1].puffCoverage);
      expect(effects[i].clingP).toBeLessThanOrEqual(effects[i - 1].clingP);
      expect(effects[i].seamCatch).toBeLessThanOrEqual(effects[i - 1].seamCatch);
    }
    // and strictly across the ladder
    expect(effects[0].wanderMm).toBeGreaterThan(effects[8].wanderMm);
    expect(effects[0].clingP).toBeGreaterThan(effects[8].clingP);
  });

  it('the stops carry the starting values of the doc', () => {
    const stops = SKILL_LADDER.map((s) => glitterSkillEffects(s.value));
    expect(stops[0].wanderMm).toBe(WANDER_MM[0]);
    expect(stops[1].wanderMm).toBe(WANDER_MM[1]);
    expect(stops[2].wanderMm).toBeCloseTo(1.2, 9);
    expect(stops[3].wanderMm).toBeCloseTo(0.5, 9);
    expect(stops.map((s) => s.aimErrDeg)).toEqual([25, 15, 8, 3, 0]);
    expect(stops.map((s) => s.seamCatch)).toEqual([1, 0.9, 0.7, 0.6, 0.5]);
    expect(AIM_ERR_DEG[0]).toBe(25);
  });

  it('God-like has no wander, no aim error and full coverage; its cling is the physics floor (x0.75)', () => {
    const g = glitterSkillEffects(1);
    expect(g.wanderMm).toBe(0);
    expect(g.aimErrDeg).toBe(0);
    expect(g.aimTan).toBe(0);
    expect(g.puffCoverage).toBe(1);
    const m = glitterSkillEffects(0.75);
    expect(g.clingP).toBeCloseTo(m.clingP * 0.75, 9);
    expect(g.seamCatch).toBeGreaterThan(0); // seams still catch
    expect(m.wanderMm).toBeGreaterThan(0);
  });

  it('garbage in gives a usable table', () => {
    for (const v of [NaN, -3, 9, Infinity]) {
      const e = glitterSkillEffects(v);
      expect(Number.isFinite(e.clingP)).toBe(true);
      expect(e.skill).toBeGreaterThanOrEqual(0);
      expect(e.skill).toBeLessThanOrEqual(1);
    }
  });

  it('tanSmall matches the tangent for the angles we use', () => {
    for (const deg of [0, 3, 8, 15, 25]) {
      const rad = (deg * Math.PI) / 180;
      expect(Math.abs(tanSmall(rad) - Math.tan(rad))).toBeLessThan(2e-4);
    }
  });

  it('paper changes cling: tissue 1.5, watercolour 1.3, cardboard 1.2, foil / vellum / glossy 0.8, else 1', () => {
    const m = (id: string) => CLING_MULT[clingClassOfPaper(id)];
    expect(m('tissue')).toBe(1.5);
    expect(m('watercolor')).toBe(1.3);
    expect(m('cardboard')).toBe(1.2);
    expect(m('foil')).toBe(0.8);
    expect(m('vellum')).toBe(0.8);
    expect(m('glossy-photo')).toBe(0.8);
    expect(m('cardstock')).toBe(1);
    expect(m('nonsense')).toBe(1);
  });
});

describe('Daycare never blows towards you (glitter-blow-direction)', () => {
  it('S, SE and SW become E, E and W at Daycare; every other direction and every other level is as picked', () => {
    expect(blowDirForSkill(135, 0)).toEqual({ dir: 90, changed: true });
    expect(blowDirForSkill(180, 0)).toEqual({ dir: 90, changed: true });
    expect(blowDirForSkill(225, 0)).toEqual({ dir: 270, changed: true });
    for (const d of [0, 45, 90, 270, 315] as const) expect(blowDirForSkill(d, 0)).toEqual({ dir: d, changed: false });
    for (const skill of [0.25, 0.5, 0.75, 1]) for (const d of BLOW_DIRS) expect(blowDirForSkill(d, skill), `${skill} ${d}`).toEqual({ dir: d, changed: false });
  });

  it('Daycare means the Daycare stop (the nearest of the five), not only exactly 0', () => {
    expect(blowDirForSkill(180, 0.1).changed).toBe(true);
    expect(blowDirForSkill(180, 0.14).changed).toBe(false);
  });

  it('the result never has a downward part at Daycare, whatever is picked', () => {
    for (const d of BLOW_DIRS) expect(blowsDown(blowDirForSkill(d, 0).dir), `${d}`).toBe(false);
  });
});