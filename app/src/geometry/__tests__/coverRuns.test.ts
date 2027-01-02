/** Outlines cut by each other: what the quick way gives (coverRuns.ts) is what the pictures of them gave, to the last bit; and nothing of one is left for the next. */
import { expect, it } from 'vitest';
import { Rng } from '../../util/random';
import { marchingSquares } from '../contour';
import { coverRuns, joinRuns, traceRuns } from '../coverRuns';
import { cutAway, keptInside } from '../cutAway';
import type { Ring } from '../polygon';
import { rasterizeCoverage } from '../raster';

const rng = new Rng(7), w = 211, h = 168;
const r = (a: number, b: number): number => a + (b - a) * rng.float();
/** A ragged round, sometimes past the edge of the picture; `n` corners. */
const blob = (n: number, R: number): Ring => {
  const cx = r(-10, w + 10), cy = r(-10, h + 10), p = r(0, 7);
  return Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, q = R * (1 + 0.3 * Math.sin(5 * a + p) + r(-0.15, 0.15)); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });
};
const box = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const SHAPES = (): Ring[] => [
  ...Array.from({ length: 1 + Math.floor(r(0, 3)) }, () => blob(3 + Math.floor(r(0, 90)), r(4, 90))),
  ...(rng.float() < 0.4 ? [box(Math.floor(r(0, 50)), Math.floor(r(0, 50)), Math.floor(r(60, w)), Math.floor(r(60, h)))] : []),
  ...(rng.float() < 0.2 ? [box(0, 0, w, h)] : []),
];
const picture = (f: ReturnType<typeof coverRuns>): Float32Array => {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let i = f.at[y]; i < f.at[y + 1]; i++) out.fill(f.v[i], y * w + f.x[i], i + 1 < f.at[y + 1] ? y * w + f.x[i + 1] : (y + 1) * w);
  return out;
};
const WAYS = [(p: number, q: number) => Math.min(p, 1 - q), Math.min, Math.max, (p: number, q: number) => 1 - p * q];

it('the coverage, both joined, and the line round it', () => {
  let rings = 0;
  for (let n = 0; n < 150; n++) {
    const a = SHAPES(), b = SHAPES(), left = WAYS[n % 4], A = rasterizeCoverage(a, w, h), B = rasterizeCoverage(b, w, h);
    const ra = coverRuns(a, w, h), rb = coverRuns(b, w, h);
    expect(picture(ra)).toEqual(A);
    for (let i = 0; i < A.length; i++) A[i] = left(A[i], B[i]);
    const both = joinRuns(ra, rb, left);
    expect(picture(both)).toEqual(A);
    const old = marchingSquares(A, w, h, 0.5, { minVertices: 4 }), now = traceRuns(both, 0.5, 4);
    expect(now).toEqual(old);
    rings += old.length;
  }
  expect(rings).toBeGreaterThan(300);
});

it('nothing at all, and a single dot', () => {
  expect(traceRuns(coverRuns([], w, h), 0.5)).toEqual([]);
  expect(cutAway([box(0, 0, 9, 9)], [box(2, 2, 4, 4)])).toEqual([]);
  expect(traceRuns(coverRuns([box(3, 3, 4, 4)], w, h), 0.5)).toEqual(marchingSquares(rasterizeCoverage([box(3, 3, 4, 4)], w, h), w, h, 0.5));
});

it('a piece cut from a whole card costs its rim, not the card', () => {
  const card = [box(0, 0, 148, 210)], piece = [box(20, 30, 60, 90)], t = (f: () => unknown): number => { let best = Infinity; for (let i = 0; i < 5; i++) { const at = performance.now(); f(); best = Math.min(best, performance.now() - at); } return best; };
  const W = 1484, H = 2104, px = (q: Ring[]): Ring[] => q.map((p) => p.map(([x, y]) => [10 * x + 2, 10 * y + 2]));
  const was = t(() => { const a = rasterizeCoverage(px(card), W, H), b = rasterizeCoverage(px(piece), W, H); for (let i = 0; i < a.length; i++) a[i] = Math.min(a[i], b[i]); return marchingSquares(a, W, H, 0.5, { minVertices: 4 }); });
  expect(t(() => keptInside(piece, card)) * 3).toBeLessThan(was);
});
