/**
 * The coverage + lift map a piece's cast shadow is made with (shaders/shadow.ts u_cov). Pure, no GL.
 *
 * The lift field (build/rasterize.ts fields A) means something on the paper only: beyond the outline it holds whatever the formula
 * gives there, often the full height, and a shadow that reads it there is thrown as if the whole piece stood that high. Here the
 * paper's own edge height is carried outwards instead, so a ray that comes in from beside the piece meets the edge where it is.
 */

/**
 * Texels per cell of the coarse grid the lift is worked out on (it changes over millimetres). The shader reads the lift at mip level 2,
 * where one texel is one such cell, so every texel of a cell simply gets the cell's value.
 */
const CELL = 4;

/** What the map of a piece is made for: the empty border around it, wide enough for the penumbra of a piece ~40 mm up, and over how many texels its paper bends. */
export const shadowSize = (paper: { stiffness: number }, pxPerMm: number, buildScale: number): [pad: number, bend: number] => [Math.min(320, Math.ceil(12 * pxPerMm)), (2.4 + 4 * paper.stiffness) * pxPerMm * buildScale];

/**
 * The map before it is laid out: a hundredth of its size, and all of the reckoning. The piece workers make it with the piece
 * (BuiltPiece.shade), so that the page only copies rows (layMap).
 */
export interface PackedMap {
  /** Padding and bending length it was made for. */
  pad: number;
  bend: number;
  /** The lift, one byte per cell of the coarse grid; null: the paper lies flat. */
  lift: Uint8Array | null;
  /** The largest lift on the paper (0..1). */
  liftTop: number;
  /** The coverage, row by row of the piece: how many whole runs, from and to of each, how many texels on an edge, place and value of each. */
  runs: Uint16Array;
}

/**
 * `fields`: the piece's w x h RGBA field (R signed distance in texels, A lift 0..1). `bend`: the length (texels) over which this
 * paper bends, a loose edge does not rise more sharply. Returns RG8 of (w + 2 pad) x (h + 2 pad): R coverage, G lift; and the
 * largest lift on the paper (0..1).
 */
export function shadowMap(fields: Float32Array, w: number, h: number, pad: number, bend: number): { data: Uint8Array; liftTop: number } {
  const m = packMap(fields, w, h, pad, bend);
  return { data: layMap(m, w, h), liftTop: m.liftTop };
}

export function packMap(fields: Float32Array, w: number, h: number, pad: number, bend: number): PackedMap {
  return { pad, bend, runs: runsOf(fields, w, h), ...liftOf(fields, w, h, pad, bend) };
}

function runsOf(fields: Float32Array, w: number, h: number): Uint16Array {
  let out = new Uint16Array(16 * h + 4 * w + 64), n = 0;
  const part = new Uint16Array(2 * w);
  for (let y = 0, i = 0; y < h; y++) {
    // (a row is never longer than this, whatever is in it)
    if (n + 4 * w + 4 > out.length) { const more = new Uint16Array(2 * out.length + 4 * w + 4); more.set(out); out = more; }
    const at = n++;
    let whole = 0, parts = 0, from = -1;
    for (let x = 0; x < w; x++, i += 4) {
      const d = fields[i] + 0.5;
      if (d >= 1) { if (from < 0) from = x; continue; }
      if (from >= 0) { out[n++] = from; out[n++] = x; whole++; from = -1; }
      if (d > 0) { part[parts++] = x; part[parts++] = (d * 255) | 0; }
    }
    if (from >= 0) { out[n++] = from; out[n++] = w; whole++; }
    out[at] = whole;
    out[n++] = parts / 2;
    for (let k = 0; k < parts; k++) out[n++] = part[k];
  }
  return out.slice(0, n);
}

function liftOf(fields: Float32Array, w: number, h: number, pad: number, bend: number): Pick<PackedMap, 'lift' | 'liftTop'> {
  const gw = Math.ceil((w + 2 * pad) / CELL), gh = Math.ceil((h + 2 * pad) / CELL);
  const v = new Float32Array(gw * gh), c = new Float32Array(gw * gh); // sums of lift, and of paper (every other texel is enough)
  let any = false;
  for (let y = 0; y < h; y += 2) {
    const row = ((y + pad) >> 2) * gw;
    for (let x = 0, i = y * w * 4; x < w; x += 2, i += 8) {
      if (fields[i] <= 0) continue;
      const k = row + ((x + pad) >> 2), l = fields[i + 3];
      c[k] += 0.25;
      if (l > 0) { v[k] += 0.25 * (l > 1 ? 1 : l); any = true; }
    }
  }
  if (!any) return { lift: null, liftTop: 0 };
  // a mean over the bending length, of the paper only (wider would press the corners flat)
  const r = Math.max(1, Math.round((0.35 * bend) / CELL));
  for (let n = 0; n < 2; n++) { blur(v, gw, gh, r); blur(c, gw, gh, r); }
  const all = carryOut(v, c, gw, gh), lift = new Uint8Array(all.length);
  let liftTop = 0;
  for (let k = 0; k < all.length; k++) {
    if (c[k] > 0 && all[k] > liftTop) liftTop = all[k];
    lift[k] = 255 * all[k] + 0.5;
  }
  return { lift, liftTop };
}

