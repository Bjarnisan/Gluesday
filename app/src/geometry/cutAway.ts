/**
 * Outlines cut by other outlines, in any unit called mm here: what is left of a sheet with a hole in it, what is left of a piece at the
 * edge of the card. A cut that stays clear of the sheet's own outline is exact; where two outlines cross, the new one is made from a
 * picture of both, and its corners are rounded by less than a tenth of a millimetre.
 */
import { marchingSquares } from './contour';
import { sdfFromCoverageSteps } from './edt';
import { bounds, pointInRings, segmentIntersection, type Ring } from './polygon';
import { rasterizeCoverage } from './raster';
import { finish } from '../util/steps';

/** Samples per mm: of the distance to an outline, and of an outline that a cut breaks open. */
const NEAR_PX = 4, CUT_PX = 10;
/** No more samples than this, whatever the size. */
const MOST = 5e6;

/**
 * pointInRings() for many points: each asks only the sides at its height, found in a table. (A torn card has some thousands of sides; a piece on it asked
 * all of them for each of its points, two thirds of a second.)
 */
export function insideOf(rings: readonly Ring[]): (x: number, y: number) => boolean {
  const sides = rings.reduce((n, r) => n + r.length, 0);
  if (sides < 64) return (x, y) => pointInRings(x, y, rings);
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const rows = Math.min(4096, sides), by = rows / Math.max(1e-9, y1 - y0), row = (y: number): number => Math.min(rows - 1, Math.max(0, Math.floor((y - y0) * by)));
  const at: number[][] = Array.from({ length: rows }, () => []);
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi === yj) continue;
    for (let k = row(Math.min(yi, yj)), end = row(Math.max(yi, yj)); k <= end; k++) at[k].push(xi, yi, xj, yj);
  }
  return (x, y) => {
    if (!(y >= y0 && y <= y1)) return false;
    const a = at[row(y)];
    let inside = false;
    for (let k = 0; k < a.length; k += 4) {
      const xi = a[k], yi = a[k + 1], xj = a[k + 2], yj = a[k + 3];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}

/** Do these outlines lie in the paper, all of them, with nothing of the paper's outline inside them? */
export function liesWithin(inner: readonly Ring[], paper: readonly Ring[]): boolean {
  const onPaper = insideOf(paper), within = insideOf(inner);
  for (const h of inner) for (const [x, y] of h) if (!onPaper(x, y)) return false;
  for (const r of paper) for (const [x, y] of r) if (within(x, y)) return false;
  for (const h of inner) {
    const b = bounds([h]);
    for (const r of paper) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      if (Math.max(p[0], q[0]) < b.minX || Math.min(p[0], q[0]) > b.maxX || Math.max(p[1], q[1]) < b.minY || Math.min(p[1], q[1]) > b.maxY) continue;
      for (let k = 0; k < h.length; k++) if (segmentIntersection(p, q, h[k], h[(k + 1) % h.length])) return false;
    }
  }
  return true;
}

/** Both outlines as coverage on one grid over the paper, joined point by point, and traced again. In steps: a whole card is some 90 ms. */
function* joinedSteps(paper: readonly Ring[], other: readonly Ring[], left: (paper: number, other: number) => number): Generator<void, Ring[]> {
  const b = bounds(paper), k = Math.min(CUT_PX, Math.sqrt(MOST / Math.max(1, (b.maxX - b.minX + 1) * (b.maxY - b.minY + 1))));
  const x0 = b.minX - 2 / k, y0 = b.minY - 2 / k, w = Math.ceil((b.maxX - x0) * k) + 2, h = Math.ceil((b.maxY - y0) * k) + 2;
  const px = (rings: readonly Ring[]): Ring[] => rings.map((r) => r.map(([x, y]) => [(x - x0) * k, (y - y0) * k]));
  const all = rasterizeCoverage(px(paper), w, h);
  yield;
  const by = rasterizeCoverage(px(other), w, h);
  yield;
  for (let i = 0; i < all.length; i++) all[i] = left(all[i], by[i]);
  yield;
  return marchingSquares(all, w, h, 0.5, { minVertices: 4 }).map((r) => r.map(([x, y]) => [x / k + x0, y / k + y0]));
}
const joined = (...a: Parameters<typeof joinedSteps>): Ring[] => finish(joinedSteps(...a));

const without = (p: number, h: number): number => Math.min(p, 1 - h);
/** What is left of the paper without the hole. */
export const cutAway = (hole: readonly Ring[], paper: readonly Ring[]): Ring[] => joined(paper, hole, without);
export const cutAwaySteps = (hole: readonly Ring[], paper: readonly Ring[]): Generator<void, Ring[]> => joinedSteps(paper, hole, without);
/** What is left of the paper inside `keep`. */
export const keptInside = (keep: readonly Ring[], paper: readonly Ring[]): Ring[] => joined(paper, keep, Math.min);

/** `ready`: makes the field in steps, for who can wait; the first number asked for makes it in one go. */
export type Away = ((X: number, Y: number) => number) & { ready(): Generator<void, void> };
/** Distance to the outlines, + outside them, never more than `FAR_MM`. The field is made when it is first asked. */
export function distanceTo(rings: readonly Ring[], FAR_MM = 8): Away {
  if (!rings.length) return Object.assign(() => FAR_MM, { *ready() {} });
  const b = bounds(rings), x0 = b.minX - FAR_MM, y0 = b.minY - FAR_MM, W = b.maxX - b.minX + 2 * FAR_MM, H = b.maxY - b.minY + 2 * FAR_MM;
  const n = Math.min(NEAR_PX, Math.sqrt(MOST / (W * H)));
  let near: { d: Float32Array; w: number; h: number } | null = null;
  const make = function* (): Generator<void, NonNullable<typeof near>> {
    const w = Math.ceil(W * n) + 2, h = Math.ceil(H * n) + 2, cover = rasterizeCoverage(rings.map((r) => r.map(([x, y]) => [(x - x0) * n, (y - y0) * n])), w, h);
    yield;
    return { d: yield* sdfFromCoverageSteps(cover, w, h), w, h };
  };
  const at = (X: number, Y: number): number => {
    if (X < x0 || Y < y0 || X > x0 + W || Y > y0 + H) return FAR_MM;
    const { d, w, h } = (near ??= finish(make())), fx = Math.min(w - 1.001, Math.max(0, (X - x0) * n - 0.5)), fy = Math.min(h - 1.001, Math.max(0, (Y - y0) * n - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * w + i;
    return Math.min(FAR_MM, -((d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + w] * (1 - u) + d[k + w + 1] * u) * v) / n);
  };
  return Object.assign(at, { *ready() { if (!near) { const made = yield* make(); near ??= made; } } });
}
