/**
 * Low-resolution coverage + signed distance (with nearest-point indices) for glue generation.
 * Pure JS (no canvas) so it runs in workers and unit tests.
 */
import { finish } from '../util/steps';
import type { Ring } from '../build/types';

/**
 * Even-odd rasterisation of rings sampled at cell centres.
 * Cell (i,j) centre = (ox + (i+0.5)*cell, oy + (j+0.5)*cell) in ring coordinates.
 */
export function rasterizeRings(rings: Ring[], ox: number, oy: number, cell: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const rows: number[][] = new Array(h);
  for (let j = 0; j < h; j++) rows[j] = [];
  for (const r of rings) {
    const n = r.length;
    if (n < 3) continue;
    for (let k = 0; k < n; k++) {
      const a = r[k];
      const b = r[(k + 1) % n];
      let y0 = (a[1] - oy) / cell - 0.5;
      let y1 = (b[1] - oy) / cell - 0.5;
      if (y0 === y1) continue;
      let x0 = (a[0] - ox) / cell - 0.5;
      let x1 = (b[0] - ox) / cell - 0.5;
      if (y0 > y1) {
        let t = y0; y0 = y1; y1 = t;
        t = x0; x0 = x1; x1 = t;
      }
      // rows j with y0 <= j < y1
      const jStart = Math.max(0, Math.ceil(y0));
      const jEnd = Math.min(h - 1, Math.ceil(y1) - 1);
      const dxdy = (x1 - x0) / (y1 - y0);
      for (let j = jStart; j <= jEnd; j++) rows[j].push(x0 + (j - y0) * dxdy);
    }
  }
  for (let j = 0; j < h; j++) {
    const xs = rows[j];
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    const base = j * w;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k]));
      const b = Math.min(w - 1, Math.ceil(xs[k + 1]) - 1);
      for (let i = a; i <= b; i++) out[base + i] = 1;
    }
  }
  return out;
}

const INF = 1e20;

/** 1D squared distance transform (Felzenszwalb) with argmin. f, d, idx have stride 1, length n. */
function edt1d(f: Float64Array, n: number, d: Float64Array, arg: Int32Array, v: Int32Array, z: Float64Array): void {
  let k = -1;
  for (let q = 0; q < n; q++) {
    const fq = f[q];
    if (fq >= INF) continue;
    if (k < 0) {
      k = 0;
      v[0] = q;
      z[0] = -INF;
      z[1] = INF;
      continue;
    }
    let s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  if (k < 0) {
    for (let q = 0; q < n; q++) {
      d[q] = INF;
      arg[q] = -1;
    }
    return;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
    arg[q] = v[k];
  }
}

/**
 * Squared Euclidean distance (in cells) from every cell to the nearest cell where feature[i] != 0,
 * plus the index of that nearest feature cell (-1 if there is none).
 */
export function edt(feature: Uint8Array, w: number, h: number): { dist2: Float32Array; nearest: Int32Array } {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const arg = new Int32Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const g = new Float64Array(w * h); // column pass result
  const rowOf = new Int32Array(w * h); // nearest feature row per (x,y) after column pass
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = feature[y * w + x] ? 0 : INF;
    edt1d(f, h, d, arg, v, z);
    for (let y = 0; y < h; y++) {
      g[y * w + x] = d[y];
      rowOf[y * w + x] = arg[y];
    }
  }
  const dist2 = new Float32Array(w * h);
  const nearest = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    const base = y * w;
    for (let x = 0; x < w; x++) f[x] = g[base + x];
    edt1d(f, w, d, arg, v, z);
    for (let x = 0; x < w; x++) {
      const nx = arg[x];
      if (nx < 0 || d[x] >= INF) {
        dist2[base + x] = INF;
        nearest[base + x] = -1;
      } else {
        const ny = rowOf[base + nx];
        dist2[base + x] = d[x];
        nearest[base + x] = ny * w + nx;
      }
    }
  }
  return { dist2, nearest };
}

/**
 * Signed distance in cells (+ inside) and, for every cell, the index of the nearest INSIDE cell
 * (itself when inside; -1 when the shape is empty).
 */
export const signedDistance = (...a: Parameters<typeof signedDistanceSteps>): Signed => finish(signedDistanceSteps(...a));
type Signed = { sd: Float32Array; nearestInside: Int32Array };
/** signedDistance() in small parts. */
export function* signedDistanceSteps(inside: Uint8Array, w: number, h: number): Generator<void, Signed> {
  const outside = new Uint8Array(w * h);
  let any = false;
  let anyOut = false;
  for (let i = 0; i < inside.length; i++) {
    outside[i] = inside[i] ? 0 : 1;
    if (inside[i]) any = true;
    else anyOut = true;
  }
  const sd = new Float32Array(w * h);
  const nearestInside = new Int32Array(w * h).fill(-1);
  if (!any) {
    sd.fill(-1e6);
    return { sd, nearestInside };
  }
  const toIn = edt(inside, w, h);
  yield;
  const toOut = anyOut ? edt(outside, w, h) : null;
  yield;
  for (let i = 0; i < w * h; i++) {
    if (inside[i]) {
      sd[i] = toOut ? Math.sqrt(toOut.dist2[i]) - 0.5 : 1e6;
      nearestInside[i] = i;
    } else {
      sd[i] = -(Math.sqrt(toIn.dist2[i]) - 0.5);
      nearestInside[i] = toIn.nearest[i];
    }
  }
  return { sd, nearestInside };
}
