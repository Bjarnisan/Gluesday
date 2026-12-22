import { describe, expect, it } from 'vitest';
import { PAPER_TYPES } from '../papers';
import { PAPER_ANISOTROPY } from '../../cut/scale';
import { mirroredGrainAngle } from '../../state/recutRules';
import { glueCockleRidgeAngle } from '../../glue/glueMap';
import { GRAIN_PULL_ENABLED, GRAIN_PULL_MAX_MM, PAPER_GRAIN, cockleRidgeAngle, getPaperGrain, grainAngleFor, grainPull, grainPullMm, roughnessExponentAt } from '../grain';

const lay = (o: { grainAngle?: number; rotation?: number; flipX?: boolean }) => ({ grainAngle: o.grainAngle, transform: { rotation: o.rotation ?? 0, flipX: o.flipX ?? false } });

describe('paper grain table', () => {
  it('has an entry for every paper, equal to the cut anisotropy table', () => {
    for (const p of PAPER_TYPES) {
      expect(PAPER_GRAIN[p.id], p.id).toBeDefined();
      expect(PAPER_GRAIN[p.id].strength).toBe(PAPER_ANISOTROPY[p.id]);
    }
    expect(PAPER_GRAIN.foil.strength).toBe(0);
    expect(PAPER_GRAIN.kraft.longFibre).toBe(true);
  });
  it('an unknown or absent paper has no grain', () => {
    expect(getPaperGrain(undefined).strength).toBe(0);
    expect(getPaperGrain('nope').strength).toBe(0);
    expect(getPaperGrain('toString').strength).toBe(0);
  });
  it('an unknown paper has neutral ratios and every listed paper has ratios >= 1', () => {
    for (const id of [undefined, 'nope', 'toString']) {
      const g = getPaperGrain(id);
      expect([g.tearRatio, g.fringeFactor, g.mdCdStiffness, g.hygro]).toEqual([1, 1, 1, 1]);
    }
    for (const p of PAPER_TYPES) {
      const g = PAPER_GRAIN[p.id];
      for (const v of [g.tearRatio, g.fringeFactor, g.mdCdStiffness, g.hygro]) expect(v, p.id).toBeGreaterThanOrEqual(1);
    }
    expect(PAPER_GRAIN.foil.tearRatio).toBe(1);
    expect(PAPER_GRAIN.newspaper.tearRatio).toBeGreaterThanOrEqual(2.2);
    expect(PAPER_GRAIN.kraft.tearRatio).toBe(2);
  });
});

describe('roughnessExp', () => {
  it('is neutral (0) for every paper and for an unknown paper', () => {
    for (const p of PAPER_TYPES) expect(PAPER_GRAIN[p.id].roughnessExp, p.id).toBe(0);
    expect(getPaperGrain('nope').roughnessExp).toBe(0);
  });
  it('roughnessExponentAt is the base at any angle when neutral, and blends by sin^2 otherwise', () => {
    for (const a of [0, 0.4, Math.PI / 2, NaN]) expect(roughnessExponentAt('kraft', a)).toBe(0.7);
    expect(roughnessExponentAt(undefined, 1, 0.5)).toBe(0.5);
    const saved = PAPER_GRAIN.kraft.roughnessExp;
    (PAPER_GRAIN.kraft as { roughnessExp: number }).roughnessExp = 0.2;
    try {
      expect(roughnessExponentAt('kraft', 0)).toBeCloseTo(0.7, 12);
      expect(roughnessExponentAt('kraft', Math.PI / 2)).toBeCloseTo(0.9, 12);
      expect(roughnessExponentAt('kraft', Math.PI)).toBeCloseTo(0.7, 12);
    } finally {
      (PAPER_GRAIN.kraft as { roughnessExp: number }).roughnessExp = saved;
    }
  });
});

describe('grainAngleFor', () => {
  it('absent angle and no rotation is 0', () => expect(grainAngleFor(lay({}))).toBe(0));
  it('adds the rotation', () => expect(grainAngleFor(lay({ grainAngle: 0.2, rotation: 0.3 }))).toBeCloseTo(0.5, 12));
  it('mirrors like recutRules (flip, then rotate)', () => {
    expect(grainAngleFor(lay({ grainAngle: 0.4, flipX: true }))).toBeCloseTo(mirroredGrainAngle(0.4), 12);
    expect(grainAngleFor(lay({ grainAngle: 0.4, flipX: true, rotation: 0.1 }))).toBeCloseTo(-0.3, 12);
  });
  it('a quarter turn adds pi/2 and the result wraps into (-pi/2, pi/2]', () => {
    expect(grainAngleFor(lay({}), { quarterTurn: true })).toBeCloseTo(Math.PI / 2, 12);
    const a = grainAngleFor(lay({ grainAngle: 3, rotation: 4 }));
    expect(a).toBeGreaterThan(-Math.PI / 2 - 1e-12);
    expect(a).toBeLessThanOrEqual(Math.PI / 2 + 1e-12);
  });
});

describe('cockle direction', () => {
  it('ridges run along the grain (the sheet swells across it and buckles under that squeeze)', () => {
    expect(cockleRidgeAngle(0)).toBeCloseTo(0, 12);
    expect(glueCockleRidgeAngle(undefined)).toBeCloseTo(0, 12);
    expect(glueCockleRidgeAngle(Math.PI / 2)).toBeCloseTo(Math.PI / 2, 12);
  });
});

describe('grain pull', () => {
  it('is 0 along and across the grain, signed between, and independent of the grain direction sign', () => {
    // grain along x; edge along x (n = y): 0
    expect(grainPull(1, 0, 0, 1, 0, 1)).toBeCloseTo(0, 12);
    // edge along y (n = -x): across, 0
    expect(grainPull(0, 1, -1, 0, 0, 1)).toBeCloseTo(0, 12);
    const c = Math.SQRT1_2;
    const a = grainPull(c, c, -c, c, 0, 1);
    expect(Math.abs(a)).toBeCloseTo(1, 12);
    expect(grainPull(c, c, -c, c, Math.PI, 1)).toBeCloseTo(a, 12);
    // walking the edge the other way (t and n both reversed) gives the same signed pull along the reversed normal
    expect(grainPull(-c, -c, c, -c, 0, 1)).toBeCloseTo(a, 12);
  });
  it('amount 0 is exactly 0', () => expect(grainPull(0.6, 0.8, -0.8, 0.6, 0.3, 0)).toBe(0));
  it('has the sign of (n.g)(t.g)', () => {
    const c = Math.SQRT1_2;
    expect(grainPull(c, c, -c, c, 0, 1)).toBeLessThan(0); // (-c)(c)
    expect(grainPull(c, -c, c, c, 0, 1)).toBeGreaterThan(0); // (c)(c)
  });
  it('is off by default and scales with strength and human', () => {
    expect(GRAIN_PULL_ENABLED).toBe(true);
    expect(grainPullMm('kraft', 1)).toBeGreaterThan(0);
    expect(grainPullMm('kraft', 1, true)).toBeCloseTo(0.8 * GRAIN_PULL_MAX_MM, 12);
    expect(grainPullMm('kraft', 0, true)).toBe(0); // God-like stays clean
    expect(grainPullMm('foil', 1, true)).toBe(0);
    expect(grainPullMm(undefined, 1, true)).toBe(0);
  });
});
