import { describe, expect, it } from 'vitest';
import { cureFraction, peelStrength, secondsToSet, settingSummary, tugRisk, TUG_BADGE_RISK, WET_PEEL } from '../glueCure';
import { peelMarksFor } from '../peelMarks';

const paper = { edgeFuzz: 0.3, stiffness: 0.5 };
const fp = { x: 50, y: 50, rotation: 0, w: 40, h: 30 };
const base = { layerId: 'a', glue: 'pva' as const, skill: 0.5, paper, footprint: fp, seed: 7 };

describe('glue cure', () => {
  it('instant glues are set at once; slow ones ramp to set', () => {
    expect(cureFraction('tape-corners', 0)).toBe(1);
    expect(cureFraction('foam-pads', 0)).toBe(1);
    expect(cureFraction('pva', 0)).toBe(0);
    expect(cureFraction('pva', 300)).toBeCloseTo(0.5);
    expect(cureFraction('pva', 1e6)).toBe(1);
    expect(cureFraction('hot-glue', 5)).toBe(1);
    expect(cureFraction('glue-stick', 30)).toBe(1);
    expect(cureFraction('pva', NaN)).toBe(1);
  });
  it('peel strength runs from the wet floor to 1, in order of cure time', () => {
    expect(peelStrength('pva', 0)).toBeCloseTo(WET_PEEL);
    expect(peelStrength('pva', 600)).toBe(1);
    expect(peelStrength('tape-corners', 0)).toBe(1);
    expect(peelStrength('pva', 100)).toBeLessThan(peelStrength('pva', 400));
    expect(secondsToSet('pva', 100)).toBe(500);
    expect(secondsToSet('foam-pads', 0)).toBe(0);
  });
  it('status summary names the slowest glue', () => {
    expect(settingSummary(['tape-corners', 'foam-pads'])).toBe('');
    expect(settingSummary(Array(7).fill('pva'))).toBe('Glue is setting on 7 pieces: about 10 min');
    expect(settingSummary(['hot-glue'])).toBe('Glue is setting on 1 piece: about 5 s');
  });
  it('a young join leaves weaker, smaller marks; absent age is unchanged', () => {
    const set = peelMarksFor(base);
    expect(peelMarksFor({ ...base, ageSeconds: undefined })).toEqual(set);
    expect(peelMarksFor({ ...base, ageSeconds: 1e6 })).toEqual(set);
    const fresh = peelMarksFor({ ...base, ageSeconds: 0 });
    expect(fresh[0].strength).toBeLessThan(set[0].strength);
    expect(fresh[0].w).toBeLessThan(set[0].w);
    // tape is instant: age does not matter
    expect(peelMarksFor({ ...base, glue: 'tape-corners', ageSeconds: 0 })).toEqual(peelMarksFor({ ...base, glue: 'tape-corners' }));
  });
});

describe('tugRisk', () => {
  it('is 0 for loose, in 0..1, and rises with strong glue, thin paper and low skill', () => {
    expect(tugRisk(paper, 'none', 0)).toBe(0);
    const thin = { edgeFuzz: 0.6, stiffness: 0.1 };
    const stiff = { edgeFuzz: 0, stiffness: 1 };
    expect(tugRisk(thin, 'hot-glue', 0)).toBeLessThanOrEqual(1);
    expect(tugRisk(thin, 'pva', 0)).toBeGreaterThan(tugRisk(thin, 'glue-stick', 0));
    expect(tugRisk(thin, 'pva', 0)).toBeGreaterThan(tugRisk(stiff, 'pva', 0));
    expect(tugRisk(thin, 'pva', 0)).toBeGreaterThan(tugRisk(thin, 'pva', 1));
    expect(tugRisk(thin, 'pva', 0)).toBeGreaterThan(TUG_BADGE_RISK);
    expect(tugRisk(stiff, 'foam-pads', 1)).toBeLessThan(TUG_BADGE_RISK);
  });
});
