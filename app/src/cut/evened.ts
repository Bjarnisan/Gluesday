/** The line that the first hand of the scissors leaves (cut/snips.ts) without its pixel steps and tiny facets, its corners where they were: what cut/steered.ts and cut/roundByHand.ts bend. */
import type { Ring } from '../geometry/polygon';

/** Spacing of the points it is given (mm), and the length over which they are evened out (mm). */
export const STEP_MM = 0.4;
const EVEN_MM = 1.7;

/**
 * Smoothing over `sigma` steps done twice and the loss given back (2G - GG), so that a small circle does not shrink; the two passes
 * joined in one kernel. Its middle is at [2r], and `line` needs 2r points on either side of what is asked for.
 */
let usual: { sigma: number; w: Float64Array } | null = null; // (nearly every side takes the same one)
function kernel(sigma: number): Float64Array {
  if (usual?.sigma === sigma) return usual.w;
  const r = Math.max(1, Math.ceil(3 * sigma)), g = new Float64Array(2 * r + 1), out = new Float64Array(4 * r + 1);
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += g[k + r] = Math.exp(-(k * k) / (2 * sigma * sigma));
  for (let k = 0; k <= 2 * r; k++) g[k] /= sum;
  for (let i = 0; i <= 2 * r; i++) {
    out[i + r] += 2 * g[i];
    for (let k = 0; k <= 2 * r; k++) out[i + k] -= g[i] * g[k];
  }
  if (sigma === EVEN_MM / STEP_MM) usual = { sigma, w: out };
  return out;
}

/** The line between corners without its pixel steps. */
export function evened(pts: Ring, sharp: Uint8Array, mm: number, evenMm = EVEN_MM): Ring {
  const n = pts.length, most = evenMm / STEP_MM, out = pts.slice();
  /** Points i+1 .. i+m-1 anew, from the line of which `get` gives point k of the side in x and y. */
  const side = (i: number, from: number, to: number, w: Float64Array, get: (k: number, xy: Float64Array, at: number) => void): void => {
    const r = (w.length - 1) / 2, xy = new Float64Array(2 * (to - from + 2 * r));
    for (let k = from - r, q = 0; k < to + r; k++, q += 2) get(k, xy, q);
    for (let k = from; k < to; k++) {
      let x = 0, y = 0;
      for (let q = 0, z = 2 * (k - from); q < w.length; q++, z += 2) {
        x += xy[z] * w[q];
        y += xy[z + 1] * w[q];
      }
      out[(i + k) % n] = [x, y];
    }
  };
  const first = sharp.indexOf(1);
  if (first < 0) {
    side(0, 0, n, kernel(Math.min(most, n / 16)), (k, xy, q) => {
      const p = pts[(k + n) % n];
      xy[q] = p[0];
      xy[q + 1] = p[1];
    });
    return out;
  }
  for (let i = first; i < first + n; ) {
    let j = i + 1;
    while (j < first + n && !sharp[j % n]) j++;
    const m = j - i, a = pts[i % n], b = pts[j % n];
    // (the side goes on past its corners, turned round them, so that the corners stay where they are)
    if (m >= 6) side(i, 1, m, kernel(Math.min(most, m / 8)), (k, xy, q) => {
      const c = k < 0 ? a : k > m ? b : null, p = pts[(i + (k < 0 ? -k : k > m ? 2 * m - k : k)) % n];
      xy[q] = c ? 2 * c[0] - p[0] : p[0];
      xy[q + 1] = c ? 2 * c[1] - p[1] : p[1];
    });
    i = j;
  }
  return out;
}
