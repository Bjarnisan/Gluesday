/**
 * Exact Euclidean distance transforms (Felzenszwalb & Huttenlocher 2012, "Distance Transforms
 * of Sampled Functions"). All grids are row-major, pixel centres at integer + 0.5.
 */

const INF = 1e20;

/**
 * In-place 1D squared EDT of grid[offset + q*stride], q < length. f, v, z are scratch buffers.
 * Samples >= INF add no parabola and a run of zeros only two (same result, much faster on lines that are
 * mostly one or the other); a line without any finite sample is left as it is.
 */
function edt1d(grid: Float64Array | Float32Array, offset: number, stride: number, length: number, f: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = -1;
  for (let q = 0; q < length; q++) {
    const fq = grid[offset + q * stride];
    f[q] = fq;
    if (fq >= INF) continue;
    if (k < 0) {
      k = 0;
      v[0] = q;
      z[0] = -INF;
      z[1] = INF;
    } else {
      const q2 = q * q;
      let s = 0;
      do {
        const r = v[k];
        s = (fq - f[r] + q2 - r * r) / (q - r) / 2;
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    if (fq !== 0) continue;
    // A run of zeros: only its two ends can be the nearest to anything outside it, and what lies in it stays 0. (A zero is never pushed out by
    // a later sample, so leaving out those between changes nothing for the rest.)
    const first = q;
    while (q + 1 < length && grid[offset + (q + 1) * stride] === 0) f[++q] = 0;
    if (q === first) continue;
    k++;
    v[k] = q;
    z[k] = (q * q - first * first) / (q - first) / 2;
    z[k + 1] = INF;
  }
  if (k < 0) return;
  for (let q = 0, j = 0; q < length; q++) {
    if (f[q] === 0) continue;
    while (z[j + 1] < q) j++;
    const r = v[j];
    const qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}

/**
 * In-place 2D squared EDT of a sampled function (0 at seeds, >= INF elsewhere, or any
 * non-negative initial squared offsets). (A transposed column pass and float32 grids were tried
 * and measured no faster in V8.)
 */
export function edt2dSquared(grid: Float64Array | Float32Array, w: number, h: number): void {
  const m = Math.max(w, h);
  const f = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}

/** edt2dSquared() a few dozen lines at a time, for a page that has to answer in between. */
function* edt2dSteps(grid: Float64Array, w: number, h: number): Generator<void, void> {
  const m = Math.max(w, h);
  const f = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  for (let x = 0; x < w; x++) {
    edt1d(grid, x, w, h, f, v, z);
    if (x % 64 === 63) yield;
  }
  for (let y = 0; y < h; y++) {
    edt1d(grid, y * w, 1, w, f, v, z);
    if (y % 64 === 63) yield;
  }
}

/** Unsigned distance (px) to the nearest pixel where `seed[i] != 0`. */
export function distanceToSeeds(seed: Uint8Array, w: number, h: number): Float32Array {
  const g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = seed[i] ? 0 : INF;
  edt2dSquared(g, w, h);
  const out = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) out[i] = Math.sqrt(g[i]);
  return out;
}

/**
 * Signed distance field (px, + inside) from antialiased coverage 0..1. Partially covered pixels
 * seed the transforms with their subpixel offset (0.5 - a), which gives subpixel accurate
 * iso-lines (same approach as Mapbox TinySDF).
 */
export function sdfFromCoverage(cov: Float32Array | Uint8Array, w: number, h: number, scale = cov instanceof Uint8Array ? 1 / 255 : 1, mode: 'both' | 'outside' | 'inside' = 'both'): Float32Array {
  if (mode !== 'both') return sdfOneSided(cov, w, h, scale, mode);
  const work = sdfFromCoverageSteps(cov, w, h, scale);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** sdfFromCoverage() of both sides in small parts. The same field. */
export function* sdfFromCoverageSteps(cov: Float32Array | Uint8Array, w: number, h: number, scale = cov instanceof Uint8Array ? 1 / 255 : 1): Generator<void, Float32Array> {
  const n = w * h;
  const outer = new Float64Array(n);
  const inner = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = cov[i] * scale;
    if (a <= 1e-4) {
      outer[i] = INF;
      inner[i] = 0;
    } else if (a >= 1 - 1e-4) {
      outer[i] = 0;
      inner[i] = INF;
    } else {
      const d = 0.5 - a;
      outer[i] = d > 0 ? d * d : 0;
      inner[i] = d < 0 ? d * d : 0;
    }
  }
  yield* edt2dSteps(outer, w, h);
  yield* edt2dSteps(inner, w, h);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sqrt(inner[i]) - Math.sqrt(outer[i]);
  return out;
}

/**
 * Half of the signed field (one EDT instead of two). 'outside': exact negative distances outside,
 * pixels at/inside the edge get the local estimate (a - 0.5) clamped to >= 0 plus BIG for fully
 * covered ones. 'inside' is the mirror. Only use when the iso-level of interest lies more than
 * ~1.5 px away from the coverage edge on the computed side.
 */
function sdfOneSided(cov: Float32Array | Uint8Array, w: number, h: number, scale: number, mode: 'outside' | 'inside'): Float32Array {
  const n = w * h;
  const g = new Float64Array(n);
  const BIG = 1e6;
  for (let i = 0; i < n; i++) {
    let a = cov[i] * scale;
    if (mode === 'inside') a = 1 - a;
    // distance field of "covered" seeds, measured on the uncovered side
    if (a <= 1e-4) g[i] = INF;
    else if (a >= 1 - 1e-4) g[i] = 0;
    else {
      const d = 0.5 - a;
      g[i] = d > 0 ? d * d : 0;
    }
  }
  edt2dSquared(g, w, h);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = cov[i] * scale;
    if (mode === 'inside') a = 1 - a;
    let v: number;
    if (a >= 1 - 1e-4) v = BIG;
    else if (a > 0.5) v = a - 0.5;
    else v = -Math.sqrt(g[i]);
    out[i] = mode === 'inside' ? -v : v;
  }
  return out;
}

/** How far (squared) each cell of row `j` is from the point it knows; Infinity: none. */
function knownRow(j: number, slot: Int32Array, qx: Float32Array, qy: Float32Array, d2: Float32Array, w: number, cell: number): void {
  const cy = (j + 0.5) * cell;
  for (let i = 0; i < w; i++) {
    const c = j * w + i;
    const s = slot[c];
    if (s < 0) d2[c] = Infinity;
    else {
      const dx = (i + 0.5) * cell - qx[s], dy = cy - qy[s];
      d2[c] = dx * dx + dy * dy;
    }
  }
}

// (hand-inlined neighbour tests: these run over millions of cells. A row each, not all in one function: that one ran once for a piece and was never compiled whole.
// Where the points are is carried along from cell to cell: fetched anew for each neighbour it was most of the time)

/** Row `j` of the pass downwards: from the row above and the cell to the left, then back from the right. */
function downRow(j: number, slot: Int32Array, qx: Float32Array, qy: Float32Array, d2: Float32Array, w: number, cell: number): void {
  const py = (j + 0.5) * cell, row = j * w, from = j > 0 ? row - w : -1;
  // the three cells of the other row, and the cell just done in this one: what each knows, and where that is (`s` < 0: nothing)
  let s1 = -1, x1 = 0, y1 = 0, s2 = -1, x2 = 0, y2 = 0, s3 = -1, x3 = 0, y3 = 0, s4 = -1, x4 = 0, y4 = 0;
  if (from >= 0 && (s3 = slot[from + 0]) >= 0) (x3 = qx[s3]), (y3 = qy[s3]);
  for (let i = 0; i < w; i++) {
    const c = row + i, px = (i + 0.5) * cell;
    s1 = s2; x1 = x2; y1 = y2;
    s2 = s3; x2 = x3; y2 = y3;
    s3 = from >= 0 && i < w - 1 ? slot[from + i + 1] : -1;
    if (s3 >= 0) {
      if (s3 === s2) (x3 = x2), (y3 = y2);
      else (x3 = qx[s3]), (y3 = qy[s3]);
    }
    const own = slot[c];
    let best = d2[c], bs = own, bx = 0, by = 0, dx = 0, dy = 0, e = 0;
    if (s1 >= 0) { dx = px - x1; dy = py - y1; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s1; bx = x1; by = y1; } }
    // (the same point again is no nearer)
    if (s2 >= 0 && s2 !== s1) { dx = px - x2; dy = py - y2; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s2; bx = x2; by = y2; } }
    if (s3 >= 0 && s3 !== s2) { dx = px - x3; dy = py - y3; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s3; bx = x3; by = y3; } }
    if (s4 >= 0 && s4 !== s2) { dx = px - x4; dy = py - y4; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s4; bx = x4; by = y4; } }
    if (bs === own && own >= 0) (bx = qx[own]), (by = qy[own]);
    d2[c] = best;
    slot[c] = bs;
    s4 = bs; x4 = bx; y4 = by;
  }
  // back along the same row (helps along horizontal features)
  s4 = slot[row + w - 1];
  if (s4 >= 0) (x4 = qx[s4]), (y4 = qy[s4]);
  for (let i = w - 2; i >= 0; i--) {
    const c = row + i, own = slot[c];
    if (s4 >= 0 && s4 !== own) {
      const dx = (i + 0.5) * cell - x4, dy = py - y4, e = dx * dx + dy * dy;
      if (e < d2[c]) { d2[c] = e; slot[c] = s4; continue; }
    }
    if (own !== s4) {
      s4 = own;
      if (own >= 0) (x4 = qx[own]), (y4 = qy[own]);
    }
  }
}

