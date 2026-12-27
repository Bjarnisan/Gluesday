import { describe, expect, it } from 'vitest';
import { buildBvh } from '../bvh';
import { packSheets } from '../pack';
import type { RtMesh } from '../scene';
import { buildWide, EMPTY, LEAN, STACK, type Wide } from '../wide';

/** The search of search.ts, on the processor, with 32-bit floats where rounding decides which boxes are passed by. */
const F = Math.fround;
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
type V3 = [number, number, number];
interface Found { t: number; tri: number }

/** Height at which the ray meets the face, or -1: one-sided, as the shader does it. */
function meet(v: Float32Array, tri: number, o: V3, d: V3): number {
  const q = tri * 9, s = (i: number, j: number): number => v[q + i] - v[q + j];
  const e1 = [s(3, 0), s(4, 1), s(5, 2)], e2 = [s(6, 0), s(7, 1), s(8, 2)];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (det < 1e-20) return -1;
  const w = [o[0] - v[q], o[1] - v[q + 1], o[2] - v[q + 2]], u = (w[0] * p[0] + w[1] * p[1] + w[2] * p[2]) / det;
  if (u < 0 || u > 1) return -1;
  const r = [w[1] * e1[2] - w[2] * e1[1], w[2] * e1[0] - w[0] * e1[2], w[0] * e1[1] - w[1] * e1[0]], k = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det;
  if (k < 0 || u + k > 1) return -1;
  return (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det;
}

/** Every face in turn: what is right. `after`: go on past this face, met at tmin. */
function slow(v: Float32Array, rank: Uint32Array, o: V3, d: V3, tmin: number, after = -1): Found {
  let best = Infinity, hit = -1;
  for (let i = 0; i < rank.length; i++) {
    const t = meet(v, i, o, d);
    if (t < tmin || (t === tmin && (after < 0 || rank[i] <= rank[after]))) continue;
    if (t < best || (t === best && rank[i] < rank[hit])) (best = t), (hit = i);
  }
  return { t: best, tri: hit };
}

function walk(w: Wide, v: Float32Array, rank: Uint32Array, o: V3, d: V3, tmin: number, after = -1): Found {
  const u = w.nodes, f = new Float32Array(u.buffer), inv = d.map((x) => F(1 / (Math.abs(x) > 1e-12 ? x : 1e-12)));
  const steep = F((d[2] / Math.max(Math.hypot(d[0], d[1]), 1e-9)) * (127 / LEAN));
  const stack: number[] = [];
  let best = Infinity, hit = -1, cur = 0;
  for (;;) {
    if (cur >>> 31) {
      const first = cur & 0x0fffffff;
      for (let k = first; k <= first + ((cur >>> 28) & 7); k++) {
        const i = w.order[k], t = meet(v, i, o, d);
        if (t < tmin || (t === tmin && (after < 0 || rank[i] <= rank[after]))) continue;
        if (t < best || (t === best && rank[i] < rank[hit])) (best = t), (hit = i);
      }
    } else {
      const q = cur * 16, got: [number, number][] = [];
      for (let k = 0; k < 4; k++) {
        const lean = (u[q + 7] << (24 - 8 * k)) >> 24;
        if (!(F(lean * steep) <= lean * lean)) continue;
        let t0 = 0, t1 = best;
        for (let c = 0; c < 3; c++) {
          const size = F(2 ** (((u[q + 3] >>> (8 * c)) & 255) - 127) * inv[c]), from = F(F(f[q + c] - F(o[c])) * inv[c]);
          const a = F(F(((u[q + 4 + c] >>> (8 * k)) & 255) * size) + from), b = F(F(((u[q + 8 + c] >>> (8 * k)) & 255) * size) + from);
          t0 = Math.max(t0, inv[c] < 0 ? b : a);
          t1 = Math.min(t1, inv[c] < 0 ? a : b);
        }
        if (t0 <= t1) got.push([t0, u[q + 12 + k]]);
      }
      got.sort((a, b) => b[0] - a[0]).forEach((g) => stack.push(g[1]));
    }
    if (!stack.length) return { t: best, tri: hit };
    cur = stack.pop()!;
  }
}

/** Sheets lying on each other (many at the very same height), leaning slips, slivers and loose bits: like a card, only wilder. */
function pile(seed: number, sheets: number): Float32Array {
  const r = rng(seed), out: number[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3): void => void out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < sheets; k++) {
    const x = r() * 100, y = r() * 100, w = 5 + r() * 60, h = 5 + r() * 60, z = Math.floor(r() * 6) * 0.25, lift = r() < 0.2 ? r() * 20 : 0, t = 0.2;
    quad([x, y, z + t], [x + w, y, z + t], [x + w, y + h, z + t + lift], [x, y + h, z + t + lift]);
    quad([x, y + h, z + lift], [x + w, y + h, z + lift], [x + w, y, z], [x, y, z]);
    quad([x, y, z], [x + w, y, z], [x + w, y, z + t], [x, y, z + t]);
    quad([x + w, y, z], [x + w, y + h, z + lift], [x + w, y + h, z + t + lift], [x + w, y, z + t]);
    if (r() < 0.3) for (let b = 0; b < 20; b++) { const q = (): V3 => [x + r() * 3, y + r() * 3, 2 + r() * 3]; out.push(...q(), ...q(), ...q()); }
    if (r() < 0.1) out.push(x, y, 1, x + 50, y + 1e-5, 1, x + 100, y, 1);
  }
  return Float32Array.from(out);
}
const ranks = (v: Float32Array, n: number): Uint32Array => {
  const rank = new Uint32Array(n);
  buildBvh(v, n).order.forEach((t, i) => (rank[t] = i));
  return rank;
};
const ray = (r: () => number): [V3, V3] => {
  const o: V3 = [r() * 160 - 10, r() * 160 - 10, r() < 0.4 ? 60 : r() * 4];
  if (r() < 0.2) return [o, [0, 0, r() < 0.5 ? -1 : 1]];
  const d: V3 = [r() - 0.5, r() - 0.5, (r() - 0.5) * (r() < 0.3 ? 0.01 : 1)], l = Math.hypot(...d);
  return [o, d.map((x) => x / l) as V3];
};

