/**
 * The facets of a sheet that was told its paper (format.ts `feel`). Real crumpled paper is all facets, nearly plane between its
 * creases and sharp only where a fold is, their width set by the paper; the simulation's mesh alone leaves every paper in the same soft
 * billows. So the mesh's faces are gathered into facets of the paper's width, along the sharpest creases where there are any, the edges
 * between them are drawn out smooth, each facet slopes as the faces in it do on the whole (a little bow stays), and where two meet there
 * is a crease. Thin paper also gets fine creases that no mesh this coarse could fold. Pure.
 */
import type { CreaseSheet } from './format';
import type { CreaseLine } from './lines';
import { mulberry } from './sim';

/** Width of a facet (mm): ordinary paper, the thinnest, the thickest. */
const WIDE = 19, WIDE_THIN = 11, WIDE_THICK = 40;
/** How much of its own shape every place keeps: nearly plane, never quite. */
export const BOW = 0.25;
/** A crease at least this sharp in the ball (rad) is where one facet rather ends. */
const CREASE = 0.7;
/** How much farther a face counts as being from a facet that slopes otherwise. */
const UNLIKE = 18;
/** Rounds in which the edges between facets are drawn out. */
const DRAW = 8;

export interface Facets {
  /** Of every face: the slope of its facet (mm per mm, x and y of the canvas). */
  gx: Float64Array;
  gy: Float64Array;
  /** Of every point: canvas mm (x right, y down) with the edges drawn out, and height. */
  x: Float64Array;
  y: Float64Array;
  z: Float32Array;
  /** The edges between facets as creases, the sharper the more the two slope apart: material mm, card centre, y up. */
  edges: CreaseLine[];
}

