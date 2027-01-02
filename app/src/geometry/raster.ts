/**
 * Pure-JS rasterisation (works in workers / node tests, no canvas needed).
 *
 * - rasterizeCoverage: exact-area antialiased fill (signed-area accumulation, as in font-rs).
 * - rasterizeInside:   pixel-centre inside test (scanline, nonzero after orientation normalisation).
 * - boxDownsample:     average a byte mask into a coarser coverage grid.
 *
 * Grid convention: pixel (i, j) covers [i, i+1) x [j, j+1) in grid coordinates; a point
 * (x, y) in source coordinates maps to grid ((x - ox) * k, (y - oy) * k).
 */
import type { Vec2 } from '../model/types';
import { normalizeOrientation, type Ring } from './polygon';

function prepare(rings: readonly Ring[], normalize: boolean): readonly Ring[] {
  return normalize ? normalizeOrientation(rings as Ring[]) : rings;
}

/** The signed areas that rasterizeCoverage sums along each row, added into `acc` (rows of w + 2): what it is before the sum, for coverRuns.ts.
 * `touched`: gets a 1 for every 64 numbers of `acc` that something was added to. */
export function addSides(acc: Float32Array, rings: readonly Ring[], w: number, h: number, ox = 0, oy = 0, k = 1, normalize = true, touched?: Uint8Array): void {
  const stride = w + 2;
  const R = prepare(rings, normalize);
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    if (y0 === y1) return;
    let dir = 1;
    if (y0 > y1) {
      dir = -1;
      let t = x0; x0 = x1; x1 = t;
      t = y0; y0 = y1; y1 = t;
    }
    const dxdy = (x1 - x0) / (y1 - y0);
    let x = x0;
    let yStart = Math.floor(y0);
    if (y0 < 0) {
      x -= y0 * dxdy;
      yStart = 0;
    }
    const yEnd = Math.min(h, Math.ceil(y1));
    for (let y = Math.max(0, yStart); y < yEnd; y++) {
      const ls = y * stride;
      const dy = Math.min(y + 1, y1) - Math.max(y, y0);
      const xnext = x + dxdy * dy;
      const d = dy * dir;
      const xa = x < xnext ? x : xnext;
      const xb = x < xnext ? xnext : x;
      const xaf = Math.floor(xa);
      const xai = xaf | 0;
      const xbc = Math.ceil(xb);
      const xbi = xbc | 0;
      if (touched) for (let q = (ls + xai) >> 6, end = (ls + Math.max(xbi, xai + 1)) >> 6; q <= end; q++) touched[q] = 1;
      if (xbi <= xai + 1) {
        const xmf = 0.5 * (x + xnext) - xaf;
        acc[ls + xai] += d - d * xmf;
        acc[ls + xai + 1] += d * xmf;
      } else {
        const s = 1 / (xb - xa);
        const x0f = xa - xaf;
        const a0 = 0.5 * s * (1 - x0f) * (1 - x0f);
        const x1f = xb - xbc + 1;
        const am = 0.5 * s * x1f * x1f;
        acc[ls + xai] += d * a0;
        if (xbi === xai + 2) {
          acc[ls + xai + 1] += d * (1 - a0 - am);
        } else {
          const a1 = s * (1.5 - x0f);
          acc[ls + xai + 1] += d * (a1 - a0);
          for (let xi = xai + 2; xi < xbi - 1; xi++) acc[ls + xi] += d * s;
          const a2 = a1 + (xbi - xai - 3) * s;
          acc[ls + xbi - 1] += d * (1 - a2 - am);
        }
        acc[ls + xbi] += d * am;
      }
      x = xnext;
    }
  };
  // clip in x to [0, w]: parts left of 0 project onto x = 0 (they still contribute winding)
  const clipLine = (x0: number, y0: number, x1: number, y1: number) => {
    const lo = 0, hi = w;
    const pts: [number, number][] = [[x0, y0]];
    const cuts: number[] = [];
    if ((x0 - lo) * (x1 - lo) < 0) cuts.push((lo - x0) / (x1 - x0));
    if ((x0 - hi) * (x1 - hi) < 0) cuts.push((hi - x0) / (x1 - x0));
    cuts.sort((a, b) => a - b);
    for (const t of cuts) pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    pts.push([x1, y1]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = Math.min(hi, Math.max(lo, pts[i][0])), bx = Math.min(hi, Math.max(lo, pts[i + 1][0]));
      line(ax, pts[i][1], bx, pts[i + 1][1]);
    }
  };
  for (const r of R) {
    const n = r.length;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      const x0 = (a[0] - ox) * k, y0 = (a[1] - oy) * k, x1 = (b[0] - ox) * k, y1 = (b[1] - oy) * k;
      if (x0 >= 0 && x0 <= w && x1 >= 0 && x1 <= w) line(x0, y0, x1, y1);
      else clipLine(x0, y0, x1, y1);
    }
  }
}

