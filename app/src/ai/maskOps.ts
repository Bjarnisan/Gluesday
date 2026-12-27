/**
 * Pure selection-mask operations for the cutting mat (no DOM). One byte per pixel, 255 = selected.
 * OWNER: AI frontend agent. Unit tests: maskOps.test.ts.
 */

export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Pixel rectangle, x1/y1 exclusive. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type Pt = [number, number];
export type CombineMode = 'replace' | 'add' | 'subtract' | 'intersect';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createMask(width: number, height: number, fill = 0): Mask {
  const data = new Uint8Array(width * height);
  if (fill) data.fill(fill);
  return { width, height, data };
}

export function cloneMask(m: Mask): Mask {
  return { width: m.width, height: m.height, data: m.data.slice() };
}

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b;
  if (!b) return a;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

export function countOn(m: Mask, thr = 128): number {
  let n = 0;
  const d = m.data;
  for (let i = 0; i < d.length; i++) if (d[i] >= thr) n++;
  return n;
}

export function isEmpty(m: Mask, thr = 128): boolean {
  const d = m.data;
  for (let i = 0; i < d.length; i++) if (d[i] >= thr) return false;
  return true;
}

/** Bounding box of pixels >= thr, or null if empty. */
/** maskBBox at threshold 128, four pixels at a time (a byte is >= 128 exactly when its top bit is set). */
function maskBBoxWords(data: Uint8Array, W: number, H: number): Rect | null {
  const u = new Uint32Array(data.buffer, data.byteOffset, (W * H) >> 2);
  const wpr = W >> 2;
  const HI = 0x80808080;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const base = y * wpr;
    let k = 0;
    while (k < wpr && (u[base + k] & HI) === 0) k++;
    if (k === wpr) continue;
    let first = k * 4;
    while (data[y * W + first] < 128) first++;
    let j = wpr - 1;
    while ((u[base + j] & HI) === 0) j--;
    let last = j * 4 + 3;
    while (data[y * W + last] < 128) last--;
    if (first < x0) x0 = first;
    if (last > x1) x1 = last;
    if (y < y0) y0 = y;
    y1 = y;
  }
  if (x1 < 0) return null;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export function maskBBox(m: Mask, thr = 128): Rect | null {
  const { width: W, height: H, data } = m;
  if (thr === 128 && W % 4 === 0 && data.byteOffset % 4 === 0 && W * H >= 4096) return maskBBoxWords(data, W, H);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let first = -1;
    for (let x = 0; x < W; x++)
      if (data[row + x] >= thr) {
        first = x;
        break;
      }
    if (first < 0) continue;
    let last = first;
    for (let x = W - 1; x > first; x--)
      if (data[row + x] >= thr) {
        last = x;
        break;
      }
    if (first < x0) x0 = first;
    if (last > x1) x1 = last;
    if (y < y0) y0 = y;
    y1 = y;
  }
  if (x1 < 0) return null;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export function invertMask(m: Mask): void {
  const d = m.data;
  for (let i = 0; i < d.length; i++) d[i] = 255 - d[i];
}

/** out = combine(base, sel, mode). Arrays must have equal length. `out` may alias `base`. */
export function combine(out: Uint8Array, base: Uint8Array, sel: Uint8Array, mode: CombineMode): void {
  const n = out.length;
  switch (mode) {
    case 'replace':
      out.set(sel);
      break;
    case 'add':
      for (let i = 0; i < n; i++) out[i] = base[i] > sel[i] ? base[i] : sel[i];
      break;
    case 'subtract':
      for (let i = 0; i < n; i++) {
        const v = 255 - sel[i];
        out[i] = base[i] < v ? base[i] : v;
      }
      break;
    case 'intersect':
      for (let i = 0; i < n; i++) out[i] = base[i] < sel[i] ? base[i] : sel[i];
      break;
  }
}

/**
 * Which SAM multimask candidate to show first for a single "include" click.
 *
 * SAM's own confidence often favours a small part (a snowman's belly, an ornament's gold band)
 * over the whole object, but on a cutting mat people click a thing to cut the whole thing out.
 * When the click lies inside the salient-subject matte (`prior`, e.g. BiRefNet), the candidate
 * that best matches the subject blob under the click wins — unless SAM's favourite matches it
 * about as well. Returns an index into `cands`.
 */
