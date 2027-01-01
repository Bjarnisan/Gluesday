/**
 * Where paper comes to rest: height grids (mm above the table) over the card and the shape a sheet takes on what lies under it.
 * Pure number work on Float32Arrays; world millimetres, y up.
 */

import { finish } from '../../util/steps';

export const CELL_MM = 0.4;
/** Air between two sheets (the glue film): keeps them from touching anywhere between mesh points. */
export const GAP_MM = 0.02;
const NONE = -1e9;

/** A rectangular grid; sample (i, j) sits at (x0 + i cell, y0 + j cell). */
export interface Grid {
  x0: number;
  y0: number;
  w: number;
  h: number;
  cell: number;
  z: Float32Array;
}

export function makeGrid(x0: number, y0: number, x1: number, y1: number, fill: number, cell = CELL_MM): Grid {
  const w = Math.max(2, Math.ceil((x1 - x0) / cell) + 1);
  const h = Math.max(2, Math.ceil((y1 - y0) / cell) + 1);
  return { x0, y0, w, h, cell, z: new Float32Array(w * h).fill(fill) };
}

/** Bilinear, clamped at the border. */
export function sampleGrid(g: Grid, x: number, y: number): number {
  const fx = Math.min(g.w - 1.001, Math.max(0, (x - g.x0) / g.cell));
  const fy = Math.min(g.h - 1.001, Math.max(0, (y - g.y0) / g.cell));
  const i = Math.floor(fx), j = Math.floor(fy);
  const u = fx - i, v = fy - j;
  const k = j * g.w + i;
  return (g.z[k] * (1 - u) + g.z[k + 1] * u) * (1 - v) + (g.z[k + g.w] * (1 - u) + g.z[k + g.w + 1] * u) * v;
}

/**
 * `f` read off samples `step` mm apart, as a smooth curve through them (Catmull-Rom): its slopes have no steps, so a bend shows no
 * facets. For a slow shape that is asked for at very many places.
 */
export function smoothed(f: (x: number, y: number) => number, x0: number, y0: number, x1: number, y1: number, step: number): (x: number, y: number) => number {
  const g = makeGrid(x0 - step, y0 - step, x1 + 2 * step, y1 + 2 * step, 0, step), { z, w } = g;
  for (let j = 0; j < g.h; j++) for (let i = 0; i < w; i++) z[j * w + i] = f(g.x0 + i * step, g.y0 + j * step);
  return (x, y) => {
    const fx = Math.min(g.w - 2.001, Math.max(1, (x - g.x0) / step)), fy = Math.min(g.h - 2.001, Math.max(1, (y - g.y0) / step));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = u * (-0.5 + u * (1 - 0.5 * u)), b = 1 + u * u * (1.5 * u - 2.5), c = u * (0.5 + u * (2 - 1.5 * u)), d = 0.5 * u * u * (u - 1);
    const row = (k: number) => a * z[k - 1] + b * z[k] + c * z[k + 1] + d * z[k + 2];
    const k = j * w + i;
    return v * (-0.5 + v * (1 - 0.5 * v)) * row(k - w) + (1 + v * v * (1.5 * v - 2.5)) * row(k) + v * (0.5 + v * (2 - 1.5 * v)) * row(k + w) + 0.5 * v * v * (v - 1) * row(k + 2 * w);
  };
}

/*
 * Three filters that go over every row and then over every column. A column is far apart in memory, one number in every row, and walking down one after
 * the other was mostly waiting. So a running sum or a largest value goes down all columns at once, a row at a time; what has to see a column whole
 * (envelope) gets some of them laid side by side.
 */

/** So many columns are laid out at once. */
const ABREAST = 16;

/** Runs `f(a, o)` over every row (it begins at `o`) and `g(a, o)` over every column, laid out from `o` on. */
function lines(a: Float32Array, w: number, h: number, f: (a: Float32Array, o: number) => void, g: (a: Float32Array, o: number) => void): void {
  for (let y = 0; y < h; y++) f(a, y * w);
  const laid = new Float32Array(ABREAST * h);
  for (let x = 0; x < w; x += ABREAST) {
    const n = Math.min(ABREAST, w - x);
    for (let y = 0; y < h; y++) for (let c = 0, o = y * w + x; c < n; c++) laid[c * h + y] = a[o + c];
    for (let c = 0; c < n; c++) g(laid, c * h);
    for (let y = 0; y < h; y++) for (let c = 0, o = y * w + x; c < n; c++) a[o + c] = laid[c * h + y];
  }
}

