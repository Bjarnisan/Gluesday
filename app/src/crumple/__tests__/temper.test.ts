import { describe, expect, it } from 'vitest';
import { makeSheet, onFold } from '../sim';
import { stepFor } from '../story';
import { KINDS, SHARE, temperOf, wavesOf } from '../temper';

const [w, h] = [127, 177.8], seeds = Array.from({ length: 60 }, (_, i) => i + 1);

/** Twice the area of every triangle. */
const twice = (m: Float32Array, tris: Uint32Array) => Array.from({ length: tris.length / 3 }, (_, t) => {
  const [a, b, c] = [tris[t * 3] * 2, tris[t * 3 + 1] * 2, tris[t * 3 + 2] * 2];
  return (m[b] - m[a]) * (m[c + 1] - m[a + 1]) - (m[b + 1] - m[a + 1]) * (m[c] - m[a]);
});

describe('how a sheet was handled', () => {
  it('is the same for the same seed, and every kind comes up about as often as it should', () => {
    expect(temperOf(5, w, h)).toEqual(temperOf(5, w, h));
    const kinds = seeds.map((s) => temperOf(s, w, h).kind);
    KINDS.forEach((k, i) => expect(Math.abs(kinds.filter((v) => v === k).length / kinds.length - SHARE[i])).toBeLessThan(SHARE[i] ? 0.15 : 1e-9));
  });

  it('a sheet pressed lightly has long folds, no sheet more than four, and never two side by side', () => {
    for (const s of seeds) {
      const { kind, folds } = temperOf(s, w, h);
      expect(folds.length).toBeLessThanOrEqual(4);
      if (kind === 'light') expect(folds.length).toBeGreaterThanOrEqual(2);
      for (const a of folds) for (const b of folds) if (a !== b && Math.abs(a.dx * b.dy - a.dy * b.dx) < 0.2) expect(Math.abs((a.x - b.x) * b.dy - (a.y - b.y) * b.dx)).toBeGreaterThan(20);
    }
  });

  it('the mesh lies along a long fold, and is still a whole sheet', () => {
    for (const s of seeds.filter((q) => temperOf(q, w, h).folds.length).slice(0, 8)) {
      const { folds, size } = temperOf(s, w, h), step = stepFor(w, h, 0.3, undefined, size), { mat, tris, edges } = makeSheet(w, h, step, s, folds);
      const plain = makeSheet(w, h, step, s), least = Math.min(...twice(plain.mat, plain.tris));
      // (no triangle is made thinner than a tenth of a step, unless the mesh had a sliver before)
      const two = twice(mat, tris);
      expect(Math.min(...two)).toBeGreaterThanOrEqual(Math.min(step * step * 0.1, least) - 1e-3);
      expect(two.reduce((p, q) => p + q, 0) / 2 / (w * h)).toBeCloseTo(1, 3);
      let along = 0, long = 0;
      for (const f of folds) {
        for (let q = Math.max(f.from, -300); q < Math.min(f.to, 300); q++) if (Math.abs(f.x + q * f.dx) < w / 2 && Math.abs(f.y + q * f.dy) < h / 2) long++;
        for (let e = 0; e < edges.length; e += 2) {
          const [a, b] = [edges[e] * 2, edges[e + 1] * 2];
          if (onFold(f, mat[a], mat[a + 1]) && onFold(f, mat[b], mat[b + 1])) along += Math.hypot(mat[a] - mat[b], mat[a + 1] - mat[b + 1]);
        }
      }
      expect(along / long).toBeGreaterThan(0.75);
    }
  });

  it('broad waves lie on the table and are a few mm high', () => {
    for (const s of seeds) {
      const t = temperOf(s, w, h), z = wavesOf(t, s, makeSheet(w, h, 6, s).mat), top = Math.max(...z);
      expect(Math.min(...z)).toBeCloseTo(0, 5);
      expect(top).toBeLessThan(t.wave * 2.2 + 0.01);
      if (t.kind === 'light') expect(top).toBeGreaterThan(1.5);
    }
  });
});
