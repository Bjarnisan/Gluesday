/**
 * How high a sheet of crinkled foil stands at a spot, in mm, as each view draws its creases (RND-231). The views know only how steep it is there, which is
 * enough to light its face; its cut edge (foilEdge.ts) has to know where a crease runs out over it.
 * - Photos: the creases of raytrace/matter/body.ts foilSlope, the same sums with the same seeds, as heights. Each fold there is steepest at its line and dies away
 *   to both sides, so its height is a ridge or a groove with a sharp back. The soft turns between the creases are left out, the slow bows are given apart.
 * - 3D paper: the facets of three/material/noise.ts facetHeight, laid as three/material/glsl.ts P_FOIL lays them. (Standard has them in its texture:
 *   render/shaders/piece.ts foilRise.)
 */
import { FACET_CELLS, FOIL_PATCH_MM, facetHeight } from '../three/material/noise';
import { mulberry32 } from '../util/random';

export interface FoilRelief {
  /** Same creases = same string. */
  key: string;
  /** mm over and under the middle of the sheet. */
  height(u: number, v: number): number;
  /** Its slow bows, mm, never below 0. */
  slow(u: number, v: number): number;
}

/** A photo's creases are this much steeper than those of the views one works in (raytrace/materials.ts). */
export const FOIL_CRUMPLE = 1.3;
/** RtPaper.seed of a sheet: where in the fine patterns it lies. */
export const fleckOf = (seed: number): number => ((seed >>> 0) % 9973) / 9973;
const fract = (v: number): number => v - Math.floor(v);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** foilHash of the shaders (FOIL_PATCH_GLSL). */
export function foilHash(x: number, y: number): [number, number] {
  let a = fract(x * 0.1031), b = fract(y * 0.103), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return [fract((a + b) * c), fract((a + c) * b)];
}
/** foilPatch of the shaders: cos, sin and shift of the patch that p (in patches) lies in. */
function foilPatch(px: number, py: number): [number, number, number, number] {
  const ix = Math.floor(px), iy = Math.floor(py);
  let best = 9, cx = ix, cy = iy;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const h = foilHash(ix + x, iy + y), dx = ix + x + h[0] - px, dy = iy + y + h[1] - py, q = dx * dx + dy * dy;
    if (q < best) { best = q; cx = ix + x; cy = iy + y; }
  }
  const a = 6.2831853 * foilHash(cx + 17, cy + 17)[0], s = foilHash(cx + 71, cy + 71);
  return [Math.cos(a), Math.sin(a), s[0], s[1]];
}

