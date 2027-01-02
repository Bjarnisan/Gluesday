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
  // (rows are as long as makes whole words of four: below they are passed over by words)
  const W2 = Math.ceil((w + 2) / 4) * 4, H2 = h + 2;
  const outside = iso - 1;
  const val = (I: number, J: number): number => (I >= 1 && J >= 1 && I <= w && J <= h ? field[(J - 1) * w + (I - 1)] : outside);
  const NH = W2 * H2;
  // edge ids: horizontal (I,J)->(I+1,J): J*W2+I ; vertical (I,J)->(I,J+1): NH + J*W2 + I
  // `next` is only meaningful for edges in `used` (no 2*NH fill / scan: big grids are mostly
  // empty or full)
  const next = new Int32Array(2 * NH);
  const has = new Uint8Array(2 * NH);
  const used: number[] = [];
  const link = (from: number, to: number) => {
    next[from] = to;
    has[from] = 1;
    used.push(from);
  };
  // inside flags of the padded grid (border = outside)
  const ins = new Uint8Array(NH), words = new Uint32Array(ins.buffer);
  for (let J = 1; J <= h; J++) {
    const row = (J - 1) * w, prow = J * W2 + 1;
    for (let I = 0; I < w; I++) ins[prow + I] = field[row + I] > iso ? 1 : 0;
  }

  for (let J = 0; J < H2 - 1; J++) {
    const rowT = J * W2, rowB = rowT + W2;
    // (`c`: the corners of a square, 8 top left, 4 top right, 2 bottom right, 1 bottom left. Those on its left are the last one's on its right)
    for (let I = 0, c = (ins[rowT] << 2) | (ins[rowB] << 1); I < W2 - 1; I++) {
      c = ((c & 4) << 1) | ((c & 2) >> 1) | (ins[rowT + I + 1] << 2) | (ins[rowB + I + 1] << 1);
      if (c === 0 || c === 15) {
        // (most of a picture is all inside or all outside: on to the next corner that is not)
        const v = c & 1, four = v * 0x01010101;
        let n = I + 2;
        while (n & 3 && ins[rowT + n] === v && ins[rowB + n] === v) n++;
        if (!(n & 3)) {
          while (n < W2 && words[(rowT + n) >> 2] === four && words[(rowB + n) >> 2] === four) n += 4;
          while (n < W2 && ins[rowT + n] === v && ins[rowB + n] === v) n++;
        }
        I = n - 2;
        continue;
      }
      const t = rowT + I, b = rowB + I, l = NH + rowT + I, r = l + 1;
      switch (c) {
        case 1: link(l, b); break;
        case 2: link(b, r); break;
        case 3: link(l, r); break;
        case 4: link(r, t); break;
        case 6: link(b, t); break;
        case 7: link(l, t); break;
        case 8: link(t, l); break;
        case 9: link(t, b); break;
        case 11: link(t, r); break;
        case 12: link(r, l); break;
        case 13: link(r, b); break;
        case 14: link(b, l); break;
        case 5: {
          // tr + bl inside
          const vtl = val(I, J), vtr = val(I + 1, J), vbr = val(I + 1, J + 1), vbl = val(I, J + 1);
          const centre = (vtl + vtr + vbr + vbl) / 4 > iso;
          if (centre) { link(r, b); link(l, t); }
          else { link(r, t); link(l, b); }
          break;
        }
        case 10: {
          // tl + br inside
          const vtl = val(I, J), vtr = val(I + 1, J), vbr = val(I + 1, J + 1), vbl = val(I, J + 1);
          const centre = (vtl + vtr + vbr + vbl) / 4 > iso;
          if (centre) { link(t, r); link(b, l); }
          else { link(t, l); link(b, r); }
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
  // start edges in increasing id order (same rings, same start points as a full scan)
  const starts = Int32Array.from(used).sort();
  for (let si = 0; si < starts.length; si++) {
    const e0 = starts[si];
    if (!has[e0]) continue;
    const ring: Ring = [];
    let e = e0;
    let guard = 0;
    while (guard++ < used.length + 1) {
      if (!has[e]) break;
      const nx = next[e];
      ring.push(point(e));
      has[e] = 0;
      e = nx;
      if (e === e0) break;
    }
    if (ring.length >= minV) rings.push(dedupeRing(ring));
  }
  return rings.filter((r) => r.length >= minV);
}

export function dedupeRing(r: Ring): Ring {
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
