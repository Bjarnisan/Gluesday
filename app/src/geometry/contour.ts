/**
 * Marching squares iso-contours with linear (subpixel) interpolation. Produces closed rings,
 * outer boundaries with positive signed area and holes with negative signed area (see
 * polygon.ts orientation convention). Saddles are resolved with the cell-centre average.
 * Samples outside the grid count as "outside", so every contour closes.
 */
import type { Vec2 } from '../model/types';
import type { Ring } from './polygon';

export interface ContourOptions {
  /** Position of sample (0,0) in output coordinates. Default 0.5 (pixel centres). */
  ox?: number;
  oy?: number;
  /** Distance between samples in output coordinates. Default 1. */
  cell?: number;
  /** Drop rings with fewer vertices than this. */
  minVertices?: number;
}

/** Inside = value > iso. */
export function marchingSquares(field: ArrayLike<number>, w: number, h: number, iso: number, opts: ContourOptions = {}): Ring[] {
  const ox = opts.ox ?? 0.5;
  const oy = opts.oy ?? 0.5;
  const cell = opts.cell ?? 1;
  const minV = opts.minVertices ?? 3;
  const W2 = w + 2, H2 = h + 2;
  const outside = iso - 1;
  const val = (I: number, J: number): number => (I >= 1 && J >= 1 && I <= w && J <= h ? field[(J - 1) * w + (I - 1)] : outside);
  const NH = W2 * H2;
  const next = new Int32Array(2 * NH).fill(-1);
  // edge ids: horizontal (I,J)->(I+1,J): J*W2+I ; vertical (I,J)->(I,J+1): NH + J*W2 + I
  const T = (I: number, J: number) => J * W2 + I;
  const B = (I: number, J: number) => (J + 1) * W2 + I;
  const L = (I: number, J: number) => NH + J * W2 + I;
  const R = (I: number, J: number) => NH + J * W2 + I + 1;

  // Row caches of inside flags for speed.
  for (let J = 0; J < H2 - 1; J++) {
    for (let I = 0; I < W2 - 1; I++) {
      const vtl = val(I, J), vtr = val(I + 1, J), vbr = val(I + 1, J + 1), vbl = val(I, J + 1);
      const c = (vtl > iso ? 8 : 0) | (vtr > iso ? 4 : 0) | (vbr > iso ? 2 : 0) | (vbl > iso ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const t = T(I, J), r = R(I, J), b = B(I, J), l = L(I, J);
      switch (c) {
        case 1: next[l] = b; break;
        case 2: next[b] = r; break;
        case 3: next[l] = r; break;
        case 4: next[r] = t; break;
        case 6: next[b] = t; break;
        case 7: next[l] = t; break;
        case 8: next[t] = l; break;
        case 9: next[t] = b; break;
        case 11: next[t] = r; break;
        case 12: next[r] = l; break;
        case 13: next[r] = b; break;
        case 14: next[b] = l; break;
        case 5: {
          // tr + bl inside
          const centre = (vtl + vtr + vbr + vbl) / 4 > iso;
          if (centre) { next[r] = b; next[l] = t; }
          else { next[r] = t; next[l] = b; }
          break;
        }
        case 10: {
          // tl + br inside
          const centre = (vtl + vtr + vbr + vbl) / 4 > iso;
          if (centre) { next[t] = r; next[b] = l; }
          else { next[t] = l; next[b] = r; }
          break;
        }
      }
    }
  }

  const point = (e: number): Vec2 => {
    let I0: number, J0: number, I1: number, J1: number;
    if (e < NH) {
      J0 = Math.floor(e / W2);
      I0 = e - J0 * W2;
      I1 = I0 + 1;
      J1 = J0;
    } else {
      const k = e - NH;
      J0 = Math.floor(k / W2);
      I0 = k - J0 * W2;
      I1 = I0;
      J1 = J0 + 1;
    }
    const v0 = val(I0, J0), v1 = val(I1, J1);
    let tt = v1 !== v0 ? (iso - v0) / (v1 - v0) : 0.5;
    tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
    const x0 = ox + (I0 - 1) * cell, y0 = oy + (J0 - 1) * cell;
    return [x0 + (I1 - I0) * cell * tt, y0 + (J1 - J0) * cell * tt];
  };

  const rings: Ring[] = [];
  for (let e0 = 0; e0 < next.length; e0++) {
    if (next[e0] < 0) continue;
    const ring: Ring = [];
    let e = e0;
    let guard = 0;
    while (e >= 0 && guard++ < next.length) {
      const nx = next[e];
      if (nx < 0) break;
      ring.push(point(e));
      next[e] = -1;
      e = nx;
      if (e === e0) break;
    }
    if (ring.length >= minV) rings.push(dedupeRing(ring));
  }
  return rings.filter((r) => r.length >= minV);
}

function dedupeRing(r: Ring): Ring {
  const out: Ring = [];
  for (const p of r) {
    const l = out[out.length - 1];
    if (!l || Math.abs(l[0] - p[0]) > 1e-9 || Math.abs(l[1] - p[1]) > 1e-9) out.push(p);
  }
  while (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) <= 1e-9 && Math.abs(a[1] - b[1]) <= 1e-9) out.pop();
    else break;
  }
  return out;
}