export function pickCandidate(cands: Uint8Array[], scores: number[], prior: Uint8Array | null, W: number, H: number, x: number, y: number): number {
  let best = 0;
  for (let i = 1; i < cands.length; i++) if ((scores[i] ?? 0) > (scores[best] ?? 0)) best = i;
  if (!prior || cands.length < 2) return best;
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= W || cy >= H) return best;
  const N = W * H;
  if (prior.length !== N || !(prior[cy * W + cx] > 127)) return best;
  // the subject blob under the click (4-connected flood fill of the matte)
  const blob = new Uint8Array(N);
  const stack = new Int32Array(N);
  let sp = 0, area = 0;
  const s0 = cy * W + cx;
  blob[s0] = 1;
  stack[sp++] = s0;
  while (sp) {
    const i = stack[--sp];
    area++;
    const px = i % W;
    if (px > 0 && !blob[i - 1] && prior[i - 1] > 127) (blob[i - 1] = 1), (stack[sp++] = i - 1);
    if (px < W - 1 && !blob[i + 1] && prior[i + 1] > 127) (blob[i + 1] = 1), (stack[sp++] = i + 1);
    if (i >= W && !blob[i - W] && prior[i - W] > 127) (blob[i - W] = 1), (stack[sp++] = i - W);
    if (i < N - W && !blob[i + W] && prior[i + W] > 127) (blob[i + W] = 1), (stack[sp++] = i + W);
  }
  // a matte that covers (almost) everything says nothing about which object was meant
  if (area > N * 0.9) return best;
  const ious = cands.map((c) => {
    let inter = 0, uni = 0;
    for (let i = 0; i < N; i++) {
      const a = c[i] > 127, b = blob[i] === 1;
      if (a && b) inter++;
      if (a || b) uni++;
    }
    return uni ? inter / uni : 0;
  });
  let top = 0;
  for (let i = 1; i < ious.length; i++) if (ious[i] > ious[top]) top = i;
  return ious[top] >= 0.5 && ious[top] > ious[best] + 0.08 ? top : best;
}

/**
 * pickCandidate when some items are kept already: a click inside a kept one (a bauble on the tree that was kept) asks for
 * something else than that same thing again, so the outlines that are the kept item once more are passed over.
 */
export function pickBesideKept(cands: Uint8Array[], scores: number[], prior: Uint8Array | null, kept: readonly Uint8Array[], W: number, H: number, x: number, y: number): number {
  const at = Math.floor(y) * W + Math.floor(x), under = kept.filter((k) => k[at] > 127);
  if (!under.length) return pickCandidate(cands, scores, prior, W, H, x, y);
  const again = (c: Uint8Array): boolean =>
    under.some((k) => {
      let inter = 0, uni = 0;
      for (let i = 0; i < k.length; i++) {
        const a = c[i] > 127, b = k[i] > 127;
        if (a && b) inter++;
        if (a || b) uni++;
      }
      return uni > 0 && inter / uni > 0.7;
    });
  let best = -1;
  for (let i = 0; i < cands.length; i++) if ((best < 0 || (scores[i] ?? 0) > (scores[best] ?? 0)) && !again(cands[i])) best = i;
  return best < 0 ? pickCandidate(cands, scores, null, W, H, x, y) : best;
}

// ---------------------------------------------------------------------------
// Painting
// ---------------------------------------------------------------------------

/**
 * Paints a round-capped line (anti-aliased) from a to b with radius r. add=false erases.
 * Coordinates in pixel units where pixel (x,y) covers [x,x+1). Returns the touched rect.
 */
export function paintLine(m: Mask, ax: number, ay: number, bx: number, by: number, r: number, add: boolean): Rect | null {
  const { width: W, height: H, data } = m;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r - 1));
  const x1 = Math.min(W, Math.ceil(Math.max(ax, bx) + r + 1));
  const y1 = Math.min(H, Math.ceil(Math.max(ay, by) + r + 1));
  if (x0 >= x1 || y0 >= y1) return null;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5;
      let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + t * dx - px, qy = ay + t * dy - py;
      const d = Math.sqrt(qx * qx + qy * qy);
      const cov = clamp01(r - d + 0.5);
      if (cov <= 0) continue;
      const i = y * W + x;
      const v = Math.round(cov * 255);
      if (add) {
        if (data[i] < v) data[i] = v;
      } else {
        const keep = 255 - v;
        if (data[i] > keep) data[i] = keep;
      }
    }
  }
  return { x0, y0, x1, y1 };
}

