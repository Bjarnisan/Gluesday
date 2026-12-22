/**
 * How strongly the inside of a sheet must absorb so that the sheet shows its colour. Light walks in a slab of `depth` mean free ways and is
 * turned any way at every fibre; the way it has gone, times the absorption, is what each colour loses. The same walks serve every
 * absorption, so the table is smooth. (The shader does the same walk, body.ts.)
 */
import { mulberry32 } from '../../util/random';

export const DEPTHS = 16, COLOURS = 48;
const DEPTH_MIN = 0.6, DEPTH_MAX = 24;
export const depthAt = (i: number): number => DEPTH_MIN * (DEPTH_MAX / DEPTH_MIN) ** (i / (DEPTHS - 1));
/** A sheet is judged lying on white paper, as the app's colours are. */
const BELOW = 0.8;

/** Ways gone by light that comes back out of the front, and out of the back. */
export function walks(depth: number, n: number, seed: number): { front: number[]; back: number[]; n: number } {
  const r = mulberry32(seed), front: number[] = [], back: number[] = [];
  for (let k = 0; k < n; k++) {
    let z = 0, c = Math.sqrt((k + r()) / n), way = 0;
    for (let i = 0; i < 2000; i++) {
      const s = -Math.log(1 - r()), to = z + c * s;
      if (to < 0) { front.push(way - z / c); break; }
      if (to > depth) { back.push(way + (depth - z) / c); break; }
      z = to; way += s; c = 2 * r() - 1;
    }
  }
  return { front, back, n };
}
const left = (ways: number[], a: number, n: number): number => { let s = 0; for (const w of ways) s += Math.exp(-a * w); return s / n; };
/** Reflectance over white and transmittance of the sheet alone. */
export function sheetOf(w: ReturnType<typeof walks>, a: number): { over: number; front: number; back: number } {
  const front = left(w.front, a, w.n), back = left(w.back, a, w.n);
  return { over: front + (back * back * BELOW) / (1 - front * BELOW), front, back };
}

/** Row per depth, column per colour (its square root, 0..1): the square root of the absorption per free way. */
export function absorptionTable(n = 2500): Float32Array<ArrayBuffer> {
  const out = new Float32Array(DEPTHS * COLOURS);
  for (let i = 0; i < DEPTHS; i++) {
    const w = walks(depthAt(i), n, 11 + i), A: number[] = [], R: number[] = [];
    for (let k = 0; k <= 56; k++) { const a = (k / 56) ** 3 * 60; A.push(a); R.push(sheetOf(w, a).over); }
    for (let j = 0; j < COLOURS; j++) {
      const want = (j / (COLOURS - 1)) ** 2;
      let k = 0;
      while (k < 56 && R[k + 1] > want) k++;
      const a = want >= R[0] ? 0 : k >= 56 ? A[56] : A[k] + ((A[k + 1] - A[k]) * (R[k] - want)) / Math.max(1e-9, R[k] - R[k + 1]);
      out[i * COLOURS + j] = Math.sqrt(a);
    }
  }
  return out;
}
export const DEPTH_ROW = `${((DEPTHS - 1) / Math.log(DEPTH_MAX / DEPTH_MIN)).toFixed(6)} * log(max(depth, ${DEPTH_MIN}) / ${DEPTH_MIN})`;