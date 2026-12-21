import { describe, expect, it } from 'vitest';
import { THICKNESS_JITTER, printDotsPerMm, printRegistrationMm, thicknessFor, thicknessJitter } from '../thickness';

const paper = { id: 'cardstock', thicknessMm: 0.3 };

describe('thickness variation (SKL-42)', () => {
  it('no seed: exactly the paper constant', () => {
    expect(thicknessFor(paper, 1)).toBe(0.3);
    expect(thicknessJitter(undefined, paper)).toBe(0);
  });
  it('deterministic, within +-4 %, varying between seeds', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => thicknessJitter(s, paper));
    expect(v).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((s) => thicknessJitter(s, paper)));
    for (const j of v) expect(Math.abs(j)).toBeLessThanOrEqual(THICKNESS_JITTER);
    expect(new Set(v).size).toBeGreaterThan(5);
  });
  it('unchanged up to Master, reduced to 0.75 of the variation at God-like (not zero)', () => {
    const j = thicknessJitter(3, paper);
    expect(j).not.toBe(0);
    for (const s of [0, 0.25, 0.5, 0.75]) expect(thicknessFor(paper, s, 3)).toBeCloseTo(0.3 * (1 + j), 12);
    expect(thicknessFor(paper, 1, 3)).toBeCloseTo(0.3 * (1 + 0.75 * j), 12);
  });
  it('honours a base override', () => {
    expect(thicknessFor(paper, 0.5, undefined, 0.5)).toBe(0.5);
  });
});

describe('print registration and resolution (SKL-42)', () => {
  it('registration: x0.75 at God-like only', () => {
    expect(printRegistrationMm(0.75, 'riso')).toBeCloseTo(0.2, 12);
    expect(printRegistrationMm(0, 'riso')).toBeCloseTo(0.2, 12);
    expect(printRegistrationMm(1, 'riso')).toBeCloseTo(0.15, 12);
    expect(printRegistrationMm(1)).toBeCloseTo(0.09, 12);
  });
  it('resolution: finer limit at God-like, unchanged up to Master', () => {
    expect(printDotsPerMm(0.5)).toBe(printDotsPerMm(0.75));
    expect(printDotsPerMm(1)).toBeCloseTo(printDotsPerMm(0.75) / 0.75, 9);
  });
});
