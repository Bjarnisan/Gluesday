import { describe, expect, it } from 'vitest';
import { buildBvh, type Bvh } from '../bvh';

type R3 = [number, number, number];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (p: R3, q: R3): R3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p: R3, q: R3): R3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p: R3, q: R3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

function hitTri(v: Float32Array, i: number, o: R3, d: R3): number {
  const g = (k: number): R3 => [v[i * 9 + k], v[i * 9 + k + 1], v[i * 9 + k + 2]];
  const a = g(0), e1 = sub(g(3), a), e2 = sub(g(6), a), p = cross(d, e2), det = dot(e1, p);
  if (Math.abs(det) < 1e-14) return Infinity;
  const t0 = sub(o, a), u = dot(t0, p) / det, q = cross(t0, e1), w = dot(d, q) / det, t = dot(e2, q) / det;
  return u < 0 || w < 0 || u + w > 1 || t <= 0 ? Infinity : t;
}

function trace(bvh: Bvh, v: Float32Array, o: R3, d: R3): { t: number; stack: number } {
  const f = new Float32Array(bvh.nodes), u = new Uint32Array(bvh.nodes);
  let best = Infinity, deepest = 0;
  const st = [0];
  while (st.length) {
    deepest = Math.max(deepest, st.length);
    const n = st.pop()! * 16;
    for (const s of [0, 8]) {
      let t0 = 0, t1 = best;
      for (let c = 0; c < 3; c++) {
        const a = (f[n + s + c] - o[c]) / d[c], b = (f[n + s + 4 + c] - o[c]) / d[c];
        t0 = Math.max(t0, Math.min(a, b));
        t1 = Math.min(t1, Math.max(a, b));
      }
      if (t0 > t1 * 1.000001) continue;
      const count = u[n + s + 7], ref = u[n + s + 3];
      if (count) for (let i = 0; i < count; i++) best = Math.min(best, hitTri(v, bvh.order[ref + i], o, d));
      else st.push(ref);
    }
  }
  return { t: best, stack: deepest };
}

describe('raytrace bvh', () => {
  for (const [name, n, thin] of [['one triangle', 1, false], ['a leaf', 3, false], ['a cloud', 700, false], ['flat paper', 700, true]] as const) {
    it(`finds the same nearest hits as testing every triangle: ${name}`, () => {
      const r = rng(n + (thin ? 7 : 0));
      const v = new Float32Array(n * 9);
      for (let i = 0; i < n; i++) {
        const c = [r() * 100, r() * 140, thin ? Math.floor(r() * 4) * 0.12 : r() * 60];
        for (let k = 0; k < 9; k++) v[i * 9 + k] = c[k % 3] + (thin && k % 3 === 2 ? 0 : (r() - 0.5) * 12);
      }
      const bvh = buildBvh(v, n);
      expect([...bvh.order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      let hits = 0;
      for (let k = 0; k < 400; k++) {
        const o: R3 = [r() * 100, r() * 140, 90];
        const d: R3 = [r() * 100 - o[0], r() * 140 - o[1], -90];
        let brute = Infinity;
        for (let i = 0; i < n; i++) brute = Math.min(brute, hitTri(v, i, o, d));
        const got = trace(bvh, v, o, d);
        expect(got.t).toBe(brute);
        expect(got.stack).toBeLessThan(48);
        if (brute < Infinity) hits++;
      }
      if (n > 100) expect(hits).toBeGreaterThan(50);
    });
  }

  it('stays shallow when every triangle sits on the same spot', () => {
    const v = new Float32Array(5000 * 9);
    for (let i = 0; i < 5000; i++) v.set([0, 0, 0, 1, 0, 0, 0, 1, 0], i * 9);
    expect(buildBvh(v, 5000).depth).toBeLessThan(47);
  });
});