describe('the tree of four', () => {
  it.each([[1, 20], [2, 40], [3, 150]])('finds what testing every face finds (pile %i)', (seed, sheets) => {
    const v = pile(seed, sheets), n = v.length / 9, w = buildWide(v, n), rank = ranks(v, n), r = rng(seed + 100);
    let met = 0;
    for (let k = 0; k < 1500; k++) {
      const [o, d] = ray(r), a = slow(v, rank, o, d, 0), b = walk(w, v, rank, o, d, 0);
      expect([b.tri, b.t]).toEqual([a.tri, a.t]);
      if (a.tri >= 0) met++;
    }
    expect(met).toBeGreaterThan(200);
  });

  it('goes through films at the very same height in the order of their numbers, each one once', () => {
    const one = [0, 0, 1, 10, 0, 1, 10, 10, 1], v = Float32Array.from(Array.from({ length: 23 }, () => one).flat()), w = buildWide(v, 23), rank = ranks(v, 23);
    const seen: number[] = [];
    for (let h: Found = { t: 0, tri: -1 }; ; ) {
      h = walk(w, v, rank, [7, 3, 5], [0, 0, -1], h.t, h.tri);
      if (h.tri < 0) break;
      seen.push(rank[h.tri]);
    }
    expect(seen).toEqual(Array.from({ length: 23 }, (_, i) => i));
  });

  it('holds every face once, and is never deeper than the shader has room for', () => {
    for (const [seed, sheets] of [[5, 300], [6, 1], [8, 3000]]) {
      const v = pile(seed, sheets), n = v.length / 9, w = buildWide(v, n);
      expect([...w.order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(w.depth).toBeLessThanOrEqual(STACK);
      // (a tree that was cut short to fit is ten times slower and looks no different)
      expect(w.nodeCount).toBeGreaterThanOrEqual(n / 8);
    }
    // (all on one line, growing: the worst there is for a tree)
    const v = new Float32Array(2000 * 9);
    for (let i = 0; i < 2000; i++) { const x = 1.012 ** i * 1e-3; v.set([x, 0, 0, x * 1.001, 0, 0, x, x * 0.001, 0], i * 9); }
    expect(buildWide(v, 2000).depth).toBeLessThanOrEqual(STACK);
  });

  it('never leads back up, whatever the ray: every node is the child of one node, and a place with no child cannot be entered', () => {
    let empty = 0;
    for (const [seed, sheets] of [[1, 1], [2, 40], [3, 150]]) {
      const v = pile(seed, sheets), { nodes: u, nodeCount } = buildWide(v, v.length / 9), f = new Float32Array(u.buffer), seen = new Set<number>();
      for (let q = 0; q < nodeCount * 16; q += 16) {
        const corner: V3 = [f[q], f[q + 1], f[q + 2]];
        for (let k = 0; k < 4; k++) {
          const ref = u[q + 12 + k], low = [4, 5, 6].map((c) => (u[q + c] >>> (8 * k)) & 255), high = [8, 9, 10].map((c) => (u[q + c] >>> (8 * k)) & 255);
          if (ref === EMPTY && low[0] === 255) { empty++; expect([low, high]).toEqual([[255, 255, 255], [0, 0, 0]]); continue; }
          low.forEach((a, c) => expect(a).toBeLessThan(high[c]));
          if (ref >>> 31) continue;
          expect(ref).toBeGreaterThan(q / 16);
          expect(seen.has(ref)).toBe(false);
          seen.add(ref);
        }
        // (straight through the corner all its boxes are measured from: where a box of no size would have let it in)
        walk({ nodes: u, nodeCount, order: Uint32Array.from({ length: v.length / 9 }, (_, i) => i), depth: 0 }, v, new Uint32Array(v.length / 9), [corner[0] - 1, corner[1] - 1, corner[2] - 1], [1, 1, 1].map((x) => x / Math.sqrt(3)) as V3, 0);
      }
      expect(seen.size).toBe(nodeCount - 1);
    }
    expect(empty).toBeGreaterThan(0);
  });

  it('is there for no faces at all', () => {
    const w = buildWide(new Float32Array(0), 0);
    expect(walk(w, new Float32Array(0), new Uint32Array(0), [0, 0, 5], [0, 0, -1], 0).tri).toBe(-1);
  });

  it('is what the graphics card gets, with the number of every face beside it', () => {
    const v = pile(7, 20), n = v.length / 9, normals = new Float32Array(n * 9).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const mesh: RtMesh = { positions: v, normals, uvs: new Float32Array(n * 6), indices: Uint32Array.from({ length: n * 3 }, (_, i) => i), material: 0 } as unknown as RtMesh;
    const p = packSheets([mesh], [0]), u = new Uint32Array(p.tris.buffer);
    expect(p.nodes.byteLength).toBe(p.nodeCount * 64);
    expect(Array.from({ length: n }, (_, i) => u[i * 12 + 7]).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
  });
});
