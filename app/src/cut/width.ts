/**
 * Local piece width from the inside distance field.
 *
 * Hand tools can't put a 3 mm wobble into a 2 mm wide strip and still leave a strip: every
 * amplitude (tear wander, burn depth, fold offsets...) has to be clamped to a fraction of the
 * LOCAL width of the paper there. The width at an outline point is measured by marching from the
 * point into the paper along the inward normal over the inside distance field D: D grows until
 * the ray crosses the medial axis, so max(D) along the ray is the local half width (the radius
 * of the largest disc that touches the outline there). Pure typed-array code (worker safe).
 */
import type { Vec2 } from '../model/types';
import { bounds, type Ring } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';

export interface InsideField {
  /** Inside distance in px (> 0 inside the paper, <= 0 outside). */
  D: Float32Array;
  gw: number;
  gh: number;
  /** Mask px of the top-left corner of cell (0,0). */
  gx0: number;
  gy0: number;
  /** Mask px per cell. */
  cell: number;
}

/**
 * Inside distance field of a ring set (outer rings + holes, any orientation). The cell is
 * ~0.2 mm on small pieces and grows on big ones (at most ~250k cells); thin parts are what
 * matter and they are small anyway.
 */
export function insideField(rings: readonly Ring[], pxPerMm: number, maxCells = 250_000): InsideField | null {
  const b = bounds(rings);
  if (!isFinite(b.minX)) return null;
  const pad = 2;
  const W = b.maxX - b.minX, H = b.maxY - b.minY;
  const cell = Math.max(0.75, 0.2 * pxPerMm, Math.sqrt(((W + 4) * (H + 4)) / maxCells));
  const gx0 = b.minX - pad * cell, gy0 = b.minY - pad * cell;
  const gw = Math.ceil(W / cell) + 2 * pad + 1, gh = Math.ceil(H / cell) + 2 * pad + 1;
  const cov = rasterizeCoverage(rings as Ring[], gw, gh, gx0, gy0, 1 / cell);
  // 'inside' half: exact positive distances inside, negative outside (only the sign matters there)
  const D = sdfFromCoverage(cov, gw, gh, 1, 'inside');
  for (let i = 0; i < D.length; i++) D[i] = D[i] < -1e5 ? -cell : D[i] * cell;
  return { D, gw, gh, gx0, gy0, cell };
}

/** Bilinear sample of the field at mask px (x, y). Outside the grid: -cell. */
export function sampleInside(f: InsideField, x: number, y: number): number {
  const gx = (x - f.gx0) / f.cell - 0.5, gy = (y - f.gy0) / f.cell - 0.5;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  if (ix < 0 || iy < 0 || ix + 1 >= f.gw || iy + 1 >= f.gh) return -f.cell;
  const fx = gx - ix, fy = gy - iy;
  const k = iy * f.gw + ix;
  const D = f.D;
  const a = D[k], b = D[k + 1], c = D[k + f.gw], d = D[k + f.gw + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Local half width (px) at outline point (x, y) with outward normal (nx, ny): max of D along the
 * inward ray, capped at maxPx (we only need to know widths up to the point where a clamp stops
 * mattering). `fromOutside`: the point may lie outside the paper (a tear that wandered off its line): march on until the ray
 * enters it. Without it such a point counts as (almost) no width.
 */
export function halfWidthAt(f: InsideField, x: number, y: number, nx: number, ny: number, maxPx: number, fromOutside = false): number {
  const step = Math.max(0.5 * f.cell, 0.5);
  let best = Math.max(0, sampleInside(f, x, y));
  // the cheap way out: a point deep inside already has a big half width
  for (let t = step; t <= maxPx * 1.05 + step; t += step) {
    const v = sampleInside(f, x - nx * t, y - ny * t);
    if (v > best) best = v;
    else if (!(fromOutside && best <= 0) && (v < best - 1.5 * step || v <= -f.cell * 0.5)) break; // crossed the medial axis / left the paper
    if (best >= maxPx) return maxPx;
  }
  return Math.min(maxPx, Math.max(best, 0.5 * f.cell));
}

/**
 * Half widths (px) for every vertex of a closed polyline with outward normals `nrm`. Measured
 * every `stride` vertices (linear in between), then made conservative and smooth along the
 * outline: running minimum over +-minWinPx of arc length, then a box blur of the same size.
 */
export function ringHalfWidths(
  f: InsideField,
  pts: readonly Vec2[],
  nrm: readonly Vec2[],
  spacing: number,
  maxPx: number,
  opts: { stride?: number; minWinPx?: number; fromOutside?: boolean } = {},
): Float64Array {
  const n = pts.length;
  const out = new Float64Array(n);
  if (!n) return out;
  const stride = Math.max(1, Math.min(opts.stride ?? 1, Math.floor(n / 4) || 1));
  const idx: number[] = [];
  for (let i = 0; i < n; i += stride) idx.push(i);
  const vals = idx.map((i) => halfWidthAt(f, pts[i][0], pts[i][1], nrm[i][0], nrm[i][1], maxPx, opts.fromOutside));
  for (let k = 0; k < idx.length; k++) {
    const i0 = idx[k], i1 = k + 1 < idx.length ? idx[k + 1] : n;
    const v0 = vals[k], v1 = vals[(k + 1) % idx.length];
    for (let i = i0; i < i1; i++) out[i] = v0 + ((v1 - v0) * (i - i0)) / (i1 - i0);
  }
  const win = Math.max(0, Math.round((opts.minWinPx ?? 0) / Math.max(1e-6, spacing)));
  if (win < 1 || n < 2 * win + 2) return out;
  // running minimum (wrapping), then box blur
  const mn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let d = -win; d <= win; d++) {
      const v = out[(i + d + n) % n];
      if (v < m) m = v;
    }
    mn[i] = m;
  }
  let acc = 0;
  for (let d = -win; d <= win; d++) acc += mn[(d + n) % n];
  const inv = 1 / (2 * win + 1);
  for (let i = 0; i < n; i++) {
    out[i] = acc * inv;
    acc += mn[(i + win + 1) % n] - mn[(i - win + n) % n];
  }
  return out;
}
