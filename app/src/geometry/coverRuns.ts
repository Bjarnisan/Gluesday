/**
 * Coverage of outlines row by row as the few places where it changes, and the line traced round it: to the last bit what rasterizeCoverage (raster.ts) and
 * marchingSquares (contour.ts) give, for a picture that is nearly everywhere all or nothing. Those look at every dot, three million for a card at 10 a mm;
 * here only the rims cost anything. Used where outlines are cut by each other over and over (cutAway.ts).
 */
import type { Vec2 } from '../model/types';
import { dedupeRing } from './contour';
import type { Ring } from './polygon';
import { addSides, coverOf } from './raster';

/** Row y: from `x[i]` on, up to the next one, each dot is `v[i]`, for i from at[y] to at[y + 1]; before the first 0. */
export interface Runs {
  w: number;
  h: number;
  at: Int32Array;
  x: number[];
  v: number[];
}

/** All 0 between two uses. (Only the runner's own work lies in between: nothing here yields.) */
let scratch: WeakRef<Float32Array> | null = null;

export function coverRuns(rings: readonly Ring[], w: number, h: number): Runs {
  const stride = w + 2, size = (stride * h + 3) & ~1, had = scratch?.deref(), acc = had && had.length >= size ? had : new Float32Array(size), pairs = new Float64Array(acc.buffer, 0, size >> 1);
  // (if something fails in between it is not used again)
  scratch = null;
  addSides(acc, rings, w, h);
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const first = Math.max(0, Math.floor(y0)), end = Math.min(h, Math.ceil(y1) + 1), at = new Int32Array(h + 1), x: number[] = [], v: number[] = [];
  for (let y = 0; y < h; y++) {
    at[y] = x.length;
    if (!(y >= first && y < end)) continue;
    const ls = y * stride, le = ls + stride;
    let s = 0;
    // (two at a time: nearly all of them are 0)
    for (let q = ls >> 1; q < (le + 1) >> 1; q++) {
      if (pairs[q] === 0) continue;
      for (let k = Math.max(ls, 2 * q); k < Math.min(le, 2 * q + 2); k++) {
        const a = acc[k];
        if (a === 0) continue;
        acc[k] = 0;
        if (k - ls >= w) continue;
        s += a;
        x.push(k - ls);
        v.push(Math.fround(coverOf(s)));
      }
    }
  }
  at[h] = x.length;
  scratch = new WeakRef(acc);
  return { w, h, at, x, v };
}

/** Both, joined dot by dot. */
export function joinRuns(a: Runs, b: Runs, left: (a: number, b: number) => number): Runs {
  const { w, h } = a, at = new Int32Array(h + 1), x: number[] = [], v: number[] = [], none = Math.fround(left(0, 0));
  for (let y = 0; y < h; y++) {
    at[y] = x.length;
    let i = a.at[y], j = b.at[y], p = 0, q = 0, last = 0;
    const m = a.at[y + 1], n = b.at[y + 1];
    if (none !== 0) x.push(0), v.push((last = none));
    while (i < m || j < n) {
      const X = Math.min(i < m ? a.x[i] : Infinity, j < n ? b.x[j] : Infinity);
      if (i < m && a.x[i] === X) p = a.v[i++];
      if (j < n && b.x[j] === X) q = b.v[j++];
      const r = Math.fround(left(p, q));
      if (r === last) continue;
      last = r;
      // (from the very first dot on: in place of what is there where nothing is)
      if (x.length > at[y] && x[x.length - 1] === X) v[v.length - 1] = r;
      else x.push(X), v.push(r);
    }
  }
  at[h] = x.length;
  return { w, h, at, x, v };
}

