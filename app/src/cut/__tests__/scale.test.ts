/**
 * Skill lookups of the scissors v2 work (scale.ts): contract mirrors, tables by ladder level, row kinds, papers,
 * blade sharpness, the scissors 'auto' hole size.
 */
import { asResearch } from '../../model/skill';
import { describe, expect, it } from 'vitest';
import {
  atLevel,
  beyondHumanScale,
  beyondPhysicsScale,
  bladeLip,
  bladeSharpnessFor,
  grossCandidates,
  grossCount,
  hash32,
  hashU01,
  keepCandidate,
  ladderToResearch,
  LEVELS,
  minFeatureMm,
  skillRow,
  skillScales,
  anisotropyOf,
  type Level7,
} from '../scale';
import { scissorsAutoHoleMm } from '../holePlan';

const T: Level7 = [10, 20, 30, 40, 50, 60, 70];

describe('scale', () => {
  it('hashes are deterministic, 32-bit and uniform enough', () => {
    expect(hash32(1, 2)).toBe(hash32(1, 2));
    expect(hash32(1, 2)).not.toBe(hash32(2, 1));
    let sum = 0;
    for (let i = 0; i < 4000; i++) {
      const u = hashU01(12345, i);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      sum += u;
    }
    expect(sum / 4000).toBeGreaterThan(0.47);
    expect(sum / 4000).toBeLessThan(0.53);
  });

  it('tables by ladder level: exact at the levels, linear between, Master beyond', () => {
    LEVELS.forEach((s, i) => expect(atLevel(s, T)).toBeCloseTo(T[i], 9));
    expect(atLevel(0.0625, T)).toBeCloseTo(15, 9);
    expect(atLevel(0.9, T)).toBe(70);
    expect(atLevel(-1, T)).toBe(10);
  });

  it('row kinds: God-like follows from Master (mistakes 0, quality perfect, physics x .75, habits kept)', () => {
    expect(beyondHumanScale(1)).toBe(0);
    expect(beyondPhysicsScale(1)).toBeCloseTo(0.75, 9);
    expect(beyondHumanScale(0.75)).toBe(1);
    expect(beyondPhysicsScale(0.75)).toBe(1);
    expect(skillRow('M', 1, T)).toBe(0);
    expect(skillRow('J', 1, T)).toBe(0);
    expect(skillRow('Q', 1, [0, 0.1, 0.2, 0.5, 0.8, 0.9, 0.95])).toBe(1);
    expect(skillRow('P', 1, T)).toBeCloseTo(52.5, 9);
    expect(skillRow('F', 1, T)).toBe(70);
    // up to Master every kind is the table itself
    for (const k of ['M', 'J', 'Q', 'P', 'F'] as const) expect(skillRow(k, 0.5, T, 100)).toBeCloseTo(50, 9);
  });

  it('skill scales of a cut', () => {
    expect(skillScales(1)).toEqual({ ladder: 1, r: ladderToResearch(1), human: 0, physics: beyondPhysicsScale(1) });
    expect(skillScales(Number.NaN).ladder).toBe(0.5);
    expect(skillScales(2).ladder).toBe(1);
    // the ladder levels map onto research [0, .125, .25, .5, .75, .875, 1]
    const R = [0, 0.125, 0.25, 0.5, 0.75, 0.875, 1];
    LEVELS.forEach((s, i) => expect(ladderToResearch(s)).toBeCloseTo(R[i], 6));
  });

  it('gross candidates: a smaller re-cut keeps >= 70 % of its mistakes (same places, fewer)', () => {
    let kept = 0, full = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const pool = grossCandidates(seed, 64);
      const cFull = grossCount(300, asResearch(0.25)), cHalf = grossCount(150, asResearch(0.25));
      const A = pool.filter((c) => keepCandidate(c.u, cFull, 64));
      const B = pool.filter((c) => keepCandidate(c.u, cHalf, 64));
      // nested: every mistake of the smaller cut is one of the bigger cut's
      for (const b of B) expect(A).toContain(b);
      kept += B.length;
      full += A.length;
    }
    expect(kept / full).toBeGreaterThanOrEqual(0.7);
    // God-like: none
    expect(grossCount(300, asResearch(1), 1)).toBe(0);
  });

  it('scissors minimum features (research midpoints)', () => {
    const want: [number, number, number, number, number][] = [
      [0, 13.5, 11, 9, Infinity],
      [0.5, 5.5, 3.5, 3, 12],
      [1, 2.25, 0.9, 1.25, 4],
    ];
    for (const [r, radius, spike, gap, holeMm] of want) {
      const f = minFeatureMm('scissors', asResearch(r));
      expect(f.radiusMm).toBeCloseTo(radius, 9);
      expect(f.spikeMm).toBeCloseTo(spike, 9);
      expect(f.gapMm).toBeCloseTo(gap, 9);
      if (Number.isFinite(holeMm)) expect(f.holeMm).toBeCloseTo(holeMm, 9);
      else expect(f.holeMm).toBe(Infinity);
    }
  });

  it("scissors 'auto' hole size by level (section 7 D_auto)", () => {
    const want: [number, number][] = [[0, Infinity], [0.125, Infinity], [0.25, 20], [0.375, 12], [0.5, 8], [0.625, 6], [0.75, 4], [1, 3]];
    for (const [s, d] of want) expect(scissorsAutoHoleMm(ladderToResearch(s), beyondPhysicsScale(s)), `ladder ${s}`).toBeCloseTo(d, 6);
  });

  it('blade sharpness follows the level (kids get blunt scissors, God-like a perfect blade)', () => {
    let prev = -1;
    for (let s = 0; s <= 1.0001; s += 0.05) {
      const b = bladeSharpnessFor(s);
      expect(b).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = b;
    }
    expect(bladeSharpnessFor(0)).toBeCloseTo(0.15, 9);
    expect(bladeSharpnessFor(1)).toBe(1);
    // the lip of a dull knife or punch: most at Daycare, a trace at Weekend crafter, none from Master up
    expect(bladeLip('knife', 0)).toBeCloseTo(1, 9);
    expect(bladeLip('knife', 0.5)).toBeGreaterThan(0.1);
    expect(bladeLip('knife', 0.5)).toBeLessThan(0.3);
    for (const s of [0.75, 0.875, 1]) for (const t of ['knife', 'punch'] as const) expect(bladeLip(t, s)).toBe(0);
    for (let s = 0; s < 1; s += 0.05) {
      expect(bladeLip('knife', s + 0.05)).toBeLessThanOrEqual(bladeLip('knife', s));
      expect(bladeLip('punch', s)).toBeLessThanOrEqual(bladeLip('knife', s));
    }
  });

  it('paper anisotropy: known papers, 0.5 otherwise', () => {
    expect(anisotropyOf('printer')).toBeGreaterThan(0);
    expect(anisotropyOf('printer')).toBeLessThanOrEqual(1);
    expect(anisotropyOf('no-such-paper')).toBe(0.5);
    expect(anisotropyOf(undefined)).toBe(0.5);
  });
});
