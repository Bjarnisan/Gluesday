/**
 * The surface of paper as what it is: a mat of single fibres, laid one after the other, each bending over those below it. One square tile
 * per mat, that repeats without a seam. Texels: slope x, slope y, tone of the fibre on top, height.
 */
import { mulberry32 } from '../../util/random';

export interface MatSpec {
  /** Of a fibre: mean length, width and thickness, mm. */
  length: number;
  width: number;
  thick: number;
  /** Fibres on top of each other. */
  layers: number;
  /** 0 = every direction alike, 1 = all along the machine. */
  along: number;
  /** Swells broader than this are left out, mm: a smooth sheet has none one could see. */
  swell: number;
  /** 0..1: how far chalk and fines fill the gaps, and how flat the top is pressed. */
  fill: number;
  press: number;
  /** Bundles: fibres clump in the water, and the felt presses the clumps into low short ridges. Length and width, mm; high: their spread, mm; swell: broader than this (mm) they are not. */
  clumps?: { length: number; width: number; high: number; swell: number };
  /** Share of fibres that took up hardly any dye: they stand out pale. */
  pale: number;
  /** How far heights spread (one standard deviation, mm) where two of these mats lie over each other as body.ts lays them. Measured. */
  sd: number;
}
export const MATS: Record<'coarse' | 'fine', MatSpec> = {
  coarse: { length: 1.9, width: 0.027, thick: 0.011, layers: 7, along: 0.25, swell: 0.35, fill: 0.3, press: 0.25, pale: 0.05, sd: 0.0225 },
  fine: { length: 0.9, width: 0.018, thick: 0.007, layers: 7, along: 0.2, swell: 0.15, fill: 0.55, press: 0.5, pale: 0, sd: 0.0122, clumps: { length: 0.2, width: 0.05, high: 0.007, swell: 0.11 } },
};
export const MAT_MM = 10;
/** Slope and height a byte can hold: +-MAT_SLOPE, +-MAT_HEIGHT mm round the mean. */
export const MAT_SLOPE = 4;
export const MAT_HEIGHT = 0.08;