/**
 * Fills a polygon (even-odd) with 4× vertical supersampling and exact horizontal coverage.
 * mode 'add' (max), 'subtract' (min with inverse) or 'replace' (pixels outside are cleared).
 */
export function fillPolygon(m: Mask, pts: Pt[], mode: CombineMode): Rect | null {
  const { width: W, height: H, data } = m;
  if (pts.length < 3) return null;
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (const [x, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H, Math.ceil(maxY) + 1);
  const rx0 = Math.max(0, Math.floor(minX));
  const rx1 = Math.min(W, Math.ceil(maxX) + 1);
  const cov = new Float32Array(W);
  const xs: number[] = [];
  const SS = 4;
  const n = pts.length;
  const sel = mode === 'replace' ? new Uint8Array(W * H) : null;
  for (let y = y0; y < y1; y++) {
    cov.fill(0, rx0, rx1);
    for (let k = 0; k < SS; k++) {
      const sy = y + (k + 0.5) / SS;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > sy !== yj > sy) xs.push(xi + ((sy - yi) / (yj - yi)) * (xj - xi));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const a = Math.max(0, xs[q]);
        const b = Math.min(W, xs[q + 1]);
        if (b <= a) continue;
        const ia = Math.floor(a), ib = Math.floor(b);
        if (ia === ib) {
          cov[ia] += (b - a) / SS;
          continue;
        }
        cov[ia] += (ia + 1 - a) / SS;
        for (let x = ia + 1; x < ib; x++) cov[x] += 1 / SS;
        if (ib < W) cov[ib] += (b - ib) / SS;
      }
    }
    const row = y * W;
    for (let x = rx0; x < rx1; x++) {
      const v = Math.round(clamp01(cov[x]) * 255);
      const i = row + x;
      if (sel) sel[i] = v;
      else if (mode === 'add') {
        if (data[i] < v) data[i] = v;
      } else if (mode === 'subtract') {
        const keep = 255 - v;
        if (data[i] > keep) data[i] = keep;
      } else if (mode === 'intersect') {
        if (data[i] > v) data[i] = v;
      }
    }
  }
  if (sel) {
    data.set(sel);
    return { x0: 0, y0: 0, x1: W, y1: H };
  }
  if (mode === 'intersect') {
    // everything outside the polygon's rows/cols is cleared too
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) if (y < y0 || y >= y1 || x < rx0 || x >= rx1) data[y * W + x] = 0;
    return { x0: 0, y0: 0, x1: W, y1: H };
  }
  return { x0: rx0, y0, x1: rx1, y1 };
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

function boxBlurPass(src: Float32Array, dst: Float32Array, W: number, H: number, r: number, horizontal: boolean): void {
  const n = horizontal ? W : H;
  const lines = horizontal ? H : W;
  const stride = horizontal ? 1 : W;
  const lineStride = horizontal ? W : 1;
  const inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * lineStride;
    // clamp-to-edge running sum
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[base + Math.min(n - 1, Math.max(0, k)) * stride];
    for (let i = 0; i < n; i++) {
      dst[base + i * stride] = acc * inv;
      const out = i - r;
      const inn = i + r + 1;
      acc += src[base + Math.min(n - 1, inn) * stride] - src[base + Math.max(0, out) * stride];
    }
  }
}

/** Approximate gaussian blur (3 box passes) with the given radius (px). Returns a new array. */
export function blurValues(m: Mask, radius: number): Float32Array {
  const { width: W, height: H } = m;
  let a = Float32Array.from(m.data);
  let b = new Float32Array(W * H);
  const r = Math.max(1, Math.round(radius / Math.sqrt(3)));
  for (let pass = 0; pass < 3; pass++) {
    boxBlurPass(a, b, W, H, r, true);
    boxBlurPass(b, a, W, H, r, false);
  }
  void b;
  return a;
}

/** Soft feather: blurs the mask edge (keeps a soft alpha ramp). */
export function featherMask(m: Mask, radius: number): void {
  if (radius <= 0.25) return;
  const v = blurValues(m, radius);
  for (let i = 0; i < v.length; i++) m.data[i] = Math.round(v[i]);
}

/**
 * Smooths the OUTLINE (rounds jaggies, AI noise, tiny bumps) but keeps a crisp edge:
 * blur then re-threshold with a ~1px anti-aliased ramp.
 */
