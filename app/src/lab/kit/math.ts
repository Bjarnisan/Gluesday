/** Small pure helpers for the lab films: timing, easing, seeded noise. No DOM. */
import { mulberry32 } from '../../util/random';

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before `a`, 1 after `b`, linear between. */
export const phase = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
export const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;
export const easeInOut = (x: number): number => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

export type Rand = () => number;
export const rng = (seed: number): Rand => mulberry32(seed);
export const range = (r: Rand, a: number, b: number): number => a + (b - a) * r();
/** Roughly normal, mean 0, deviation 1 (sum of four uniforms). */
export const gauss = (r: Rand): number => (r() + r() + r() + r() - 2) * 1.732;

/** 1D smooth value noise with period `period` (integer), values in -1..1. Same seed, same curve. */
export function noise1(seed: number, period = 64): (x: number) => number {
  const r = rng(seed);
  const v = Array.from({ length: period }, () => r() * 2 - 1);
  return (x: number) => {
    const i = Math.floor(x), f = x - i;
    const a = v[((i % period) + period) % period], b = v[(((i + 1) % period) + period) % period];
    return lerp(a, b, f * f * (3 - 2 * f));
  };
}

/** A tileable grey field `size`x`size`, values 0..1: fractal value noise, `octaves` layers from `cells` cells across. */
export function tileNoise(seed: number, size: number, cells: number, octaves: number): Float32Array {
  const out = new Float32Array(size * size);
  const r = rng(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const g = Float32Array.from({ length: n * n }, () => r());
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      const y0 = iy % n, y1 = (iy + 1) % n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % n, x1 = (ix + 1) % n;
        const top = lerp(g[y0 * n + x0], g[y0 * n + x1], sx), bot = lerp(g[y1 * n + x0], g[y1 * n + x1], sx);
        out[y * size + x] += amp * lerp(top, bot, sy);
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** A closed outline with a hand-made edge: the rectangle w x h (centred on 0) with its sides wobbling by up to `rough` mm. */
export function roughRect(w: number, h: number, rough: number, seed: number, step = 1.5): [number, number][] {
  const n = noise1(seed, 256), fine = noise1(seed + 7, 256);
  const pts: [number, number][] = [];
  const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number, off: number) => {
    const len = Math.hypot(bx - ax, by - ay), k = Math.max(2, Math.ceil(len / step));
    for (let i = 0; i < k; i++) {
      const t = i / k, s = (off + t * len) / 6;
      const d = rough * (0.7 * n(s) + 0.3 * fine(s * 5));
      pts.push([lerp(ax, bx, t) + nx * d, lerp(ay, by, t) + ny * d]);
    }
  };
  const x = w / 2, y = h / 2;
  side(-x, -y, x, -y, 0, -1, 0);
  side(x, -y, x, y, 1, 0, w);
  side(x, y, -x, y, 0, 1, w + h);
  side(-x, y, -x, -y, -1, 0, 2 * w + h);
  return pts;
}

/** Area of a simple polygon (positive when the points run with the y axis down, clockwise on screen). */
export function polygonArea(pts: readonly (readonly [number, number])[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}