/** Row `j` of the pass upwards: from the row below and the cell to the right, then back from the left. */
function upRow(j: number, slot: Int32Array, qx: Float32Array, qy: Float32Array, d2: Float32Array, w: number, h: number, cell: number): void {
  const py = (j + 0.5) * cell, row = j * w, from = j < h - 1 ? row + w : -1;
  // the three cells of the other row, and the cell just done in this one: what each knows, and where that is (`s` < 0: nothing)
  let s1 = -1, x1 = 0, y1 = 0, s2 = -1, x2 = 0, y2 = 0, s3 = -1, x3 = 0, y3 = 0, s4 = -1, x4 = 0, y4 = 0;
  if (from >= 0 && (s3 = slot[from + w - 1]) >= 0) (x3 = qx[s3]), (y3 = qy[s3]);
  for (let i = w - 1; i >= 0; i--) {
    const c = row + i, px = (i + 0.5) * cell;
    s1 = s2; x1 = x2; y1 = y2;
    s2 = s3; x2 = x3; y2 = y3;
    s3 = from >= 0 && i > 0 ? slot[from + i - 1] : -1;
    if (s3 >= 0) {
      if (s3 === s2) (x3 = x2), (y3 = y2);
      else (x3 = qx[s3]), (y3 = qy[s3]);
    }
    const own = slot[c];
    let best = d2[c], bs = own, bx = 0, by = 0, dx = 0, dy = 0, e = 0;
    if (s1 >= 0) { dx = px - x1; dy = py - y1; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s1; bx = x1; by = y1; } }
    // (the same point again is no nearer)
    if (s2 >= 0 && s2 !== s1) { dx = px - x2; dy = py - y2; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s2; bx = x2; by = y2; } }
    if (s3 >= 0 && s3 !== s2) { dx = px - x3; dy = py - y3; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s3; bx = x3; by = y3; } }
    if (s4 >= 0 && s4 !== s2) { dx = px - x4; dy = py - y4; e = dx * dx + dy * dy; if (e < best) { best = e; bs = s4; bx = x4; by = y4; } }
    if (bs === own && own >= 0) (bx = qx[own]), (by = qy[own]);
    d2[c] = best;
    slot[c] = bs;
    s4 = bs; x4 = bx; y4 = by;
  }
  // back along the same row (helps along horizontal features)
  s4 = slot[row + 0];
  if (s4 >= 0) (x4 = qx[s4]), (y4 = qy[s4]);
  for (let i = 1; i < w; i++) {
    const c = row + i, own = slot[c];
    if (s4 >= 0 && s4 !== own) {
      const dx = (i + 0.5) * cell - x4, dy = py - y4, e = dx * dx + dy * dy;
      if (e < d2[c]) { d2[c] = e; slot[c] = s4; continue; }
    }
    if (own !== s4) {
      s4 = own;
      if (own >= 0) (x4 = qx[own]), (y4 = qy[own]);
    }
  }
}