/** What a sum along a row says of a dot: 0..1. */
export const coverOf = (s: number): number => {
  const v = s < 0 ? -s : s;
  return v > 0.99999 ? 1 : v < 1e-5 ? 0 : v;
};

/**
 * Antialiased coverage 0..1 of the ring set (nonzero / union after orientation normalisation,
 * which equals even-odd for properly nested rings).
 */
export function rasterizeCoverage(rings: readonly Ring[], w: number, h: number, ox = 0, oy = 0, k = 1, normalize = true): Float32Array {
  const stride = w + 2;
  const acc = new Float32Array(stride * h + 2);
  const touched = new Uint8Array((acc.length >> 6) + 1);
  addSides(acc, rings, w, h, ox, oy, k, normalize, touched);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, now = 0;
    const ls = y * stride;
    const lo = y * w;
    for (let x = 0; x < w; ) {
      const lot = (ls + x) >> 6, end = Math.min(w, ((lot + 1) << 6) - ls);
      // (no side goes through these: they are as the one before them, and most are such)
      if (!touched[lot]) {
        if (now !== 0) out.fill(now, lo + x, lo + end);
        x = end;
        continue;
      }
      for (; x < end; x++) {
        const more = acc[ls + x];
        if (more !== 0) {
          s += more;
          const v = s < 0 ? -s : s;
          now = v > 0.99999 ? 1 : v < 1e-5 ? 0 : v;
        }
        out[lo + x] = now;
      }
    }
  }
  return out;
}

/** 1 where the pixel centre is inside (nonzero winding of the normalised ring set). */
export function rasterizeInside(rings: readonly Ring[], w: number, h: number, ox = 0, oy = 0, k = 1, normalize = true): Uint8Array {
  const R = prepare(rings, normalize);
  // count crossings per row
  const counts = new Int32Array(h + 1);
  const each = (fn: (x0: number, y0: number, x1: number, y1: number) => void) => {
    for (const r of R) {
      const n = r.length;
      for (let i = 0; i < n; i++) {
        const a = r[i], b = r[(i + 1) % n];
        fn((a[0] - ox) * k, (a[1] - oy) * k, (b[0] - ox) * k, (b[1] - oy) * k);
      }
    }
  };
  const rowRange = (y0: number, y1: number): [number, number] => {
    // rows whose centre c = j + 0.5 satisfies min <= c < max
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
    const a = Math.max(0, Math.ceil(lo - 0.5));
    const b = Math.min(h - 1, Math.ceil(hi - 0.5) - 1);
    return [a, b];
  };
  each((x0, y0, x1, y1) => {
    if (y0 === y1) return;
    const [a, b] = rowRange(y0, y1);
    for (let j = a; j <= b; j++) counts[j]++;
  });
  const offs = new Int32Array(h + 1);
  for (let j = 0; j < h; j++) offs[j + 1] = offs[j] + counts[j];
  const xs = new Float64Array(offs[h]);
  const ds = new Int8Array(offs[h]);
  const fill = offs.slice(0, h);
  each((x0, y0, x1, y1) => {
    if (y0 === y1) return;
    const dir = y1 > y0 ? 1 : -1;
    const [a, b] = rowRange(y0, y1);
    const dxdy = (x1 - x0) / (y1 - y0);
    for (let j = a; j <= b; j++) {
      const c = j + 0.5;
      const p = fill[j]++;
      xs[p] = x0 + (c - y0) * dxdy;
      ds[p] = dir;
    }
  });
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const s = offs[j], e = offs[j + 1];
    if (e - s < 2) continue;
    // insertion sort of this row's crossings (x with its direction), in place
    for (let p = s + 1; p < e; p++) {
      const x = xs[p], d = ds[p];
      let q = p - 1;
      while (q >= s && xs[q] > x) {
        xs[q + 1] = xs[q];
        ds[q + 1] = ds[q];
        q--;
      }
      xs[q + 1] = x;
      ds[q + 1] = d;
    }
    let wn = 0;
    let xa = 0;
    const row = j * w;
    for (let p = s; p < e; p++) {
      const prev = wn;
      wn += ds[p];
      if (prev === 0 && wn !== 0) xa = xs[p];
      else if (prev !== 0 && wn === 0) {
        const i0 = Math.max(0, Math.ceil(xa - 0.5));
        const i1 = Math.min(w - 1, Math.ceil(xs[p] - 0.5) - 1);
        for (let i = i0; i <= i1; i++) out[row + i] = 1;
      }
    }
  }
  return out;
}