export function facetsOf(s: CreaseSheet, x0: ArrayLike<number>, y0: ArrayLike<number>): Facets {
  const { tris, z, w, h } = s, feel = s.feel ?? 0;
  const nt = tris.length / 3, nv = z.length;
  const x = Float64Array.from(x0), y = Float64Array.from(y0);
  const gx = new Float64Array(nt), gy = new Float64Array(nt), area = new Float64Array(nt), cx = new Float64Array(nt), cy = new Float64Array(nt);
  const around: number[][] = Array.from({ length: nv }, () => []);
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    around[a].push(t); around[b].push(t); around[c].push(t);
    const ux = x[b] - x[a], uy = y[b] - y[a], uz = z[b] - z[a], vx = x[c] - x[a], vy = y[c] - y[a], vz = z[c] - z[a];
    const det = ux * vy - uy * vx;
    cx[t] = (x[a] + x[b] + x[c]) / 3;
    cy[t] = (y[a] + y[b] + y[c]) / 3;
    if (Math.abs(det) < 1e-9) continue;
    gx[t] = (uz * vy - vz * uy) / det;
    gy[t] = (vz * ux - uz * vx) / det;
    area[t] = Math.abs(det);
  }
  // who lies beside whom, and how sharp the fold between them was
  const key = (a: number, b: number) => (a < b ? a * nv + b : b * nv + a);
  const sharp = new Map<number, number>();
  for (let k = 0; k < s.peak.length; k++) sharp.set(key(s.bend[k * 4 + 2], s.bend[k * 4 + 3]), Math.abs(s.peak[k]));
  const first = new Map<number, number>();
  const beside: [number, number, number, number][][] = Array.from({ length: nt }, () => []);
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const a = tris[t * 3 + e], b = tris[t * 3 + ((e + 1) % 3)], k = key(a, b), o = first.get(k);
      if (o === undefined) first.set(k, t);
      else beside[t].push([o, k, a, b]), beside[o].push([t, k, a, b]);
    }

  // ---- the faces gathered into facets
  const wide = feel > 0 ? WIDE + (WIDE_THIN - WIDE) * feel : WIDE + (WIDE - WIDE_THICK) * feel;
  const r = mulberry(seedOf(s));
  const order = Array.from({ length: nt }, (_, i) => i);
  for (let i = nt - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let seeds: number[] = [];
  for (const t of order) if (seeds.every((q) => Math.hypot(cx[t] - cx[q], cy[t] - cy[q]) > wide * (0.55 + 0.7 * r()))) seeds.push(t);
  let slopes = seeds.map((t): [number, number] => [gx[t], gy[t]]);
  const of = new Int32Array(nt);
  const cost = new Float64Array(nt);
  for (let round = 0; round < 5; round++) {
    cost.fill(Infinity);
    of.fill(-1);
    // a flood from all seeds at once, the nearest first
    const heap: [number, number, number][] = [];
    const push = (e: [number, number, number]) => {
      let i = heap.push(e) - 1;
      while (i && heap[(i - 1) >> 1][0] > e[0]) (heap[i] = heap[(i - 1) >> 1]), (i = (i - 1) >> 1);
      heap[i] = e;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c];
          i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    seeds.forEach((t, i) => push([0, t, i]));
    while (heap.length) {
      const [c, t, i] = pop();
      if (of[t] >= 0) continue;
      of[t] = i;
      for (const [u, k] of beside[t]) {
        if (of[u] >= 0) continue;
        const dx = gx[u] - slopes[i][0], dy = gy[u] - slopes[i][1];
        const next = c + Math.hypot(cx[u] - cx[t], cy[u] - cy[t]) * (1 + UNLIKE * (dx * dx + dy * dy)) + ((sharp.get(k) ?? 0) > CREASE ? wide * 0.35 : 0);
        if (next < cost[u]) (cost[u] = next), push([next, u, i]);
      }
    }
    // every facet's slope, and its middle as the next seed
    const sum = seeds.map(() => [0, 0, 0, 0, 0]);
    for (let t = 0; t < nt; t++) {
      const q = sum[of[t]];
      if (!q) continue;
      q[0] += area[t] * gx[t]; q[1] += area[t] * gy[t]; q[2] += area[t] * cx[t]; q[3] += area[t] * cy[t]; q[4] += area[t];
    }
    slopes = sum.map((q, i) => (q[4] ? [q[0] / q[4], q[1] / q[4]] : slopes[i]));
    if (round === 4) break;
    const near = seeds.map(() => Infinity), next = [...seeds];
    for (let t = 0; t < nt; t++) {
      const i = of[t], q = sum[i];
      if (!q?.[4]) continue;
      const d = Math.hypot(cx[t] - q[2] / q[4], cy[t] - q[3] / q[4]);
      if (d < near[i]) (near[i] = d), (next[i] = t);
    }
    seeds = next;
  }

  // ---- the mesh's steps are taken out of the edges between facets
  const edge = new Map<number, number[]>();
  for (let t = 0; t < nt; t++)
    for (const [u, , a, b] of beside[t]) {
      if (u < t || of[u] === of[t]) continue;
      (edge.get(a) ?? edge.set(a, []).get(a)!).push(b);
      (edge.get(b) ?? edge.set(b, []).get(b)!).push(a);
    }
  const onRim = (v: number) => x0[v] < 0.05 || y0[v] < 0.05 || x0[v] > w - 0.05 || y0[v] > h - 0.05;
  const turn = (t: number) => {
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    return (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a]);
  };
  const was = Float64Array.from({ length: nt }, (_, t) => turn(t));
  for (let round = 0; round < DRAW; round++) {
    const to: [number, number, number][] = [];
    for (const [v, n] of edge) {
      if (onRim(v) || n.length < 2) continue;
      let px = 0, py = 0;
      for (const q of n) (px += x[q]), (py += y[q]);
      // (where three facets meet the point gives way less)
      const share = n.length === 2 ? 0.6 : 0.25;
      to.push([v, x[v] + (px / n.length - x[v]) * share, y[v] + (py / n.length - y[v]) * share]);
    }
    // (no point goes so far that a face at it folds over or all but closes: there would be a hole in the picture)
    for (const [v, px, py] of to) {
      const ox = x[v], oy = y[v];
      x[v] = px;
      y[v] = py;
      if (!around[v].every((t) => turn(t) * was[t] > 0 && Math.abs(turn(t)) > 0.04 * Math.abs(was[t]))) (x[v] = ox), (y[v] = oy);
    }
  }
  const edges: CreaseLine[] = [];
  for (let t = 0; t < nt; t++)
    for (const [u, , a, b] of beside[t]) {
      const i = of[t], j = of[u];
      if (u < t || i === j) continue;
      const jx = slopes[j][0] - slopes[i][0], jy = slopes[j][1] - slopes[i][1];
      // (thin paper creases sharply)
      const sharpness = Math.min(0.75, Math.hypot(jx, jy) * 1.2 * (1 + 0.8 * Math.max(0, feel)));
      // (a ridge where the paper turns down across it)
      if (sharpness > 0.04) edges.push({ pts: [[x[a] - w / 2, h / 2 - y[a]], [x[b] - w / 2, h / 2 - y[b]]], ids: [], s: sharpness, mountain: jx * (cx[u] - cx[t]) + jy * (cy[u] - cy[t]) < 0 });
    }

  // ---- a plane for every facet; a point on an edge lies between the planes that meet there
  const mid = seeds.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < nt; t++) {
    const q = mid[of[t]];
    if (!q) continue;
    q[0] += area[t] * cx[t]; q[1] += area[t] * cy[t]; q[2] += (area[t] * (z[tris[t * 3]] + z[tris[t * 3 + 1]] + z[tris[t * 3 + 2]])) / 3; q[3] += area[t];
  }
  const high = new Float64Array(nv), count = new Float64Array(nv);
  for (let t = 0; t < nt; t++) {
    const i = of[t], q = mid[i];
    if (!q?.[3]) continue;
    for (let e = 0; e < 3; e++) {
      const v = tris[t * 3 + e];
      high[v] += area[t] * (q[2] / q[3] + slopes[i][0] * (x0[v] - q[0] / q[3]) + slopes[i][1] * (y0[v] - q[1] / q[3]));
      count[v] += area[t];
    }
  }
  const flat = Float32Array.from(z, (v, i) => (count[i] ? Math.max(0, (high[i] / count[i]) * (1 - BOW) + v * BOW) : v));
  for (let t = 0; t < nt; t++) {
    const i = of[t];
    if (i >= 0) (gx[t] = slopes[i][0]), (gy[t] = slopes[i][1]);
  }
  return { gx, gy, x, y, z: flat, edges };
}

/** The same sheet, the same facets and fine creases. */
export const seedOf = (s: CreaseSheet): number => s.z.reduce((h, v) => Math.imul(h ^ Math.round(v * 500), 0x01000193) >>> 0, 0x811c9dc5);

/** Short straight creases between the big ones (only thin paper has them), in the shading alone: material mm, card centre, y up. */
export function fineCreases(s: CreaseSheet): CreaseLine[] {
  const r = mulberry(seedOf(s) ^ 0x51f1);
  const count = Math.round((Math.max(0, s.feel ?? 0) * s.w * s.h) / 110);
  return Array.from({ length: count }, () => {
    const x = (r() - 0.5) * s.w, y = (r() - 0.5) * s.h, a = r() * Math.PI, long = 6 + 16 * r() * r();
    const n = Math.max(4, Math.round(long / 2.5));
    const pts = Array.from({ length: n }, (_, i): [number, number] => {
      const u = (i / (n - 1) - 0.5) * long;
      return [x + Math.cos(a) * u, y + Math.sin(a) * u];
    });
    return { pts, ids: [], s: 0.16 + 0.34 * r() * r(), mountain: r() < 0.5 };
  });
}
