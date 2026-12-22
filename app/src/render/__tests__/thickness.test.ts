import { describe, expect, it } from 'vitest';
import { THICKNESS_JITTER, printDotsPerMm, printRegistrationMm, printRegistrationScale, thicknessFor, thicknessJitter } from '../thickness';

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
  it('cheap, uneven paper varies more from piece to piece (PAP-43)', () => {
    const j = thicknessJitter(3, paper);
    expect(thicknessFor(paper, 0.5, 3, 0.3, 1)).toBe(thicknessFor(paper, 0.5, 3));
    expect(Math.abs(thicknessFor(paper, 0, 3, 0.3, 0.4) / 0.3 - 1)).toBeGreaterThan(2 * Math.abs(j));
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
  it('plate offset scale by skill (PAP-51): 1.0 at the default Weekend crafter, worse below, 0 at God-like', () => {
    expect(printRegistrationScale(0.5)).toBe(1); // the default style's skill: u_regScale 1 keeps the render identical
    expect(printRegistrationScale(0)).toBeCloseTo(1.6, 12);
    expect(printRegistrationScale(0.25)).toBeCloseTo(1.3, 12);
    expect(printRegistrationScale(0.75)).toBeCloseTo(0.8, 12);
    expect(printRegistrationScale(1)).toBe(0);
    const s = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.8, 0.9, 1].map(printRegistrationScale);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeLessThanOrEqual(s[i - 1] + 1e-12); // never worse at higher skill
    expect(printRegistrationScale(NaN)).toBe(1);
    // the newsprint plate stays within the PAP-51 maximum of 0.15 mm even at Daycare
    expect(0.09 * printRegistrationScale(0)).toBeLessThanOrEqual(0.15);
  });
  it('resolution: finer limit at God-like, unchanged up to Master', () => {
    expect(printDotsPerMm(0.5)).toBe(printDotsPerMm(0.75));
    expect(printDotsPerMm(1)).toBeCloseTo(printDotsPerMm(0.75) / 0.75, 9);
  });
});