/** marchingSquares(the same as a picture, w, h, iso, { minVertices }), for an `iso` above 0. */
export function traceRuns(f: Runs, iso: number, minVertices = 3): Ring[] {
  const { w, h, at, x, v } = f, W2 = w + 2, NH = W2 * (h + 2), outside = iso - 1;
  const val = (I: number, J: number): number => {
    if (!(I >= 1 && J >= 1 && I <= w && J <= h)) return outside;
    // (the last one at or before it)
    let lo = at[J - 1], hi = at[J];
    const from = lo, X = I - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (x[m] <= X) lo = m + 1; else hi = m; }
    return lo > from ? v[lo - 1] : 0;
  };
  const next = new Map<number, number>();
  /** Where row J of the grid with its rim of one dot goes in and out, ascending; it begins outside. */
  const turns = (J: number): number[] => {
    const out: number[] = [];
    if (J < 1 || J > h) return out;
    let was = false;
    for (let i = at[J - 1]; i < at[J]; i++) { const is = v[i] > iso; if (is !== was) out.push(x[i] + 1), (was = is); }
    if (was) out.push(w + 1);
    return out;
  };
  let top: number[] = [];
  for (let J = 0; J < h + 1; J++) {
    const low = turns(J + 1), rowT = J * W2;
    if (top.length || low.length) {
      let i = 0, j = 0, A = 0, B = 0, p = 0;
      for (;;) {
        // (from p on, up to q, both rows stay as they are)
        const q = Math.min(i < top.length ? top[i] : Infinity, j < low.length ? low[j] : Infinity);
        if (A !== B) for (let I = p; I < q - 1; I++) { const l = NH + rowT + I; if (A) next.set(l + 1, l); else next.set(l, l + 1); }
        if (q === Infinity) break;
        const A1 = i < top.length && top[i] === q ? (i++, 1 - A) : A, B1 = j < low.length && low[j] === q ? (j++, 1 - B) : B;
        const I = q - 1, t = rowT + I, b = t + W2, l = NH + t, r = l + 1;
        // (the cell between the two: contour.ts)
        switch ((A << 3) | (A1 << 2) | (B1 << 1) | B) {
          case 1: next.set(l, b); break;
          case 2: next.set(b, r); break;
          case 3: next.set(l, r); break;
          case 4: next.set(r, t); break;
          case 6: next.set(b, t); break;
          case 7: next.set(l, t); break;
          case 8: next.set(t, l); break;
          case 9: next.set(t, b); break;
          case 11: next.set(t, r); break;
          case 12: next.set(r, l); break;
          case 13: next.set(r, b); break;
          case 14: next.set(b, l); break;
          case 5:
            if (middle(I, J)) next.set(r, b), next.set(l, t);
            else next.set(r, t), next.set(l, b);
            break;
          case 10:
            if (middle(I, J)) next.set(t, r), next.set(b, l);
            else next.set(t, l), next.set(b, r);
            break;
        }
        (A = A1), (B = B1), (p = q);
      }
    }
    top = low;
  }
  function middle(I: number, J: number): boolean {
    const vtl = val(I, J), vtr = val(I + 1, J), vbr = val(I + 1, J + 1), vbl = val(I, J + 1);
    return (vtl + vtr + vbr + vbl) / 4 > iso;
  }
  const point = (e: number): Vec2 => {
    const flat = e < NH, k = flat ? e : e - NH, J0 = Math.floor(k / W2), I0 = k - J0 * W2, I1 = flat ? I0 + 1 : I0, J1 = flat ? J0 : J0 + 1;
    const v0 = val(I0, J0), v1 = val(I1, J1);
    let tt = v1 !== v0 ? (iso - v0) / (v1 - v0) : 0.5;
    tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
    const x0 = 0.5 + (I0 - 1) * 1, y0 = 0.5 + (J0 - 1) * 1;
    return [x0 + (I1 - I0) * 1 * tt, y0 + (J1 - J0) * 1 * tt];
  };
  const rings: Ring[] = [];
  for (const e0 of Int32Array.from(next.keys()).sort()) {
    if (!next.has(e0)) continue;
    const ring: Ring = [];
    for (let e = e0; ; ) {
      const nx = next.get(e);
      if (nx === undefined) break;
      ring.push(point(e));
      next.delete(e);
      if ((e = nx) === e0) break;
    }
    if (ring.length >= minVertices) rings.push(dedupeRing(ring));
  }
  return rings.filter((r) => r.length >= minVertices);
}
