/**
 * Seeded noise. 1D noise along closed rings is PERIODIC in arc length so there is no seam
 * where the ring closes. 2D value noise is used to modulate fields (margins, burn depth...).
 */
import { mulberry32 } from '../util/random';

/** Cubic (Catmull-Rom) interpolation of 4 node values. */
function cr(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Periodic smooth value noise over [0, period): ~[-1, 1], wavelength ~ period / nodes. */
export class LoopNoise {
  private v: Float32Array;
  private n: number;
  constructor(seed: number, readonly period: number, wavelength: number) {
    this.n = Math.max(3, Math.round(period / Math.max(1e-9, wavelength)));
    const r = mulberry32(seed);
    this.v = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) this.v[i] = r() * 2 - 1;
  }
  at(s: number): number {
    const n = this.n;
    let u = (s / this.period) * n;
    u = ((u % n) + n) % n;
    const i = Math.floor(u);
    const t = u - i;
    const v = this.v;
    return cr(v[(i - 1 + n) % n], v[i % n], v[(i + 1) % n], v[(i + 2) % n], t);
  }
}

export interface FbmOptions {
  /** Longest wavelength. */
  wavelength: number;
  /** Shortest wavelength (stops adding octaves below it). */
  minWavelength?: number;
  octaves?: number;
  /** Amplitude exponent: amplitude(lambda) = (lambda / wavelength) ^ hurst. 0.5-1 for natural edges. */
  hurst?: number;
  lacunarity?: number;
}

/**
 * Periodic fractal noise with a power-law spectrum. Output is normalised so the longest
 * octave has amplitude 1 (sum of all octaves can exceed 1 slightly).
 */
export class LoopFbm {
  private layers: { n: LoopNoise; a: number }[] = [];
  readonly norm: number;
  constructor(seed: number, period: number, o: FbmOptions) {
    const lac = o.lacunarity ?? 2.03;
    const H = o.hurst ?? 0.7;
    const maxOct = o.octaves ?? 12;
    const minW = o.minWavelength ?? o.wavelength / Math.pow(lac, maxOct - 1);
    let lambda = o.wavelength;
    let sum = 0;
    for (let k = 0; k < maxOct && lambda >= minW * 0.999; k++) {
      const a = Math.pow(lambda / o.wavelength, H);
      this.layers.push({ n: new LoopNoise((seed + k * 7919) >>> 0, period, lambda), a });
      sum += a * a;
      lambda /= lac;
    }
    this.norm = 1 / Math.sqrt(Math.max(1e-9, sum)) * 1.4;
  }
  at(s: number): number {
    let v = 0;
    for (const l of this.layers) v += l.n.at(s) * l.a;
    return v * this.norm;
  }
}

/** Integer lattice hash -> [0, 1). */
export function hash2(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** 2D value noise in [-1, 1] (quintic fade). Coordinates in lattice units. */
export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}

/** 2D fBm, `wavelength` in coordinate units. Roughly [-1, 1]. */
export function fbm2D(x: number, y: number, seed: number, wavelength: number, octaves = 3, gain = 0.5): number {
  let v = 0, a = 1, f = 1 / wavelength, norm = 0;
  for (let o = 0; o < octaves; o++) {
    v += a * valueNoise2D(x * f + o * 17.3, y * f - o * 9.1, (seed + o * 1013) >>> 0);
    norm += a;
    a *= gain;
    f *= 2.07;
  }
  return v / norm;
}

/** Non-periodic 1D value noise (for open polylines). */
export function noise1D(x: number, seed: number): number {
  const i = Math.floor(x);
  const t = x - i;
  const p0 = hash2(i - 1, 0, seed) * 2 - 1, p1 = hash2(i, 0, seed) * 2 - 1;
  const p2 = hash2(i + 1, 0, seed) * 2 - 1, p3 = hash2(i + 2, 0, seed) * 2 - 1;
  return cr(p0, p1, p2, p3, t);
}