/**
 * Closest-point propagation ("dead reckoning", Grevera 2004) on a grid of cells of size `cell`
 * (cell (i, j) has its centre at ((i + .5) * cell, (j + .5) * cell)). `slot[c]` is -1 or the index
 * of a known closest point (qx[s], qy[s]) for cell c. Two raster passes over 8-neighbours copy a
 * neighbour's point whenever it is closer to this cell's centre (comparing TRUE distances to the
 * points, so it does not suffer from the pixel-centre bias of a seed-pixel Voronoi). Fills `slot`
 * in place and returns it.
 */
export function propagateClosestPoints(slot: Int32Array, qx: Float32Array, qy: Float32Array, w: number, h: number, cell = 1): Int32Array {
  const d2 = new Float32Array(w * h);
  for (let j = 0; j < h; j++) knownRow(j, slot, qx, qy, d2, w, cell);
  for (let j = 0; j < h; j++) downRow(j, slot, qx, qy, d2, w, cell);
  for (let j = h - 1; j >= 0; j--) upRow(j, slot, qx, qy, d2, w, h, cell);
  return slot;
}

/**
 * Nearest-seed transform: for every pixel, the index of the nearest seed pixel (exact Euclidean
 * between pixel centres), or -1 if there are no seeds. Column scans + F&H lower envelope per row,
 * all passes in row-major order (cache friendly). Used to propagate exact closest-edge points.
 */
