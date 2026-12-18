/**
 * Tape end profiles: the box-filtered mip chain the tape shader reads at its pixel footprint (critic
 * paper-J: a point-sampled hand-torn end aliased into a staircase with stray pixels at export scale).
 */
import { describe, expect, it } from 'vitest';
import { PROFILE_N, profileMips, tapeProfile, tapeSpec } from '../tapeLook';

describe('tape profile mips', () => {
  const spec = tapeSpec('masking', 60, 19, '#e6d9b3', 0, 7);
  const pr = tapeProfile(spec);
  const mips = profileMips(pr.data, pr.n);

  it('is a complete chain down to one sample (a complete WebGL mip chain)', () => {
    expect(mips.length).toBe(Math.log2(PROFILE_N) + 1);
    mips.forEach((m, k) => expect(m.length).toBe(Math.max(1, PROFILE_N >> k) * 4));
    expect(mips[0]).toBe(pr.data);
  });

  it('keeps the mean of every channel (end offsets and fibre lengths) at every level', () => {
    const mean = (a: Float32Array, c: number) => {
      let s = 0;
      for (let i = c; i < a.length; i += 4) s += a[i];
      return s / (a.length / 4);
    };
    for (let c = 0; c < 4; c++) {
      const m0 = mean(mips[0], c);
      for (const m of mips) expect(mean(m, c)).toBeCloseTo(m0, 4);
    }
  });

  it('smooths the hand-torn end: the sample-to-sample jitter shrinks level by level', () => {
    // a torn masking end (style 2) has sub-0.1 mm wiggle: its high-frequency energy must fall
    expect(spec.ends).toContain(2);
    const c = spec.ends[0] === 2 ? 0 : 1;
    const jitter = (a: Float32Array) => {
      let s = 0;
      const n = a.length / 4;
      for (let i = 1; i < n - 1; i++) s += Math.abs(a[(i + 1) * 4 + c] - 2 * a[i * 4 + c] + a[(i - 1) * 4 + c]);
      return s / Math.max(1, n - 2);
    };
    // second differences per sample, scaled to the same mm spacing (x 4 per halving of the rate)
    const j0 = jitter(mips[0]);
    const j2 = jitter(mips[2]) / 16;
    expect(j0).toBeGreaterThan(0);
    expect(j2).toBeLessThan(j0 * 0.5);
  });

  it('fibre lengths average to their mean coverage (no isolated full-length fibres at coarse levels)', () => {
    const c = 2;
    const max0 = Math.max(...Array.from({ length: PROFILE_N }, (_, i) => mips[0][i * 4 + c]));
    const max3 = Math.max(...Array.from({ length: PROFILE_N >> 3 }, (_, i) => mips[3][i * 4 + c]));
    if (spec.ends[0] === 2) {
      expect(max0).toBeGreaterThan(0.1);
      expect(max3).toBeLessThan(max0);
    }
  });
});