export function smoothMask(m: Mask, radius: number): void {
  if (radius <= 0.25) return;
  const v = blurValues(m, radius);
  // ramp of ~1.5 px: slope of the blurred edge is ~255/(2.5*radius) per px
  const halfRamp = Math.max(8, Math.min(127, 255 / (2.5 * radius) * 0.75));
  const lo = 127.5 - halfRamp, span = 2 * halfRamp;
  for (let i = 0; i < v.length; i++) m.data[i] = Math.round(clamp01((v[i] - lo) / span) * 255);
}

// Felzenszwalb & Huttenlocher squared euclidean distance transform (INF = 1e20 convention).
const EDT_INF = 1e20;
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -EDT_INF;
  z[1] = EDT_INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k] && k > 0) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    if (s <= z[k]) {
      // k === 0 and the new parabola dominates from -inf
      v[0] = q;
      z[0] = -EDT_INF;
      z[1] = EDT_INF;
      continue;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = EDT_INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** Squared distance from every pixel to the nearest pixel where `feature(i)` is true (>= 1e19 if none). */
export function sqDistanceTo(W: number, H: number, feature: (i: number) => boolean): Float64Array {
  const out = new Float64Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = feature(i) ? 0 : EDT_INF;
  const n = Math.max(W, H);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = out[y * W + x];
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) out[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) f[x] = out[row + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) out[row + x] = d[x];
  }
  return out;
}

/** Grows (px > 0) or shrinks (px < 0) the selection by a distance in pixels (anti-aliased). */
export function growMask(m: Mask, px: number): void {
  const { width: W, height: H, data } = m;
  if (Math.abs(px) < 0.05) return;
  if (px > 0) {
    const sq = sqDistanceTo(W, H, (i) => data[i] >= 128);
    for (let i = 0; i < data.length; i++) {
      if (data[i] >= 128) {
        data[i] = 255;
        continue;
      }
      const d = Math.sqrt(sq[i]);
      data[i] = Math.round(clamp01(px + 1 - d) * 255);
    }
  } else {
    const r = -px;
    const sq = sqDistanceTo(W, H, (i) => data[i] < 128);
    for (let i = 0; i < data.length; i++) {
      if (data[i] < 128) {
        data[i] = 0;
        continue;
      }
      const d = Math.sqrt(sq[i]);
      data[i] = Math.round(clamp01(d - r) * 255);
    }
  }
}

/** Fills enclosed holes (background regions that don't touch the image border). */
export function fillHoles(m: Mask, maxHoleArea = Infinity): number {
  const { width: W, height: H, data } = m;
  const N = W * H;
  const outside = new Uint8Array(N);
  const stack = new Int32Array(N);
  let sp = 0;
  const push = (i: number) => {
    if (!outside[i] && data[i] < 128) {
      outside[i] = 1;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    push(y * W);
    push(y * W + W - 1);
  }
  while (sp) {
    const i = stack[--sp];
    const x = i % W;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    if (i >= W) push(i - W);
    if (i < N - W) push(i + W);
  }
  if (maxHoleArea === Infinity) {
    let filled = 0;
    for (let i = 0; i < N; i++)
      if (!outside[i] && data[i] < 255) {
        if (data[i] < 128) filled++;
        data[i] = 255;
      }
    return filled;
  }
  // Only fill holes smaller than maxHoleArea: label hole components.
  const seen = new Uint8Array(N);
  let filled = 0;
  for (let s = 0; s < N; s++) {
    if (outside[s] || seen[s] || data[s] >= 128) continue;
    const comp: number[] = [];
    sp = 0;
    stack[sp++] = s;
    seen[s] = 1;
    while (sp) {
      const i = stack[--sp];
      comp.push(i);
      const x = i % W;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1];
      for (const j of nb)
        if (j >= 0 && !seen[j] && !outside[j] && data[j] < 128) {
          seen[j] = 1;
          stack[sp++] = j;
        }
    }
    if (comp.length <= maxHoleArea) {
      for (const i of comp) data[i] = 255;
      filled += comp.length;
    }
  }
  return filled;
}