/**
 * Box-averages a byte mask (mw x mh, 0..255) into a grid of gw x gh cells of f x f mask pixels,
 * whose cell (0,0) starts at mask pixel (gx0, gy0). Out-of-range mask pixels count as 0.
 */
export function boxDownsample(mask: Uint8Array, mw: number, mh: number, f: number, gx0: number, gy0: number, gw: number, gh: number): Float32Array {
  const out = new Float32Array(gw * gh);
  const inv = 1 / (255 * f * f);
  if (f === 1) {
    for (let j = 0; j < gh; j++) {
      const my = gy0 + j;
      if (my < 0 || my >= mh) continue;
      for (let i = 0; i < gw; i++) {
        const mx = gx0 + i;
        if (mx < 0 || mx >= mw) continue;
        out[j * gw + i] = mask[my * mw + mx] * inv;
      }
    }
    return out;
  }
  const rowAcc = new Float64Array(gw);
  // cells [iA, iB) lie fully inside the mask horizontally (no bounds tests)
  const iA = Math.min(gw, Math.max(0, Math.ceil(-gx0 / f)));
  const iB = Math.max(iA, Math.min(gw, Math.floor((mw - gx0) / f)));
  for (let j = 0; j < gh; j++) {
    rowAcc.fill(0);
    for (let dy = 0; dy < f; dy++) {
      const my = gy0 + j * f + dy;
      if (my < 0 || my >= mh) continue;
      const mrow = my * mw;
      for (let i = 0; i < iA; i++) {
        const mx0 = gx0 + i * f;
        let s = 0;
        for (let dx = 0; dx < f; dx++) {
          const mx = mx0 + dx;
          if (mx >= 0 && mx < mw) s += mask[mrow + mx];
        }
        rowAcc[i] += s;
      }
      let p = mrow + gx0 + iA * f;
      for (let i = iA; i < iB; i++) {
        let s = 0;
        const pe = p + f;
        for (; p < pe; p++) s += mask[p];
        rowAcc[i] += s;
      }
      for (let i = iB; i < gw; i++) {
        const mx0 = gx0 + i * f;
        let s = 0;
        for (let dx = 0; dx < f; dx++) {
          const mx = mx0 + dx;
          if (mx >= 0 && mx < mw) s += mask[mrow + mx];
        }
        rowAcc[i] += s;
      }
    }
    for (let i = 0; i < gw; i++) out[j * gw + i] = rowAcc[i] * inv;
  }
  return out;
}

/** Separable box blur (radius r cells, edge clamped to 0 outside). Returns a new array. */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let x = -r; x <= r; x++) if (x >= 0 && x < w) s += src[row + x];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s * inv;
      const xa = x - r, xb = x + r + 1;
      if (xa >= 0) s -= src[row + xa];
      if (xb < w) s += src[row + xb];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) if (y >= 0 && y < h) s += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s * inv;
      const ya = y - r, yb = y + r + 1;
      if (ya >= 0) s -= tmp[ya * w + x];
      if (yb < h) s += tmp[yb * w + x];
    }
  }
  return out;
}

/** Bilinear sample of a grid at continuous grid coords (cell centres at i + 0.5). */
export function sampleBilinear(g: Float32Array, w: number, h: number, x: number, y: number): number {
  x -= 0.5;
  y -= 0.5;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const x0 = Math.max(0, Math.min(w - 1, ix)), x1 = Math.max(0, Math.min(w - 1, ix + 1));
  const y0 = Math.max(0, Math.min(h - 1, iy)), y1 = Math.max(0, Math.min(h - 1, iy + 1));
  const a = g[y0 * w + x0], b = g[y0 * w + x1], c = g[y1 * w + x0], d = g[y1 * w + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export type { Vec2 };