export function nearestSeed(seed: Uint8Array, w: number, h: number): Int32Array {
  const n = w * h;
  const g = new Float32Array(n); // squared vertical distance to the nearest seed in the column (exact integers)
  const sy = new Int32Array(n); // row of that seed
  const last = new Int32Array(w).fill(-1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (seed[row + x]) last[x] = y;
      const l = last[x];
      if (l >= 0) {
        g[row + x] = (y - l) * (y - l);
        sy[row + x] = l;
      } else {
        g[row + x] = INF;
        sy[row + x] = -1;
      }
    }
  }
  last.fill(-1);
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (seed[row + x]) last[x] = y;
      const l = last[x];
      if (l >= 0) {
        const d = (l - y) * (l - y);
        if (d < g[row + x]) {
          g[row + x] = d;
          sy[row + x] = l;
        }
      }
    }
  }
  const out = new Int32Array(n).fill(-1);
  const v = new Int32Array(w);
  const z = new Float64Array(w + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    // lower envelope of parabolas over columns that have a seed
    let k = -1;
    for (let q = 0; q < w; q++) {
      const fq = g[row + q];
      if (fq >= INF) continue;
      let s = -INF;
      while (k >= 0) {
        const r = v[k];
        s = (fq - g[row + r] + q * q - r * r) / (q - r) / 2;
        if (s <= z[k]) k--;
        else break;
      }
      k++;
      v[k] = q;
      z[k] = k === 0 ? -INF : s;
      z[k + 1] = INF;
    }
    if (k < 0) continue;
    for (let q = 0, j = 0; q < w; q++) {
      while (z[j + 1] < q) j++;
      const r = v[j];
      out[row + q] = sy[row + r] * w + r;
    }
  }
  return out;
}
