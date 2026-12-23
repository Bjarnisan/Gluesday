/**
 * Papers whose own structure is what one knows them by: the strands of washi, the ridges of crepe, the flecks of recycled paper. Each has a tile
 * of its own instead of the shared one; Standard and 3D paper draw the same tile, at the same size in mm. Pure, seeded, made when the paper is
 * first drawn. x = along the grain (crepe: along the ridges).
 */
import type { PaperTypeId } from '../../model/types';
import { addNoise, blur, mulberry32, packRelief, packScalar } from './noise';

export interface PaperTile {
  /** What the tile is wide, mm. */
  mm: number;
  n: number;
  /** Height, mean 0, SD 1. */
  h: Float32Array;
  /** Paler and darker than the sheet, 0..1: strands, ridge tops and troughs, flecks. */
  pale: Float32Array;
  dark: Float32Array;
  /** Means of the two: the sheet as a whole keeps its colour. */
  paleMean: number;
  darkMean: number;
}

type Rnd = () => number;
const between = (r: Rnd, a: number, b: number): number => a + (b - a) * r();
const gauss = (r: Rnd): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());

interface Strands {
  count: number;
  /** All in px. */
  len: [number, number];
  radius: [number, number];
  alpha: [number, number];
  /** Spread of the direction round the grain, rad, and how much one turns over its length. */
  spread: number;
  curl: number;
}

/** Long fibres, each with its own width, strength and wandering course; thinner towards its ends. */
function strands(out: Float32Array, n: number, o: Strands, r: Rnd): void {
  const m = n - 1;
  // (they lie in loose bunches)
  const knots = Array.from({ length: 12 }, () => [r() * n, r() * n]);
  for (let i = 0; i < o.count; i++) {
    let x = r() * n, y = r() * n, a = gauss(r) * o.spread;
    if (r() < 0.55) [x, y] = [knots[i % 12][0] + gauss(r) * 0.09 * n, knots[i % 12][1] + gauss(r) * 0.05 * n];
    const len = between(r, ...o.len) * (0.4 + 0.6 * r()), rad = o.radius[0] + (o.radius[1] - o.radius[0]) * r() * r(), al = between(r, ...o.alpha);
    const steps = Math.ceil(len);
    const mean = a;
    let bend = (gauss(r) * o.curl) / len, turnAt = steps * between(r, 0.1, 0.4);
    for (let s = 0; s < steps; s++) {
      // (and wander, but keep to their way)
      if (s > turnAt) {
        bend = (gauss(r) * o.curl * 1.6 - 0.9 * (a - mean)) / len;
        turnAt = s + steps * between(r, 0.12, 0.35);
      }
      a += bend;
      x += Math.cos(a);
      y += Math.sin(a);
      const t = Math.min(1, (4 * Math.min(s, steps - s)) / steps), w = rad * (0.45 + 0.55 * t), R = Math.ceil(w + 0.7);
      const cx = Math.round(x), cy = Math.round(y);
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const c = Math.min(1, Math.max(0, w + 0.5 - Math.hypot(cx + dx - x, cy + dy - y))) * al * (0.35 + 0.65 * t);
          const p = ((cy + dy) & m) * n + ((cx + dx) & m);
          if (c > out[p]) out[p] = c;
        }
      }
    }
  }
}

/** Bits of other paper in the pulp: longish, with a ragged outline. Radii in px. */
function flecks(out: Float32Array, n: number, count: number, radius: [number, number], alpha: [number, number], r: Rnd): void {
  const m = n - 1;
  for (let i = 0; i < count; i++) {
    const x = r() * n, y = r() * n, a = r() * Math.PI, rad = radius[0] + (radius[1] - radius[0]) * r() * r(), k = between(r, 0.35, 0.95), al = between(r, ...alpha);
    const w = [gauss(r) * 0.14, gauss(r) * 0.12, gauss(r) * 0.08], f = [r() * 6.28, r() * 6.28, r() * 6.28], R = Math.ceil(rad * 1.5) + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const u = dx * Math.cos(a) + dy * Math.sin(a), v = (dy * Math.cos(a) - dx * Math.sin(a)) / k, q = Math.atan2(v, u);
        const edge = rad * (1 + w[0] * Math.cos(2 * q + f[0]) + w[1] * Math.cos(3 * q + f[1]) + w[2] * Math.cos(5 * q + f[2]));
        const c = Math.min(1, Math.max(0, (edge - Math.hypot(u, v)) * k + 0.5)) * al;
        const p = ((Math.round(y) + dy) & m) * n + ((Math.round(x) + dx) & m);
        if (c > out[p]) out[p] = c;
      }
    }
  }
}

function unit(h: Float32Array): Float32Array {
  let s = 0, q = 0;
  for (const v of h) s += v;
  s /= h.length;
  for (const v of h) q += (v - s) ** 2;
  const k = 1 / (Math.sqrt(q / h.length) || 1);
  return h.map((v) => (v - s) * k);
}
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Fields = Pick<PaperTile, 'h' | 'pale' | 'dark'>;
const field = (n: number): Float32Array => new Float32Array(n * n);

