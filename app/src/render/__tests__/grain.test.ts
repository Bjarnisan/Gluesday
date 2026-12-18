/**
 * The grain texture (render/capture/grain.ts): zero mean, unit sd per channel, independent channels, tileable,
 * Selwyn-like averaging in the mips (sd drops ~ 1 / linear size once the box exceeds the clump).
 */
import { describe, expect, it } from 'vitest';
import { GRAIN_N, grainField, grainMips, grainTexel } from '../capture/grain';

const N = 512;
const level0 = grainField(N);

function stats(d: Float32Array, ch: number): { mean: number; sd: number } {
  let s = 0, s2 = 0;
  const n = d.length / 4;
  for (let i = 0; i < n; i++) {
    const v = d[i * 4 + ch];
    s += v;
    s2 += v * v;
  }
  const mean = s / n;
  return { mean, sd: Math.sqrt(s2 / n - mean * mean) };
}

describe('grain texture', () => {
  it('every channel: zero mean, unit sd (+- 4 %)', () => {
    for (let ch = 0; ch < 4; ch++) {
      const { mean, sd } = stats(level0, ch);
      expect(Math.abs(mean), `ch ${ch} mean`).toBeLessThan(0.03);
      expect(sd, `ch ${ch} sd`).toBeGreaterThan(0.96);
      expect(sd, `ch ${ch} sd`).toBeLessThan(1.04);
    }
  });

  it('channels are uncorrelated (luma, the two dye speckles, the coarse clumps)', () => {
    const n = level0.length / 4;
    for (const [a, b] of [[0, 1], [0, 2], [1, 2], [0, 3]]) {
      let s = 0;
      for (let i = 0; i < n; i++) s += level0[i * 4 + a] * level0[i * 4 + b];
      expect(Math.abs(s / n), `corr ${a}-${b}`).toBeLessThan(0.05);
    }
  });

  it('tiles seamlessly: texel GRAIN_N wraps to texel 0', () => {
    // the field at the last texel and its neighbour across the edge are continuous: compare with a shifted copy
    const a = grainTexel(GRAIN_N - 1, 10);
    const b = grainTexel(-1 + GRAIN_N, 10);
    expect(a).toEqual(b);
    const c = grainTexel(0, 5);
    const d = grainTexel(GRAIN_N, 5);
    c.forEach((v, i) => expect(d[i]).toBeCloseTo(v, 9));
  });

  it('mips average like grain seen through bigger pixels (Selwyn): sd falls, mean stays 0', () => {
    const mips = grainMips(level0, N);
    const sds = mips.slice(0, 5).map((m) => stats(m, 0).sd);
    for (let l = 1; l < 5; l++) expect(sds[l]).toBeLessThan(sds[l - 1]);
    // beyond the clump size the sd halves per level (area x4): levels 3 -> 4 within 0.4..0.62
    expect(sds[4] / sds[3]).toBeGreaterThan(0.4);
    expect(sds[4] / sds[3]).toBeLessThan(0.62);
    expect(Math.abs(stats(mips[3], 0).mean)).toBeLessThan(0.03);
  });
});