/** Labels 4-connected components of selected (>= 128) pixels. Returns labels (0 = none) and areas. */
export function labelComponents(m: Mask, selected = true): { labels: Int32Array; areas: number[] } {
  const { width: W, height: H, data } = m;
  const N = W * H;
  const labels = new Int32Array(N);
  const areas: number[] = [0];
  const stack = new Int32Array(N);
  const isOn = (i: number) => (data[i] >= 128) === selected;
  for (let s = 0; s < N; s++) {
    if (labels[s] || !isOn(s)) continue;
    const id = areas.length;
    let area = 0;
    let sp = 0;
    stack[sp++] = s;
    labels[s] = id;
    while (sp) {
      const i = stack[--sp];
      area++;
      const x = i % W;
      if (x > 0 && !labels[i - 1] && isOn(i - 1)) {
        labels[i - 1] = id;
        stack[sp++] = i - 1;
      }
      if (x < W - 1 && !labels[i + 1] && isOn(i + 1)) {
        labels[i + 1] = id;
        stack[sp++] = i + 1;
      }
      if (i >= W && !labels[i - W] && isOn(i - W)) {
        labels[i - W] = id;
        stack[sp++] = i - W;
      }
      if (i < N - W && !labels[i + W] && isOn(i + W)) {
        labels[i + W] = id;
        stack[sp++] = i + W;
      }
    }
    areas.push(area);
  }
  return { labels, areas };
}

/**
 * The separate piece of the selection under (x, y) when the selection has more than one piece and this one is not the
 * biggest (a loose bit a click can drop at once), as a 0/255 mask; null when (x, y) is unselected or on the main piece.
 */
export function looseBitAt(m: Mask, x: number, y: number, comps = labelComponents(m, true)): Uint8Array | null {
  const xi = Math.floor(x), yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= m.width || yi >= m.height) return null;
  const { labels, areas } = comps;
  const id = labels[yi * m.width + xi];
  if (!id || areas.length <= 2) return null;
  let main = 1;
  for (let i = 2; i < areas.length; i++) if (areas[i] > areas[main]) main = i;
  if (id === main) return null;
  const out = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) if (labels[i] === id) out[i] = 255;
  return out;
}

/**
 * What a click on a part of the selection takes away: of the AI's outlines for that one click (cands, scores), the smallest
 * one it is fairly sure of that contains the click and covers at most 80 % of what is selected, cut to the selection (0/255
 * mask; nothing outside the selection is ever in it). null when every outline is bigger: the AI sees one thing there.
 * (80 %, not half: a shirt is two thirds of a person, and the AI's outline of the whole person is 99 % of it.)
 */
export function partToRemove(sel: Mask, cands: Uint8Array[], scores: number[], x: number, y: number): Uint8Array | null {
  const { width: W, data: s } = sel;
  const at = Math.floor(y) * W + Math.floor(x);
  let selArea = 0;
  for (let i = 0; i < s.length; i++) if (s[i] >= 128) selArea++;
  const top = Math.max(0, ...scores);
  let best = -1, bestArea = Infinity;
  cands.forEach((c, k) => {
    if ((scores[k] ?? 0) < top * 0.6 || c[at] < 128) return;
    let a = 0;
    for (let i = 0; i < c.length; i++) if (c[i] >= 128 && s[i] >= 128) a++;
    if (a > 0 && a <= selArea * 0.8 && a < bestArea) {
      best = k;
      bestArea = a;
    }
  });
  if (best < 0) return null;
  const part = new Uint8Array(s.length), c = cands[best];
  for (let i = 0; i < c.length; i++) if (c[i] >= 128 && s[i] >= 128) part[i] = 255;
  return part;
}

/** Removes selected islands smaller than minArea px and fills holes smaller than minArea px. */
export function removeSpecks(m: Mask, minArea: number): { removed: number; filled: number } {
  const { labels, areas } = labelComponents(m, true);
  let removed = 0;
  const d = m.data;
  for (let i = 0; i < d.length; i++) {
    const l = labels[i];
    if (l && areas[l] < minArea) {
      d[i] = 0;
      removed++;
    }
  }
  const filled = fillHoles(m, minArea);
  return { removed, filled };
}

/** Keeps only the largest selected component(s) whose area >= keepFraction × largest. */
export function keepLargest(m: Mask, keepFraction = 0.15): void {
  const { labels, areas } = labelComponents(m, true);
  let max = 0;
  for (let i = 1; i < areas.length; i++) max = Math.max(max, areas[i]);
  const d = m.data;
  for (let i = 0; i < d.length; i++) {
    const l = labels[i];
    if (l && areas[l] < max * keepFraction) d[i] = 0;
  }
}