/** Unryu washi: long strands of mulberry bark that curl over a thin, soft sheet (references/14 washi__unryu-heavy-scan, washi__white-green-fibres-crinkle-scan). */
function washi(n: number, px: number): Fields {
  const r = mulberry32(71), h = field(n), pale = field(n), dark = field(n);
  const long = { len: [7 * px, 30 * px] as [number, number], spread: 0.42, curl: 2.2 };
  strands(dark, n, { ...long, count: 170, radius: [0.03 * px, 0.11 * px], alpha: [0.15, 0.55] }, r);
  strands(dark, n, { count: 8, len: [4 * px, 11 * px], radius: [0.06 * px, 0.13 * px], alpha: [0.7, 1], spread: 0.9, curl: 2.4 }, r);
  strands(pale, n, { ...long, count: 170, radius: [0.03 * px, 0.13 * px], alpha: [0.2, 0.9] }, r);
  // the ground: finer fibres, hardly to be seen one by one
  strands(dark, n, { count: 1300, len: [3 * px, 12 * px], radius: [0.3, 0.8], alpha: [0.1, 0.42], spread: 0.7, curl: 1.2 }, r);
  strands(pale, n, { count: 1000, len: [3 * px, 12 * px], radius: [0.3, 0.8], alpha: [0.1, 0.45], spread: 0.7, curl: 1.2 }, r);
  // it dries into small soft wrinkles, longer along the grain
  addNoise(h, n, 22, 42, 1, r);
  addNoise(h, n, 48, 90, 0.5, r);
  addNoise(h, n, 110, 170, 0.25, r);
  const base = unit(h);
  for (let i = 0; i < base.length; i++) base[i] += 1.5 * Math.max(pale[i], dark[i]);
  return { h: base, pale, dark };
}

/**
 * Crepe: scraped off the drying drum in small sharp folds, close and nearly parallel, that run into each other (references/14
 * crepe__orange-crepe-flat, crepe__yellow-blue-crepe-sheets). A fold is a thin groove with one steep and one gentle side.
 */
function crepe(n: number, px: number): Fields {
  const r = mulberry32(83), h = field(n), wave = field(n), pale = field(n), dark = field(n), m = n - 1;
  const rows = Math.round(n / px / CREPE_PITCH), pitch = n / rows, steep = 0.045 * px, gentle = 0.5 * pitch, line = 0.034 * px;
  // the folds do not run straight, and neighbours bend together
  addNoise(wave, n, 5, 9, 1, r);
  addNoise(wave, n, 13, 26, 0.4, r);
  const up = Math.ceil(steep * 5), down = Math.ceil(gentle * 2.6);
  const fold = (at: number, k: number): void => {
    // (one line right across the tile: how far it strays and how deep it is change as it goes)
    const waves = (fs: readonly number[]): ((x: number) => number) => {
      const w = fs.map((f) => [Math.round(f * between(r, 0.7, 1.4)), r() * 6.2831853, gauss(r) / Math.sqrt(fs.length)]);
      return (x) => w.reduce((s, [f, p, a]) => s + a * Math.sin((6.2831853 * f * x) / n + p), 0);
    };
    const stray = waves([2, 5, 9, 13]), depth = waves([4, 7, 12, 18]), kink = waves([31, 47, 70]);
    for (let x = 0; x < n; x++) {
      const y = at + pitch * (0.27 * stray(x) + 0.03 * kink(x)) + 0.45 * px * wave[(Math.round(at) & m) * n + x], d = k * smooth(-2.4, 0.6, depth(x));
      if (d < 0.02) continue;
      const y0 = Math.floor(y);
      for (let i = -up; i <= down; i++) {
        const v = y0 + i - y, p = ((y0 + i) & m) * n + x;
        h[p] -= d * (v < 0 ? Math.exp(v / steep) : Math.exp(-v / gentle));
        if (v > 3 * line) continue;
        dark[p] = Math.max(dark[p], d * Math.exp(-((v / line) ** 2)));
        pale[p] = Math.max(pale[p], 0.6 * d * Math.exp(-(((v + 2.4 * steep) / (1.5 * steep)) ** 2)));
      }
    }
  };
  for (let i = 0; i < rows; i++) {
    fold((i + 0.5) * pitch, 1);
    fold((i + between(r, -0.2, 0.2)) * pitch, 0.45);
  }
  return { h: unit(blur(h, n, 1)), pale, dark };
}
/** From one fold to the next, mm. */
const CREPE_PITCH = 0.64;