/** Height (mm, mean 0) and tone (-1..1) of an n x n tile. */
export function fibreMat(n: number, s: MatSpec, seed: number): { height: Float32Array; tone: Float32Array } {
  const rnd = mulberry32(seed), k = n / MAT_MM, mask = n - 1;
  const H = new Float32Array(n * n), tone = new Float32Array(n * n);
  const count = Math.round((s.layers * MAT_MM * MAT_MM) / (s.length * s.width));
  const step = 1 / k, zs = new Float32Array(4096), xs = new Float32Array(4096), ys = new Float32Array(4096), dx = new Float32Array(4096), dy = new Float32Array(4096);
  const slack = 0.22 * step; // a fibre bridges a gap rather than follow it down
  for (let f = 0; f < count; f++) {
    const len = s.length * (0.35 + 1.3 * rnd()), wide = s.width * (0.65 + 0.7 * rnd()), m = Math.min(4095, Math.round(len / step));
    let a = 2 * Math.PI * rnd();
    if (rnd() < s.along) a = 0.35 * (rnd() - 0.5) + (rnd() < 0.5 ? 0 : Math.PI);
    let x = rnd() * n, y = rnd() * n, bend = ((rnd() - 0.5) * 1.6) / k;
    const t = 2 * rnd() - 1, own = rnd() < s.pale ? -1 : 0.75 * t;
    for (let i = 0; i <= m; i++) {
      if ((i & 63) === 0) bend = ((rnd() - 0.5) * 2.4) / k;
      a += bend;
      dx[i] = Math.cos(a); dy[i] = Math.sin(a);
      xs[i] = x; ys[i] = y;
      zs[i] = H[(Math.floor(y) & mask) * n + (Math.floor(x) & mask)];
      x += dx[i]; y += dy[i];
    }
    for (let i = 1; i <= m; i++) zs[i] = Math.max(zs[i], zs[i - 1] - slack);
    for (let i = m - 1; i >= 0; i--) zs[i] = Math.max(zs[i], zs[i + 1] - slack);
    const r = 0.5 * wide * k, R = Math.ceil(r);
    for (let i = 0; i <= m; i++) {
      const end = Math.min(1, Math.min(i, m - i) / (3 * r));
      for (let j = -R; j <= R; j++) {
        const q = 1 - (j * j) / (r * r);
        if (q <= 0) continue;
        // half pressed in: later fibres do not pile up to a wall
        const h = zs[i] * 0.985 + s.thick * Math.sqrt(q) * end, at = (Math.floor(ys[i] + j * dx[i]) & mask) * n + (Math.floor(xs[i] - j * dy[i]) & mask);
        if (h > H[at]) { H[at] = h; tone[at] = own; }
      }
    }
  }
  // only what is higher than its neighbourhood counts: the swells of a sheet come from its other layers
  const low = blur(H, n, Math.round(s.swell * k));
  let sd = 0;
  for (let i = 0; i < H.length; i++) { H[i] -= low[i]; sd += H[i] * H[i]; }
  sd = Math.sqrt(sd / H.length);
  const floor = -2 * sd * (1 - s.fill), top = 2.2 * sd * (1 - s.press);
  let mean = 0;
  for (let i = 0; i < H.length; i++) {
    const h = H[i];
    if (h < floor) { H[i] = floor + 0.15 * (h - floor); tone[i] *= 0.4; } else if (h > top) H[i] = top + 0.2 * (h - top);
    mean += H[i];
  }
  mean /= H.length;
  for (let i = 0; i < H.length; i++) H[i] -= mean;
  if (s.clumps && n >= 512) {
    // the same mat once more, coarse and soft, under the fibres
    const c = s.clumps, m = n >> 2, soft = blur(fibreMat(m, { ...s, length: c.length, width: c.width, thick: 0.05, layers: 5, along: 0.35, pale: 0, swell: c.swell, clumps: undefined }, seed + 977).height, m, 1);
    let q = 0;
    for (const v of soft) q += v * v;
    const g = c.high / Math.sqrt(q / soft.length);
    for (let y = 0; y < n; y++) {
      const v = (y + 0.5) / 4 - 0.5, y0 = Math.floor(v), fy = v - y0, a = (y0 & (m - 1)) * m, b = ((y0 + 1) & (m - 1)) * m;
      for (let x = 0; x < n; x++) {
        const u = (x + 0.5) / 4 - 0.5, x0 = Math.floor(u), fx = u - x0, l = x0 & (m - 1), r = (x0 + 1) & (m - 1);
        H[y * n + x] += g * ((soft[a + l] * (1 - fx) + soft[a + r] * fx) * (1 - fy) + (soft[b + l] * (1 - fx) + soft[b + r] * fx) * fy);
      }
    }
  }
  // a wall of a fibre is round, not a step from texel to texel
  const h = new Float32Array(H.length);
  for (let y = 0; y < n; y++) {
    const u = ((y - 1) & mask) * n, c = y * n, d = ((y + 1) & mask) * n;
    for (let x = 0; x < n; x++) {
      const l = (x - 1) & mask, r = (x + 1) & mask;
      h[c + x] = (4 * H[c + x] + 2 * (H[c + l] + H[c + r] + H[u + x] + H[d + x]) + H[u + l] + H[u + r] + H[d + l] + H[d + r]) / 16;
    }
  }
  return { height: h, tone };
}

/** Three box passes, wrapping. */
function blur(a: Float32Array, n: number, r: number): Float32Array {
  let src = a, out = new Float32Array(a.length);
  const w = 2 * r + 1, mask = n - 1;
  for (let pass = 0; pass < 2; pass++) {
    const mid = new Float32Array(a.length);
    for (let y = 0; y < n; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += src[y * n + (x & mask)];
      for (let x = 0; x < n; x++) { mid[y * n + x] = s / w; s += src[y * n + ((x + r + 1) & mask)] - src[y * n + ((x - r) & mask)]; }
    }
    out = new Float32Array(a.length);
    for (let x = 0; x < n; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += mid[(y & mask) * n + x];
      for (let y = 0; y < n; y++) { out[y * n + x] = s / w; s += mid[((y + r + 1) & mask) * n + x] - mid[((y - r) & mask) * n + x]; }
    }
    src = out;
  }
  return out;
}

/** The tile as RGBA8. */
export function matTexels(n: number, s: MatSpec, seed: number): Uint8Array<ArrayBuffer> {
  const { height: H, tone } = fibreMat(n, s, seed), out = new Uint8Array(n * n * 4), mask = n - 1, k = n / MAT_MM / 2;
  const byte = (v: number): number => Math.round(127.5 + 127 * Math.min(1, Math.max(-1, v)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    out[4 * i] = byte(((H[y * n + ((x + 1) & mask)] - H[y * n + ((x - 1) & mask)]) * k) / MAT_SLOPE);
    out[4 * i + 1] = byte(((H[((y + 1) & mask) * n + x] - H[((y - 1) & mask) * n + x]) * k) / MAT_SLOPE);
    out[4 * i + 2] = byte(tone[i]);
    out[4 * i + 3] = byte(H[i] / MAT_HEIGHT);
  }
  return out;
}