// ---- photos ----
const mix32 = (v: number): number => {
  let x = v;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
};
/** vnoise of raytrace/surface.ts for a scene of this seed. */
export function valueNoise(seed: number): (x: number, y: number) => number {
  const at = (x: number, y: number): number => mix32(Math.imul(x, 0x9e3779b1) ^ mix32(y ^ seed)) * 2.3283064365386963e-10;
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, p = f * f * f * (f * (f * 6 - 15) + 10), q = g * g * g * (g * (g * 6 - 15) + 10);
    return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
}
/** `creases` of body.ts as heights, in cells: its slope is this one's, but for the rounding right on the line. */
export function creaseHeight(seed: number): (x: number, y: number) => number {
  // the folds that can reach a cell, eight numbers each: point, direction, length, how it waves, how wide, how high
  const cells = new Map<number, Float64Array>();
  const near = (i: number, j: number): Float64Array => {
    const id = (i + 32768) * 65536 + (j + 32768), known = cells.get(id);
    if (known) return known;
    const out: number[] = [];
    for (let y = j - 2; y <= j + 2; y++) for (let x = i - 2; x <= i + 2; x++) {
      const p = foilHash(x + seed, y + seed), k = foilHash(x + seed + 31, y + seed + 31);
      for (let n = 0; n < 3; n++) {
        const o = seed + 7.7 * (n + 1), q = foilHash(x * 1.3 + o, y * 1.3 + o), g = 6.2831853 * (k[0] + (n + 0.7 * q[0]) / 3);
        const up = (fract(17 * q[1] + 5 * k[1]) > 0.45 ? 1 : -1) * (0.35 + 0.65 * fract(9 * q[0] + 3 * k[1]));
        out.push(x + p[0], y + p[1], Math.cos(g), Math.sin(g), 0.7 + 1.2 * q[1], q[0], 0.4 + q[0], up);
      }
    }
    const made = Float64Array.from(out);
    cells.set(id, made);
    return made;
  };
  return (x, y) => {
    const f = near(Math.floor(x), Math.floor(y));
    let h = 0;
    for (let k = 0; k < f.length; k += 8) {
      const rx = x - f[k], ry = y - f[k + 1];
      if (rx * rx + ry * ry > 3.6) continue;
      const t = (rx * f[k + 2] + ry * f[k + 3]) / f[k + 4];
      if (t <= 0 || t >= 1) continue;
      const across = Math.abs(ry * f[k + 2] - rx * f[k + 3] + 0.1 * Math.sin(6 * t + 6 * f[k + 5]) * t), w = 0.03 + 0.3 * t * f[k + 6];
      h -= f[k + 7] * smooth(0, 0.06, t) * (1 - t) * w * Math.exp(-across / w);
    }
    return h;
  };
}
/** MAT_TURN of body.ts. */
const TURN = [0.8290376, 0.5591929] as const;
/** How much of its small creases a photo shows: all by lamp, MIRROR_CALM by a window (matter/mirror.ts). An edge has one shape in either light. */
const CALM = 0.6;
/** The foil of a photo at world mm, y down. `scene`: RtScene.seed; `fleck`: RtPaper.seed; `slope`: RtPaper.crumple.slope. */
export function photoFoil(scene: number, fleck: number, slope: number): { height(x: number, y: number): number; slow(x: number, y: number): number } {
  const n = valueNoise(scene), big = creaseHeight(3), mid = creaseHeight(57), small = creaseHeight(91), ox = fract(fleck * 7.13) * 97, oy = fract(fleck * 13.7) * 97;
  return {
    height(x, y) {
      const p = x + ox, q = y + oy;
      const bx = p + 0.55 * n(p * 0.5 + 31, q * 0.5 + 31) + 0.12 * n(p * 1.9 + 5, q * 1.9 + 5), by = q + 0.55 * n(p * 0.5 + 87, q * 0.5 + 87) + 0.12 * n(p * 1.9 + 63, q * 1.9 + 63);
      const patch = smooth(0.35, 0.75, n(p * 0.16 + 13, q * 0.16 + 13));
      // (the large creases lie in cells of 8.5 x 6 mm: taken as one of their middle size)
      return slope * (1.35 * 7.1 * big(bx / 8.5, by / 6) + CALM * 3.1 * mid((TURN[0] * bx - TURN[1] * by) / 3.1, (TURN[1] * bx + TURN[0] * by) / 3.1)
        + (patch > 0 ? CALM * 1.3 * 0.5 * patch * small(bx / 1.3, by / 1.3) : 0));
    },
    slow: (x, y) => 0.5 * n((x + ox) * 0.21, (y + oy) * 0.21) + 0.13 * n((x + ox) * 0.6 + 9, (y + oy) * 0.6 + 9),
  };
}

/** The large faces of a piece of foil since Project.foiledAs 3 (raytrace/matter/body.ts foilFaces takes these numbers): smooth, and crumpled hard. */
export const FACES = {
  /** How much larger than before the pattern of its creases lies. */
  wide: [1.9, 1.2],
  /** How much there is of the short folds between the long ones. */
  few: [0.12, 0.55],
  /** How steep all of it is. */
  deep: [0.95, 1.35],
  /** The long sharp folds. */
  fold: 1.35,
} as const;
const between = ([a, b]: readonly [number, number], t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));
/**
 * photoFoil of such a piece, at mm of the piece, y down. `much`: how hard it was crumpled, 0..1. Wider folds of the same slope stand higher: an edge takes no more of them than
 * it took of the narrow ones, so that it wanders and stands up as far as before, with fewer and longer bends.
 */