/** Recycled paper: an even ground with bits of what it was before (references/14 cardboard__chipboard-flecks: about 4 dark and 3 light ones per cm2, 0.3 to 0.6 mm). */
function recycled(n: number, px: number): Fields {
  const r = mulberry32(97), h = field(n), pale = field(n), dark = field(n), cm2 = (n / px / 10) ** 2;
  // (each renderer lays two copies of the tile over each other: a little over half of what is to be seen)
  flecks(dark, n, Math.round(1.9 * cm2), [0.1 * px, 0.27 * px], [0.5, 1], r);
  flecks(dark, n, Math.round(45 * cm2), [0.04 * px, 0.11 * px], [0.3, 0.95], r);
  flecks(pale, n, Math.round(2 * cm2), [0.12 * px, 0.3 * px], [0.4, 0.95], r);
  flecks(pale, n, Math.round(34 * cm2), [0.04 * px, 0.11 * px], [0.35, 0.95], r);
  strands(dark, n, { count: Math.round(1.6 * cm2), len: [0.8 * px, 3 * px], radius: [0.02 * px, 0.045 * px], alpha: [0.3, 0.85], spread: 1.2, curl: 0.9 }, r);
  strands(pale, n, { count: Math.round(5 * cm2), len: [0.8 * px, 3 * px], radius: [0.02 * px, 0.04 * px], alpha: [0.3, 0.8], spread: 1.2, curl: 0.9 }, r);
  addNoise(h, n, 28, 34, 0.7, r);
  addNoise(h, n, 60, 72, 1, r);
  addNoise(h, n, 128, 150, 0.6, r);
  return { h: unit(h), pale, dark };
}

const MAKE: Partial<Record<PaperTypeId, { mm: number; make: (n: number, px: number) => Fields }>> = {
  washi: { mm: 57.6, make: washi },
  crepe: { mm: 38.4, make: crepe },
  recycled: { mm: 38.4, make: recycled },
};
const N = 1024;

const made = new Map<PaperTypeId, PaperTile>();
/** The tile of this paper, or null for a paper that uses the shared ones. */
export function paperTile(id: PaperTypeId): PaperTile | null {
  const k = MAKE[id];
  if (!k) return null;
  let t = made.get(id);
  if (!t) {
    const f = k.make(N, N / k.mm), mean = (a: Float32Array): number => a.reduce((s, v) => s + v, 0) / a.length;
    made.set(id, (t = { mm: k.mm, n: N, ...f, paleMean: mean(f.pale), darkMean: mean(f.dark) }));
  }
  return t;
}

const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** Means of the shared tile, which Standard's shader takes off by itself (render/shaders/paper.ts FIBL_MEAN, FIBD_MEAN). */
const SHARED = [0.058, 0.015];

/**
 * How light a sheet with this tile comes out beside its own colour (linear): the renderers divide by it. `paleK`, `darkK`: how much of the
 * strands shows; `less`: the means that are taken off already.
 */
export function tileTone(id: PaperTypeId, colour: readonly [number, number, number], tint: readonly [number, number, number], paleK: number, darkK: number, less: readonly number[] = SHARED): number {
  const t = paperTile(id);
  if (!t) return 1;
  const L = Math.max(luma(colour), 1e-3), up = Math.min(1, L * 0.55 + 0.45) / L - 1, down = 1 - luma(tint);
  // (two copies over each other, the second at 0.85)
  const both = (m: number): number => 1 - (1 - m) * (1 - 0.85 * m);
  return (1 + up * paleK * (both(t.paleMean) - less[0])) * ((1 - down * darkK * both(t.darkMean)) / (1 - down * darkK * less[1]));
}

const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));

/** As Standard's own paper tile (render/shaders/finish.ts BAKE_FS): R height, G pale, B dark, A cells (none). */
export function standardTile(t: PaperTile): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(t.n * t.n * 4);
  packScalar(t.h, out, 0);
  for (let i = 0; i < t.h.length; i++) {
    out[4 * i + 1] = byte(t.pale[i]);
    out[4 * i + 2] = byte(t.dark[i]);
    out[4 * i + 3] = 128;
  }
  return out;
}

/** As 3D paper's tooth and formation textures (textures.ts). `flocMm`: size of the clouds. */
export function reliefTile(t: PaperTile): Uint8Array<ArrayBuffer> {
  return packRelief(t.h, t.n);
}
export function formTile(t: PaperTile, flocMm: number): Uint8Array<ArrayBuffer> {
  const r = mulberry32(37), out = new Uint8Array(t.n * t.n * 4), f = field(t.n), m = field(t.n), cells = Math.max(3, Math.round(t.mm / flocMm));
  for (const [k, a] of [[1, 1], [2, 0.8], [4, 0.8], [8, 0.8]]) addNoise(f, t.n, cells * k, cells * k, a, r);
  addNoise(m, t.n, 3, 3, 1, r);
  addNoise(m, t.n, 7, 7, 0.7, r);
  packScalar(f, out, 0);
  packScalar(m, out, 3);
  for (let i = 0; i < f.length; i++) {
    out[4 * i + 1] = byte(t.pale[i]);
    out[4 * i + 2] = byte(t.dark[i]);
  }
  return out;
}