// ---------------------------------------------------------------------------
// Colour selection (non-AI fallback)
// ---------------------------------------------------------------------------

/** "Redmean" weighted RGB distance (cheap perceptual approximation), 0..~765. */
export function colourDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/** Tolerance 0..100 → colour distance threshold. */
export function toleranceToDistance(t: number): number {
  return Math.max(1, (t / 100) * 330);
}

function averageAround(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, r = 1): [number, number, number] {
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
    for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
      const i = (yy * W + xx) * 4;
      sr += rgba[i];
      sg += rgba[i + 1];
      sb += rgba[i + 2];
      n++;
    }
  return [sr / n, sg / n, sb / n];
}

/**
 * Magic wand: selects pixels similar in colour to the clicked pixel (contiguous flood fill,
 * or all similar pixels when contiguous = false). Returns a new mask with a 1px soft edge.
 */
export function magicWand(rgba: Uint8ClampedArray, W: number, H: number, sx: number, sy: number, tolerance: number, contiguous = true): Mask {
  const out = createMask(W, H);
  const x0 = Math.max(0, Math.min(W - 1, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(H - 1, Math.floor(sy)));
  const [cr, cg, cb] = averageAround(rgba, W, H, x0, y0, 1);
  const thr = toleranceToDistance(tolerance);
  // same metric as colourDistance(), squared and inlined (this runs millions of times per click)
  const thr2 = thr * thr;
  const near = (i: number): boolean => {
    const p = i << 2;
    const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    const rm = (r + cr) * 0.5;
    const dr = r - cr, dg = g - cg, db = b - cb;
    return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db <= thr2;
  };
  const d = out.data;
  const N = W * H;
  if (!contiguous) {
    for (let i = 0; i < N; i++) if (near(i)) d[i] = 255;
    return out;
  }
  // Scanline flood fill; every pixel's colour is tested at most once.
  // d: 0 = untested, 1 = similar (waiting to be filled), 2 = not similar, 255 = selected
  let stk = new Int32Array(Math.max(1024, Math.min(N, 1 << 18)));
  let sp = 0;
  const s0 = y0 * W + x0;
  d[s0] = 1;
  stk[sp++] = s0;
  const test = (j: number): number => {
    let v = d[j];
    if (v === 0) d[j] = v = near(j) ? 1 : 2;
    return v;
  };
  while (sp) {
    const i = stk[--sp];
    if (d[i] === 255) continue; // filled meanwhile through another run
    const row = i - (i % W);
    d[i] = 255;
    // extend the run left and right
    let l = i, r = i;
    while (l > row && test(l - 1) === 1) d[--l] = 255;
    while (r < row + W - 1 && test(r + 1) === 1) d[++r] = 255;
    // seed the rows above and below: one seed per run of similar pixels
    for (let pass = 0; pass < 2; pass++) {
      const off = pass === 0 ? -W : W;
      if (row + off < 0 || row + off >= N) continue;
      let inRun = false;
      for (let j = l + off, e = r + off; j <= e; j++) {
        if (test(j) === 1) {
          if (!inRun) {
            if (sp >= stk.length) {
              const bigger = new Int32Array(stk.length * 2);
              bigger.set(stk);
              stk = bigger;
            }
            stk[sp++] = j;
            inRun = true;
          }
        } else inRun = false;
      }
    }
  }
  for (let i = 0; i < N; i++) if (d[i] !== 255) d[i] = 0;
  return out;
}

/**
 * Non-AI "auto subject": treats the colour along the image border as background (works for
 * product shots / generated images on plain backgrounds), floods it from the border and returns
 * everything else (holes filled, specks removed). Returns null if no plain background was found.
 */
export function subjectFromPlainBackground(rgba: Uint8ClampedArray, W: number, H: number, tolerance = 18): Mask | null {
  // Median border colour.
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const sample = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    rs.push(rgba[i]);
    gs.push(rgba[i + 1]);
    bs.push(rgba[i + 2]);
  };
  const step = Math.max(1, Math.floor((W + H) / 400));
  for (let x = 0; x < W; x += step) {
    sample(x, 0);
    sample(x, H - 1);
  }
  for (let y = 0; y < H; y += step) {
    sample(0, y);
    sample(W - 1, y);
  }
  const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  const br = med(rs), bg = med(gs), bb = med(bs);
  const thr = toleranceToDistance(tolerance);
  // How much of the border matches? If little, there is no plain background.
  let matching = 0;
  for (let k = 0; k < rs.length; k++) if (colourDistance(rs[k], gs[k], bs[k], br, bg, bb) <= thr) matching++;
  if (matching < rs.length * 0.5) return null;

  const N = W * H;
  const bgMask = new Uint8Array(N);
  const stack = new Int32Array(N);
  let sp = 0;
  const near = (i: number) => colourDistance(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], br, bg, bb) <= thr;
  const push = (i: number) => {
    if (!bgMask[i] && near(i)) {
      bgMask[i] = 1;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    push(y * W);
    push(y * W + W - 1);
  }
  while (sp) {
    const i = stack[--sp];
    const x = i % W;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    if (i >= W) push(i - W);
    if (i < N - W) push(i + W);
  }
  const out = createMask(W, H);
  for (let i = 0; i < N; i++) out.data[i] = bgMask[i] ? 0 : 255;
  if (countOn(out) < N * 0.002) return null;
  fillHoles(out);
  removeSpecks(out, Math.max(16, Math.round(N * 0.0015)));
  smoothMask(out, 1.2);
  return out;
}

