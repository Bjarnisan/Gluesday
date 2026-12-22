/** Small deterministic noise and blur helpers shared by the watercolour steps (build/watercolour.ts, build/watercolourPaint.ts). */

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function smooth(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Integer lattice hash -> [0,1). */
export function lattice(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, cell size 1, in [0,1). */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy, seed), b = lattice(ix + 1, iy, seed), c = lattice(ix, iy + 1, seed), e = lattice(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}

/** Box mean of a Float32 plane, radius r, clamped edges, running sums. src and dst may be the same. */
export function boxMean(src: Float32Array, tmp: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s * inv;
      s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  // columns, a row at a time (cache friendly)
  const acc = new Float64Array(w);
  for (let k = -r; k <= r; k++) {
    const row = Math.min(h - 1, Math.max(0, k)) * w;
    for (let x = 0; x < w; x++) acc[x] += tmp[row + x];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w, add = Math.min(h - 1, y + r + 1) * w, sub = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc[x] * inv;
      acc[x] += tmp[add + x] - tmp[sub + x];
    }
  }
}

/**
 * A backrun: a drop of water pushes the pigment outwards and leaves a scalloped edge that is only sharp on some sides. The factor on
 * the paint at (dx, dy) mm from its middle, r = its size in mm.
 */
export function backrun(dx: number, dy: number, r: number, s: number): number {
  const d2 = dx * dx + dy * dy, lim = r * 1.7;
  if (d2 > lim * lim) return 1;
  const d = Math.sqrt(d2) + 1e-6, cx = dx / d, cy = dy / d;
  // its shape is a circle with two, three and five bulges; noise on the lattice, or four of them, would come out square
  const c2 = cx * cx - cy * cy, s2 = 2 * cx * cy, c3 = c2 * cx - s2 * cy, s3 = s2 * cx + c2 * cy, c5 = c3 * c2 - s3 * s2, s5 = s3 * c2 + c3 * s2;
  const bulge = (k: number, c: number, v: number): number => (lattice(k, 1, s) - 0.5) * c + (lattice(k, 2, s) - 0.5) * v;
  const edge = r * (0.92 + 0.26 * bulge(2, c2, s2) + 0.2 * bulge(3, c3, s3) + 0.12 * bulge(5, c5, s5) + 0.4 * Math.abs(valueNoise(cx * 4.5 + 9, cy * 4.5 + 9, s ^ 5) - 0.5) + 0.07 * valueNoise(cx * 13, cy * 13, s ^ 9));
  const e = edge - d; // > 0 inside
  if (e <= 0) return 1;
  const part = smooth(0.25, 0.62, valueNoise(cx * 1.1 + 3, cy * 1.1 + 3, s ^ 77)), out = clamp01(1 - e / (0.8 * r));
  return (1 + (0.66 + 0.24 * out - 1) * smooth(0.2, 3 - 2.3 * part, e)) * (1 + 0.6 * part * Math.exp(-e / 0.2) * smooth(0, 0.08, e));
}

/** The rim where a wash dried: a thin dark line and a broad, faint gathering of pigment behind it. d = mm inside the outline, w = mm. */
export const dryRim = (d: number, w: number): number => 0.8 * Math.exp(-d / w) + 0.18 * Math.exp((-0.22 * d) / w) - 0.05;
