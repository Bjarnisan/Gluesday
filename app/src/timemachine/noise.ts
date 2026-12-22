/** EXPERIMENT (time machine): tiny seeded noise helpers. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise 0..1 over a w x h field with cells of `cell` px. */
export function noiseField(w: number, h: number, cell: number, seed: number): Float32Array {
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const r = mulberry(seed);
  const g = Float32Array.from({ length: gw * gh }, r);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
      const o = iy * gw + ix;
      const a = g[o] + (g[o + 1] - g[o]) * sx;
      const b = g[o + gw] + (g[o + gw + 1] - g[o + gw]) * sx;
      out[y * w + x] = a + (b - a) * sy;
    }
  }
  return out;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