export function faceFoil(fleck: number, slope: number, much: number): ReturnType<typeof photoFoil> {
  const n = valueNoise(0), big = creaseHeight(3), mid = creaseHeight(57), wide = between(FACES.wide, much), few = between(FACES.few, much), deep = between(FACES.deep, much);
  const ox = fract(fleck * 7.13) * 97, oy = fract(fleck * 13.7) * 97;
  return {
    height(x, y) {
      const p = x / wide + ox, q = y / wide + oy, bx = p + 0.55 * n(p * 0.5 + 31, q * 0.5 + 31), by = q + 0.55 * n(p * 0.5 + 87, q * 0.5 + 87);
      return slope * deep * (FACES.fold * 7.1 * big(bx / 8.5, by / 6) + few * 3.1 * mid((TURN[0] * bx - TURN[1] * by) / 3.1, (TURN[1] * bx + TURN[0] * by) / 3.1));
    },
    slow: (x, y) => 0.63 * n((x / wide + ox) * 0.21, (y / wide + oy) * 0.21),
  };
}

// ---- 3D paper ----
const FACETS = 256;
let facets: { h: Float32Array; k: number } | null = null;
/** The facet field about its mean, and what makes its slope 1 on the whole, per texel. */
function facetField(): { h: Float32Array; k: number } {
  if (facets) return facets;
  const n = FACETS, h = facetHeight(n, FACET_CELLS, mulberry32(67));
  let s = 0, mean = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    mean += h[i] / h.length;
    s += (h[y * n + ((x + 1) % n)] - h[i]) ** 2 + (h[((y + 1) % n) * n + x] - h[i]) ** 2;
  }
  for (let i = 0; i < h.length; i++) h[i] -= mean;
  return (facets = { h, k: 1 / Math.sqrt(s / (2 * h.length)) });
}
let deep = 0;
/** The spread of its height (1 SD) where its slope is 1 on the whole, in tiles: what one unit of the height in facetData is. */
export function facetDeep(): number {
  if (!deep) { const { h, k } = facetField(); deep = (k * Math.sqrt(h.reduce((s, v) => s + v * v, 0) / h.length)) / FACETS; }
  return deep;
}
/** Its height in texels at u, v (in tiles), where its slope is 1 on the whole. */
function facetAt(u: number, v: number): number {
  const { h, k } = facetField(), n = FACETS, x = fract(u) * n - 0.5, y = fract(v) * n - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const at = (a: number, b: number): number => h[((b + n) % n) * n + ((a + n) % n)];
  return k * ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g);
}
/** The facets are a picture of steep sides, not of heights: taken at their word the sheet would stand two thirds of a mm up and down. Its edge takes so much of them. */
export const FACET_SHARE = 0.25;
/** The foil of 3D paper at vPaperMm, mm. `seed`: PaperMaterialOptions.seed; `tile`, `slope`: pCrumple. */
export function facetFoil(seed: number, tile: number, slope: number): (x: number, y: number) => number {
  const r = mulberry32(seed >>> 0), o = [r(), r(), r(), r()];
  return (x, y) => {
    const [c, s, a, b] = foilPatch(x / FOIL_PATCH_MM, y / FOIL_PATCH_MM), p = c * x - s * y + a * tile * 4, q = s * x + c * y + b * tile * 4;
    const one = facetAt(p / tile + o[1], q / tile + o[2]), two = facetAt((0.8 * p - 0.6 * q) / (tile * 1.37) + o[3], (0.6 * p + 0.8 * q) / (tile * 1.37) + o[2]);
    return (slope * tile * (0.8 * one + 0.6 * 1.37 * two)) / FACETS;
  };
}