// ---------------------------------------------------------------------------
// Resampling
// ---------------------------------------------------------------------------

/** Bilinear resample to w×h. */
export function resampleMask(m: Mask, w: number, h: number): Mask {
  if (w === m.width && h === m.height) return cloneMask(m);
  const out = createMask(w, h);
  const sx = m.width / w, sy = m.height / h;
  const W = m.width, H = m.height, d = m.data;
  if (sx > 1.5 || sy > 1.5) {
    // downsampling: area average
    for (let y = 0; y < h; y++) {
      const ya = Math.floor(y * sy), yb = Math.max(ya + 1, Math.floor((y + 1) * sy));
      for (let x = 0; x < w; x++) {
        const xa = Math.floor(x * sx), xb = Math.max(xa + 1, Math.floor((x + 1) * sx));
        let s = 0, n = 0;
        for (let yy = ya; yy < Math.min(H, yb); yy++)
          for (let xx = xa; xx < Math.min(W, xb); xx++) {
            s += d[yy * W + xx];
            n++;
          }
        out.data[y * w + x] = n ? Math.round(s / n) : 0;
      }
    }
    return out;
  }
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(H - 1, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(W - 1, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), tx = fx - x0;
      const a = d[y0 * W + x0] * (1 - tx) + d[y0 * W + x1] * tx;
      const b = d[y1 * W + x0] * (1 - tx) + d[y1 * W + x1] * tx;
      out.data[y * w + x] = Math.round(a * (1 - ty) + b * ty);
    }
  }
  return out;
}