/** The map itself, for a piece of w x h texels: every texel of a cell gets the lift of the cell. */
export function layMap(m: PackedMap, w: number, h: number): Uint8Array {
  const { pad, lift, runs } = m, W = w + 2 * pad, H = h + 2 * pad, gw = Math.ceil(W / CELL);
  const data = new Uint8Array(W * H * 2);
  // (a row with no paper in it, and one all paper)
  const none = new Uint8Array(W * 2), whole = new Uint8Array(W * 2);
  for (let x = 0; x < W; x++) whole[2 * x] = 255;
  for (let y = 0, n = 0; y < H; y++) {
    const o = y * W * 2;
    if (lift) {
      if (y % CELL === 0) for (let x = 0, row = (y >> 2) * gw; x < W; x++) none[2 * x + 1] = whole[2 * x + 1] = lift[row + (x >> 2)];
      data.set(none, o);
    }
    if (y < pad || y >= pad + h) continue;
    for (let k = runs[n++]; k > 0; k--, n += 2) {
      const from = 2 * (pad + runs[n]), to = 2 * (pad + runs[n + 1]);
      data.set(whole.subarray(from, to), o + from);
    }
    for (let k = runs[n++]; k > 0; k--, n += 2) data[o + 2 * (pad + runs[n])] = runs[n + 1];
  }
  return data;
}

/** v / c where there is paper, and carried outwards from it: averages from ever coarser grids the further out (pull-push). */
function carryOut(v0: Float32Array, c0: Float32Array, w: number, h: number): Float32Array {
  const levels: { v: Float32Array; c: Float32Array; w: number; h: number }[] = [];
  let v = v0, c = c0.slice();
  for (;;) {
    // (a cell with a little paper in it is as good as a full one)
    for (let k = 0; k < c.length; k++) if (c[k] > 0.5) { v[k] /= c[k]; c[k] = 1; }
    levels.push({ v, c, w, h });
    if (w === 1 && h === 1) break;
    const pw = w, ph = h, pv = v, pc = c;
    w = Math.ceil(w / 2); h = Math.ceil(h / 2);
    v = new Float32Array(w * h); c = new Float32Array(w * h);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const k = (y >> 1) * w + (x >> 1), q = y * pw + x; v[k] += pv[q]; c[k] += pc[q]; }
  }
  for (let n = levels.length - 1; n >= 0; n--) {
    const a = levels[n], up = levels[n + 1];
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const k = y * a.w + x;
        if (a.c[k] === 1) continue;
        if (up) a.v[k] += (1 - a.c[k]) * bilinear(up.v, up.w, up.h, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5);
        else a.v[k] = a.c[k] > 0 ? a.v[k] / a.c[k] : 0;
      }
  }
  return v0;
}

function bilinear(a: Float32Array, w: number, h: number, x: number, y: number): number {
  x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y));
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const i1 = Math.min(w - 1, i + 1), j0 = j * w, j1 = Math.min(h - 1, j + 1) * w;
  return (a[j0 + i] * (1 - fx) + a[j0 + i1] * fx) * (1 - fy) + (a[j1 + i] * (1 - fx) + a[j1 + i1] * fx) * fy;
}

/** Box mean of 2 r + 1 cells each way; nothing beyond the grid. */
function blur(a: Float32Array, w: number, h: number, r: number): void {
  const t = new Float32Array(Math.max(w, h)), n = 1 / (2 * r + 1);
  const run = (at: number, step: number, len: number): void => {
    let s = 0;
    for (let i = 0; i < len; i++) t[i] = a[at + i * step];
    for (let i = 0; i < Math.min(r, len); i++) s += t[i];
    for (let i = 0; i < len; i++) {
      if (i + r < len) s += t[i + r];
      if (i - r - 1 >= 0) s -= t[i - r - 1];
      a[at + i * step] = Math.max(0, s) * n;
    }
  };
  for (let y = 0; y < h; y++) run(y * w, 1, w);
  for (let x = 0; x < w; x++) run(x, w, h);
}
