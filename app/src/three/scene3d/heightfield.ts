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

/** Runs `f(line, n)` over every row, then every column. */
function lines(a: Float32Array, w: number, h: number, f: (line: Float32Array, n: number) => void): void {
  const row = new Float32Array(Math.max(w, h));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) row[x] = a[y * w + x];
    f(row, w);
    for (let x = 0; x < w; x++) a[y * w + x] = row[x];
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) row[y] = a[y * w + x];
    f(row, h);
    for (let y = 0; y < h; y++) a[y * w + x] = row[y];
  }
}

/** In place: max over y of a(y) - k (x - y)^2 (the upper envelope of parabolas, linear time). */
function envelope(n: number, k: number): (a: Float32Array) => void {
  const at = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const f = new Float64Array(n);
  return (a) => {
    let m = -1;
    for (let q = 0; q < n; q++) f[q] = a[q];
    for (let q = 0; q < n; q++) {
      if (f[q] <= NONE / 2) continue;
      let s = -Infinity;
      while (m >= 0) {
        const p = at[m];
        s = (k * (q * q - p * p) - (f[q] - f[p])) / (2 * k * (q - p));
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
      a[q] = f[at[c]] - k * d * d;
    }
  };
}

function parabolaMax(a: Float32Array, w: number, h: number, k: number): void {
  const ew = envelope(w, k);
  const eh = w === h ? ew : envelope(h, k);
  lines(a, w, h, (l, n) => (n === w ? ew(l) : eh(l)));
}

function blur(a: Float32Array, w: number, h: number, r: number, passes = 2): void {
  const t = new Float32Array(Math.max(w, h));
  for (let p = 0; p < passes; p++)
    lines(a, w, h, (l, n) => {
      let s = 0;
      for (let i = -r; i <= r; i++) s += l[Math.min(n - 1, Math.max(0, i))];
      for (let i = 0; i < n; i++) {
        t[i] = s / (2 * r + 1);
        s += l[Math.min(n - 1, i + r + 1)] - l[Math.max(0, i - r)];
      }
      l.set(t.subarray(0, n));
    });
}

function maxFilter(a: Float32Array, w: number, h: number, r: number): void {
  const t = new Float32Array(Math.max(w, h));
  lines(a, w, h, (l, n) => {
    for (let i = 0; i < n; i++) {
      let m = l[i];
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) if (l[k] > m) m = l[k];
      t[i] = m;
    }
    l.set(t.subarray(0, n));
  });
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

/** The part of `g` under a box, with NONE wherever `covers` says there is no paper. */
export function supportUnder(g: Grid, x0: number, y0: number, x1: number, y1: number, covers: (x: number, y: number) => boolean): Grid {
  const i0 = Math.max(0, Math.floor((x0 - g.x0) / g.cell) - 1);
  const j0 = Math.max(0, Math.floor((y0 - g.y0) / g.cell) - 1);
  const i1 = Math.min(g.w - 1, Math.ceil((x1 - g.x0) / g.cell) + 1);
  const j1 = Math.min(g.h - 1, Math.ceil((y1 - g.y0) / g.cell) + 1);
  const w = Math.max(2, i1 - i0 + 1);
  const h = Math.max(2, j1 - j0 + 1);
  const out: Grid = { x0: g.x0 + i0 * g.cell, y0: g.y0 + j0 * g.cell, w, h, cell: g.cell, z: new Float32Array(w * h).fill(NONE) };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) if (covers(out.x0 + i * g.cell, out.y0 + j * g.cell)) out.z[j * w + i] = g.z[Math.min(g.h - 1, j0 + j) * g.w + Math.min(g.w - 1, i0 + i)];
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
 * What `covers` said in the cells of one top before, two bits a cell: asked, and yes. The places asked are the top's own (its x0, y0)
 * on a lattice of `cell` mm, whatever ground it is stamped on; a ground of another cell asks anew.
 */
export interface Covered {
  cell: number;
  asked: Uint32Array;
  yes: Uint32Array;
}

export function covered(top: Grid, cell: number): Covered {
  const n = (top.w * top.h + 31) >>> 5;
  return { cell, asked: new Uint32Array(n), yes: new Uint32Array(n) };
}

/** Raises `g` to the top of a sheet: `top` where `covers`. The grids share one lattice. `known`: what `covers` said before for this top. */
export function stamp(g: Grid, top: Grid, covers: (x: number, y: number) => boolean, known?: Covered): void {
  const kept = known && known.cell === g.cell ? known : null;
  const i0 = Math.round((top.x0 - g.x0) / g.cell);
  const j0 = Math.round((top.y0 - g.y0) / g.cell);
  for (let j = 0; j < top.h; j++) {
    const gj = j0 + j;
    if (gj < 0 || gj >= g.h) continue;
    for (let i = 0; i < top.w; i++) {
      const gi = i0 + i;
      if (gi < 0 || gi >= g.w) continue;
      const v = top.z[j * top.w + i];
      const k = gj * g.w + gi;
      if (!(v > g.z[k])) continue;
      if (!kept) {
        if (covers(top.x0 + i * g.cell, top.y0 + j * g.cell)) g.z[k] = v;
        continue;
      }
      const n = j * top.w + i, w = n >>> 5, b = 1 << (n & 31);
      if (!(kept.asked[w] & b)) {
        kept.asked[w] |= b;
        if (covers(top.x0 + i * g.cell, top.y0 + j * g.cell)) kept.yes[w] |= b;
      }
      if (kept.yes[w] & b) g.z[k] = v;
    }
  }
}