/** Copies a sub-rectangle (clamped) into a new mask, padding with zeros outside. */
export function cropMask(m: Mask, r: Rect): Mask {
  const w = r.x1 - r.x0, h = r.y1 - r.y0;
  const out = createMask(w, h);
  for (let y = 0; y < h; y++) {
    const sy = r.y0 + y;
    if (sy < 0 || sy >= m.height) continue;
    for (let x = 0; x < w; x++) {
      const sx = r.x0 + x;
      if (sx < 0 || sx >= m.width) continue;
      out.data[y * w + x] = m.data[sy * m.width + sx];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Contours (marching squares) for marching ants
// ---------------------------------------------------------------------------

/**
 * Traces iso-contours (level 127.5) of the mask as closed rings in pixel coordinates
 * (pixel (x,y) centre = x+0.5, y+0.5). Rings are simplified with tolerance `simplify` px.
 */
export function traceContours(m: Mask, simplify = 0.4): Pt[][] {
  const { width: W, height: H, data } = m;
  const stride = W + 2;
  const val = (i: number, j: number) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : data[j * W + i]);
  const LV = 127.5;
  const keyH = (i: number, j: number) => ((j + 1) * stride + (i + 1)) * 2;
  const keyV = (i: number, j: number) => ((j + 1) * stride + (i + 1)) * 2 + 1;
  const adj = new Map<number, number[]>();
  const pos = new Map<number, Pt>();
  const link = (a: number, b: number) => {
    let la = adj.get(a);
    if (!la) adj.set(a, (la = []));
    la.push(b);
    let lb = adj.get(b);
    if (!lb) adj.set(b, (lb = []));
    lb.push(a);
  };
  const edgePoint = (key: number, i: number, j: number, vertical: boolean) => {
    if (pos.has(key)) return;
    const va = val(i, j);
    const vb = vertical ? val(i, j + 1) : val(i + 1, j);
    const t = vb === va ? 0.5 : Math.max(0, Math.min(1, (LV - va) / (vb - va)));
    pos.set(key, vertical ? [i + 0.5, j + 0.5 + t] : [i + 0.5 + t, j + 0.5]);
  };

  for (let j = -1; j < H; j++) {
    for (let i = -1; i < W; i++) {
      const tl = val(i, j) > LV ? 1 : 0;
      const tr = val(i + 1, j) > LV ? 1 : 0;
      const br = val(i + 1, j + 1) > LV ? 1 : 0;
      const bl = val(i, j + 1) > LV ? 1 : 0;
      const c = tl * 8 + tr * 4 + br * 2 + bl;
      if (c === 0 || c === 15) continue;
      const T = keyH(i, j), B = keyH(i, j + 1), L = keyV(i, j), R = keyV(i + 1, j);
      const seg = (a: number, b: number) => link(a, b);
      switch (c) {
        case 1: case 14: seg(L, B); break;
        case 2: case 13: seg(B, R); break;
        case 3: case 12: seg(L, R); break;
        case 4: case 11: seg(T, R); break;
        case 6: case 9: seg(T, B); break;
        case 7: case 8: seg(L, T); break;
        case 5: {
          const centre = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4 > LV;
          if (centre) { seg(L, T); seg(B, R); } else { seg(T, R); seg(L, B); }
          break;
        }
        case 10: {
          const centre = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4 > LV;
          if (centre) { seg(T, R); seg(L, B); } else { seg(L, T); seg(B, R); }
          break;
        }
      }
      if (c === 1 || c === 14 || c === 3 || c === 12 || c === 7 || c === 8 || c === 5 || c === 10) edgePoint(L, i, j, true);
      if (c === 2 || c === 13 || c === 3 || c === 12 || c === 4 || c === 11 || c === 5 || c === 10) edgePoint(R, i + 1, j, true);
      if (c === 4 || c === 11 || c === 6 || c === 9 || c === 7 || c === 8 || c === 5 || c === 10) edgePoint(T, i, j, false);
      if (c === 1 || c === 14 || c === 2 || c === 13 || c === 6 || c === 9 || c === 5 || c === 10) edgePoint(B, i, j + 1, false);
    }
  }

  const visited = new Set<number>();
  const rings: Pt[][] = [];
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const ring: Pt[] = [];
    let prev = -1;
    let cur = start;
    for (let guard = 0; guard < 10_000_000; guard++) {
      visited.add(cur);
      ring.push(pos.get(cur)!);
      const nb = adj.get(cur)!;
      let next = nb[0] !== prev ? nb[0] : nb[1];
      if (nb.length > 2) {
        // shouldn't happen; pick any unvisited neighbour
        next = nb.find((k) => k !== prev && !visited.has(k)) ?? start;
      }
      if (next === undefined || next === start || visited.has(next)) break;
      prev = cur;
      cur = next;
    }
    if (ring.length >= 3) rings.push(simplify > 0 ? simplifyRing(ring, simplify) : ring);
  }
  return rings;
}

/** Ramer–Douglas–Peucker on a closed ring. */
export function simplifyRing(ring: Pt[], eps: number): Pt[] {
  if (ring.length <= 8) return ring;
  // split the ring at the point farthest from ring[0]
  let far = 0, fd = -1;
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i][0] - ring[0][0], dy = ring[i][1] - ring[0][1];
    const d = dx * dx + dy * dy;
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const a = rdp(ring.slice(0, far + 1), eps);
  const b = rdp([...ring.slice(far), ring[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function rdp(pts: Pt[], eps: number): Pt[] {
  const n = pts.length;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  const e2 = eps * eps;
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const [ax, ay] = pts[s];
    const [bx, by] = pts[e];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let best = -1, bd = e2;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      let d: number;
      if (len2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const cr = (px - ax) * dy - (py - ay) * dx;
        d = (cr * cr) / len2;
      }
      if (d > bd) {
        bd = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([s, best], [best, e]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}