/** In place, of the `n` numbers from `o` on: max over y of a(y) - k (x - y)^2 (the upper envelope of parabolas, linear time). */
function envelope(n: number, k: number): (a: Float32Array, o: number) => void {
  const at = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const f = new Float64Array(n);
  return (a, o) => {
    let m = -1;
    for (let q = 0; q < n; q++) f[q] = a[o + q];
    for (let q = 0; q < n; q++) {
      const v = f[q];
      if (v <= NONE / 2) continue;
      let s = -Infinity;
      while (m >= 0) {
        const p = at[m];
        s = (k * (q * q - p * p) - (v - f[p])) / (2 * k * (q - p));
        if (s > z[m]) break;
        m--;
      }
      m++;
      at[m] = q;
      z[m] = m === 0 ? -Infinity : s;
    }
    if (m < 0) return;
    let c = 0;
    for (let q = 0; q < n; q++) {
      while (c < m && z[c + 1] < q) c++;
      const d = q - at[c];
      a[o + q] = f[at[c]] - k * d * d;
    }
  };
}

function parabolaMax(a: Float32Array, w: number, h: number, k: number): void {
  lines(a, w, h, envelope(w, k), envelope(h, k));
}

/** The mean of the `2 r + 1` numbers about each, of the row of `n` from `o` on, into `t`. */
function meanRow(a: Float32Array, t: Float32Array, o: number, n: number, r: number): void {
  let s = 0;
  for (let i = -r; i <= r; i++) s += a[o + Math.min(n - 1, Math.max(0, i))];
  for (let i = 0; i < n; i++) {
    t[o + i] = s / (2 * r + 1);
    s += a[o + Math.min(n - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
  }
}
/** One row of the means down all columns: `s` has the sums, `come` and `go` begin the rows that enter and leave them. */
function meanDown(t: Float32Array, a: Float32Array, s: Float64Array, o: number, w: number, come: number, go: number, many: number): void {
  for (let x = 0; x < w; x++) {
    const v = s[x];
    a[o + x] = v / many;
    s[x] = v + (t[come + x] - t[go + x]);
  }
}
function blur(a: Float32Array, w: number, h: number, r: number, passes = 2): void {
  const t = new Float32Array(w * h), s = new Float64Array(w);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) meanRow(a, t, y * w, w, r);
    s.fill(0);
    for (let i = -r; i <= r; i++) for (let x = 0, o = Math.min(h - 1, Math.max(0, i)) * w; x < w; x++) s[x] += t[o + x];
    for (let y = 0; y < h; y++) meanDown(t, a, s, y * w, w, Math.min(h - 1, y + r + 1) * w, Math.max(0, y - r) * w, 2 * r + 1);
  }
}

/** `n` numbers of `t` from `o` on: raised to those from `q` on where these are larger. */
function raise(t: Float32Array, o: number, q: number, n: number): void {
  for (let i = 0; i < n; i++) if (t[q + i] > t[o + i]) t[o + i] = t[q + i];
}
/**
 * The largest within `r` of each number, along rows and then along columns. First the largest of 2, of 4, of 8 from each on, each made of two of those
 * before; two of the last cover all there is to see. (Beyond the border there is nothing: `t` has `r` places more on each side.)
 */
function maxFilter(a: Float32Array, w: number, h: number, r: number): void {
  const wide = w + 2 * r, high = h + 2 * r, see = 2 * r + 1, line = new Float32Array(wide), t = new Float32Array(w * high).fill(-Infinity);
  let long = 1;
  while (2 * long <= see) long *= 2;
  for (let y = 0; y < h; y++) {
    line.fill(-Infinity);
    for (let x = 0; x < w; x++) line[r + x] = a[y * w + x];
    for (let l = 1; l < long; l *= 2) raise(line, 0, l, wide - l);
    for (let x = 0, o = (y + r) * w; x < w; x++) { const p = line[x], q = line[x + see - long]; t[o + x] = p > q ? p : q; }
  }
  for (let l = 1; l < long; l *= 2) for (let y = 0; y + l < high; y++) raise(t, y * w, (y + l) * w, w);
  for (let k = 0, q = (see - long) * w; k < a.length; k++, q++) a[k] = t[k] > t[q] ? t[k] : t[q];
}

/** Tightest bend (mm radius) a glued sheet of this stiffness (PaperType.stiffness, 0..1) makes over a step: tissue ~3, card ~110. */
export function bendRadiusMm(stiffness: number): number {
  return 3 * Math.pow(40, Math.min(1, Math.max(0, stiffness)));
}

/**
 * The underside of a sheet laid on `support` (NONE where there is no paper above): it touches the high spots, comes down again
 * no tighter than its bend radius allows and never dips below what it lies on. `reachMm`: half the mesh spacing (the support is
 * widened by it, so straight mesh edges cannot cut through a step).
 */
export const drape = (support: Grid, radiusMm: number, reachMm: number): Grid => finish(drapeSteps(support, radiusMm, reachMm));

/** drape() in small parts. */
export function* drapeSteps(support: Grid, radiusMm: number, reachMm: number): Generator<void, Grid> {
  const { w, h, cell } = support;
  const s = support.z.slice();
  maxFilter(s, w, h, Math.max(1, Math.ceil(reachMm / cell)));
  yield;
  let lo = Infinity, hi = -Infinity;
  for (const v of s) if (v > NONE / 2) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi === -Infinity) return { ...support, z: new Float32Array(w * h) };
  if (hi - lo < 1e-4) return { ...support, z: new Float32Array(w * h).fill(hi + GAP_MM) };
  const k = (cell * cell) / (2 * radiusMm);
  const b = s.slice();
  parabolaMax(b, w, h, k);
  yield;
  for (let i = 0; i < b.length; i++) b[i] = -b[i];
  parabolaMax(b, w, h, k);
  yield;
  for (let i = 0; i < b.length; i++) b[i] = Math.max(lo, -b[i]);
  // round the kinks at the high edges, then push out what that sank below the support
  const r = Math.max(1, Math.round(Math.min(2.4, 0.5 + 0.12 * Math.sqrt(radiusMm)) / cell));
  blur(b, w, h, r);
  const d = new Float32Array(b.length);
  for (let pass = 0; pass < 3; pass++) {
    yield;
    let any = 0;
    for (let i = 0; i < b.length; i++) {
      d[i] = s[i] > NONE / 2 ? Math.max(0, s[i] - b[i]) : 0;
      any = Math.max(any, d[i]);
    }
    if (any < 0.002) break;
    maxFilter(d, w, h, r);
    yield;
    blur(d, w, h, r);
    for (let i = 0; i < b.length; i++) b[i] += d[i];
  }
  for (let i = 0; i < b.length; i++) b[i] = Math.max(b[i], s[i]) + GAP_MM;
  return { ...support, z: b };
}

/**
 * Bends `a` (same lattice as `support`) no tighter than paper does: a mean over `mm` each way, of the paper only (`support` is NONE
 * beside it), so an edge keeps its height. Values stay between the smallest and largest of the paper.
 */
export function soften(a: Float32Array, support: Grid, mm: number): void {
  const { w, h, cell } = support;
  const r = Math.round(mm / cell / 2);
  if (r < 1) return;
  const c = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    c[i] = support.z[i] > NONE / 2 ? 1 : 0;
    a[i] *= c[i];
  }
  blur(a, w, h, r);
  blur(c, w, h, r);
  for (let i = 0; i < a.length; i++) a[i] = c[i] > 1e-4 ? Math.max(0, a[i] / c[i]) : 0;
}

/** The cells of `g` that lie under a box: the first, and how many. */
function cellsUnder(g: Grid, x0: number, y0: number, x1: number, y1: number): { i0: number; j0: number; w: number; h: number } {
  const i0 = Math.max(0, Math.floor((x0 - g.x0) / g.cell) - 1);
  const j0 = Math.max(0, Math.floor((y0 - g.y0) / g.cell) - 1);
  const i1 = Math.min(g.w - 1, Math.ceil((x1 - g.x0) / g.cell) + 1);
  const j1 = Math.min(g.h - 1, Math.ceil((y1 - g.y0) / g.cell) + 1);
  return { i0, j0, w: Math.max(2, i1 - i0 + 1), h: Math.max(2, j1 - j0 + 1) };
}
/** Which of them `covers` says there is paper over: 1, else 0. */
export function coveredCells(g: Grid, x0: number, y0: number, x1: number, y1: number, covers: (x: number, y: number) => boolean): Uint8Array {
  const { i0, j0, w, h } = cellsUnder(g, x0, y0, x1, y1), out = new Uint8Array(w * h), left = g.x0 + i0 * g.cell, low = g.y0 + j0 * g.cell;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (covers(left + i * g.cell, low + j * g.cell)) out[j * w + i] = 1;
  return out;
}
/** The part of `g` under a box, with NONE wherever `covers` says there is no paper (asked, or as coveredCells gave it). */
export function supportUnder(g: Grid, x0: number, y0: number, x1: number, y1: number, covers: ((x: number, y: number) => boolean) | Uint8Array): Grid {
  const { i0, j0, w, h } = cellsUnder(g, x0, y0, x1, y1), there = typeof covers === 'function' ? coveredCells(g, x0, y0, x1, y1, covers) : covers;
  const out: Grid = { x0: g.x0 + i0 * g.cell, y0: g.y0 + j0 * g.cell, w, h, cell: g.cell, z: new Float32Array(w * h).fill(NONE) };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) if (there[j * w + i]) out.z[j * w + i] = g.z[Math.min(g.h - 1, j0 + j) * g.w + Math.min(g.w - 1, i0 + i)];
  return out;
}

/** What stands up in `up` comes down beside it by `step` a cell instead of all at once. In place, two passes. */
export function runOut(up: Float32Array, w: number, h: number, step: number): void {
  const d = step * Math.SQRT2, see = (k: number, x: number, y: number, by: number): void => { if (x >= 0 && y >= 0 && x < w && y < h) up[k] = Math.max(up[k], up[y * w + x] - by); };
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) { see(k, x - 1, y, step); see(k, x, y - 1, step); see(k, x - 1, y - 1, d); see(k, x + 1, y - 1, d); }
  for (let y = h - 1, k = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, k--) { see(k, x + 1, y, step); see(k, x, y + 1, step); see(k, x + 1, y + 1, d); see(k, x - 1, y + 1, d); }
}

/**
 * The mesh of a sheet has corners a mm apart and what lies under it may drop within less: a triangle across the raised rim of a piece cut that corner,
 * and the piece below showed through as a white slit. Lifts `b` (same lattice as `support`) under every triangle that dips more than `most` mm into
 * `support`, by as much, and runs out from there at `slope`. xy: the corners in mm of the grid; `plus`: what is added to b for them. Returns how many.
 */
export function* clearOf(b: Grid, support: Grid, xy: Float32Array, index: ArrayLike<number>, most: number, plus?: (x: number, y: number) => number, slope = 0.12): Generator<void, number> {
  const n = xy.length / 2, z = new Float32Array(n), up = new Float32Array(b.z.length), { w, h, cell } = b;
  for (let i = 0; i < n; i++) z[i] = sampleGrid(b, xy[2 * i], xy[2 * i + 1]) + (plus ? plus(xy[2 * i], xy[2 * i + 1]) : 0);
  yield;
  let dips = 0;
  for (let t = 0; t < index.length; t += 3) {
    if (t % 6000 === 5997) yield;
    const p = index[t], q = index[t + 1], r = index[t + 2], px = xy[2 * p], py = xy[2 * p + 1], ax = xy[2 * q] - px, ay = xy[2 * q + 1] - py, bx = xy[2 * r] - px, by = xy[2 * r + 1] - py;
    const parts = Math.min(24, Math.ceil(Math.sqrt(Math.max(ax * ax + ay * ay, bx * bx + by * by, (ax - bx) ** 2 + (ay - by) ** 2)) / cell));
    if (parts < 2) continue;
    let deep = 0;
    for (let i = 0; i <= parts; i++) for (let j = 0; j <= parts - i; j++) {
      const u = i / parts, v = j / parts;
      deep = Math.max(deep, sampleGrid(support, px + u * ax + v * bx, py + u * ay + v * by) - (z[p] + u * (z[q] - z[p]) + v * (z[r] - z[p])));
    }
    if (deep <= most) continue;
    dips++;
    for (const k of [p, q, r]) {
      const i = Math.floor(Math.min(w - 1.001, Math.max(0, (xy[2 * k] - b.x0) / cell))), j = Math.floor(Math.min(h - 1.001, Math.max(0, (xy[2 * k + 1] - b.y0) / cell)));
      for (const c of [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1]) up[c] = Math.max(up[c], deep);
    }
  }
  if (!dips) return 0;
  runOut(up, w, h, slope * cell);
  for (let k = 0; k < up.length; k++) b.z[k] += up[k];
  return dips;
}

/**
 * A top as it was stamped before: its height in every cell that `covers` was asked for and said yes, NONE where it said no, NaN where it was not asked
 * yet. The places asked are the top's own (its x0, y0) on a lattice of `cell` mm, whatever ground it is stamped on; a ground of another cell asks anew.
 */
export interface Covered {
  cell: number;
  z: Float32Array;
}

export const covered = (top: Grid, cell: number): Covered => ({ cell, z: new Float32Array(top.w * top.h).fill(NaN) });

/** Raises `g` to the top of a sheet: `top` where `covers`. The grids share one lattice. `known`: what `covers` said before for this top. */
export function stamp(g: Grid, top: Grid, covers: (x: number, y: number) => boolean, known?: Covered): void {
  const z = known?.cell === g.cell ? known.z : new Float32Array(top.w * top.h).fill(NaN);
  const i0 = Math.round((top.x0 - g.x0) / g.cell), j0 = Math.round((top.y0 - g.y0) / g.cell), from = Math.max(0, -i0), to = Math.min(top.w, g.w - i0);
  for (let j = Math.max(0, -j0), end = Math.min(top.h, g.h - j0); j < end; j++) {
    for (let i = from, n = j * top.w + from, k = (j0 + j) * g.w + i0 + from; i < to; i++, n++, k++) {
      const v = z[n];
      if (v > g.z[k]) g.z[k] = v;
      else if (v !== v && top.z[n] > g.z[k]) {
        if (covers(top.x0 + i * g.cell, top.y0 + j * g.cell)) g.z[k] = z[n] = top.z[n];
        else z[n] = NONE;
      }
    }
  }
}
