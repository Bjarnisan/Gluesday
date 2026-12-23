/**
 * The clouds in a sheet of paper, drawn once for Standard and 3D paper: the same lumps, in the same places, as strong. Going from one view to the
 * other must not look like changing paper. How strong and how large they are for this sheet: nature.ts.
 *
 * Measured on the coloured paper of references/08 kids-cutout-collage-flowers, per octave against that of 1.3 to 2.7 mm (blue, red, two greens):
 * 0.7-1.3 mm 0.80, 2.7-5.4 mm 0.79, 5.4-11 mm 0.58, and next to no direction. This field with its two taps: 0.84, 0.79, 0.57.
 */
import type { SheetNature } from './nature';
import { dyeSplit } from './nature';

type Linear = readonly [number, number, number];

/** Of the field (0..1, middle 0.5): its strength per share of model/pulp.ts, and its largest cell against the size of a floc. */
export const FLOC_SUM = 6.2, FLOC_CELL = 1.25;
/** White paper shows less of it: it has no dye to be uneven, and must look clean. */
const WHITE = 0.7;
/** The tile is this many times as long as its largest cell. */
export const FLOC_TILE = 8;

/** Cells across the tile, where it starts, how strong; turned: on a lattice at 45 degrees, which closes on itself too, so there are no rows and columns. */
const OCTAVES: readonly { x: number; y: number; at: number; weight: number; turned?: boolean }[] = [
  { x: 10, y: 11, at: 0, weight: 0.45 }, { x: 14, y: 14, at: 23, weight: 0.9, turned: true }, { x: 38, y: 42, at: 46, weight: 0.8 },
  { x: 54, y: 54, at: 69, weight: 0.6, turned: true }, { x: 145, y: 160, at: 92, weight: 0.4 },
];
/** Slight bends make the lumps irregular: cells across the tile, where the two parts start, how far in cells. */
const BENDS = [[64, 0, 7, 0.5], [16, 2, 4, 0.45], [5, 9, 13, 0.3]] as const;
/** Standard deviation of the field: 0.18. */
const GAIN = 0.6;

const g = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/** For the bake shader (render/shaders/finish.ts), after its pnoiseA: the field at t, 0..1 of the tile. The same as flocField below. */
export const FLOC_BAKE_GLSL = /* glsl */ `
  float flocBake(vec2 t) {
    vec2 w = t;
    ${BENDS.map(([n, a, b, k]) => `w += (vec2(pnoiseA(t * ${g(n)} + ${g(a)}, vec2(${g(n)})), pnoiseA(t * ${g(n)} + ${g(b)}, vec2(${g(n)}))) - 0.5) * ${g(k)} / ${g(n)};`).join('\n    ')}
    vec2 r = vec2(w.x + w.y, w.y - w.x);
    float f = ${OCTAVES.map((o) => `(pnoiseA(${o.turned ? 'r' : 'w'} * vec2(${g(o.x)}, ${g(o.y)}) + ${g(o.at)}, vec2(${g(o.x)}, ${g(o.y)})) - 0.5) * ${g(o.weight)}`).join('\n            + ')};
    return clamp(0.5 + f * ${g(GAIN)}, 0.0, 1.0);
  }`;

function hash(x: number, y: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) * 2.3283064e-10;
}

/** pnoiseA of the bake shader, its lattice looked up. */
function noise(w: number, h: number): (x: number, y: number) => number {
  const t = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t[j * w + i] = hash(i + 1048576, j + 1048576);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const i0 = ((i % w) + w) % w, j0 = ((j % h) + h) % h, i1 = i0 + 1 === w ? 0 : i0 + 1, j1 = j0 + 1 === h ? 0 : j0 + 1;
    const a = t[j0 * w + i0], b = t[j0 * w + i1], c = t[j1 * w + i0], d = t[j1 * w + i1];
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
}

/** The tile, n x n, 0..1. */
export function flocField(n: number): Float32Array {
  const out = new Float32Array(n * n);
  const bend = BENDS.map(([c, a, b, k]) => ({ c, a, b, k: k / c, at: noise(c, c) })), oct = OCTAVES.map((o) => ({ ...o, of: noise(o.x, o.y) }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n, y = (j + 0.5) / n;
    let wx = x, wy = y, f = 0;
    for (const b of bend) {
      wx += (b.at(x * b.c + b.a, y * b.c + b.a) - 0.5) * b.k;
      wy += (b.at(x * b.c + b.b, y * b.c + b.b) - 0.5) * b.k;
    }
    for (const o of oct) f += (o.of((o.turned ? wx + wy : wx) * o.x + o.at, (o.turned ? wy - wx : wy) * o.y + o.at) - 0.5) * o.weight;
    out[j * n + i] = Math.min(1, Math.max(0, 0.5 + f * GAIN));
  }
  return out;
}

/**
 * For both views. q: mm on the sheet, x along the grain, y to the right of it. Two taps, the second smaller and well turned, so the tiles never line up;
 * both wander a millimetre or so, so that neither repeats (slowly: a quick bend shears the lumps into streaks). As lumpy everywhere it would look printed.
 */
export const FLOC_GLSL = /* glsl */ `
const mat2 FLOC_TURN = mat2(0.8, 0.6, -0.6, 0.8);
const float FLOC_SECOND = 0.61;
vec2 flocWander(vec2 q) {
  return 1.2 * vec2(sin(0.093 * q.x + 1.3 * sin(0.071 * q.y + 0.4) + 1.0) + 0.6 * sin(0.171 * q.y - 0.119 * q.x + 2.2),
                    sin(0.087 * q.y + 1.2 * sin(0.079 * q.x + 2.0) + 4.0) + 0.6 * sin(0.163 * q.x + 0.131 * q.y + 0.7));
}
vec2 flocTap1(vec2 q, vec2 w, float tile) { return (q + w) / tile; }
vec2 flocTap2(vec2 q, vec2 w, float tile) { return (FLOC_TURN * q - w.yx) / (tile * FLOC_SECOND) + vec2(0.43, 0.19); }
float flocMix(float a, float b, vec2 q) {
  float place = sin(0.21 * q.x + 1.7 * sin(0.11 * q.y + 1.0)) * sin(0.19 * q.y + 1.5 * sin(0.13 * q.x + 3.0));
  return 0.5 + ((a - 0.5) * 0.62 + (b - 0.5) * 0.38) * 1.375 * (1.0 + 0.25 * place);
}
/** Kubelka-Munk: reflectance after scaling the sheet's K/S by k (more dye / fibre per area). Stable form. */
vec3 kmScale(vec3 R, float k) {
  R = clamp(R, 1e-3, 0.999);
  vec3 ks = (1.0 - R) * (1.0 - R) / (2.0 * R) * k;
  return 1.0 / (1.0 + ks + sqrt(ks * ks + 2.0 * ks));
}
`;

/**
 * What the field does to the colour, for (field - 0.5) * 2: col = kmScale(col, exp(f * dye)) * (1 + f * light). Where there is more fibre a dyed sheet is
 * darker, most of it in the dye (dyeSplit); a white one is lighter. dyed: 0 white .. 1. k: FLOC_SUM * SheetNature.share.
 */
export function flocAmounts(k: number, colour: Linear, dyed: number): { light: number; dye: number } {
  if (!(dyed > 0)) return { light: WHITE * k, dye: 0 };
  const s = dyeSplit(colour);
  return { light: -k * (WHITE * (1 - dyed) + dyed * s.plain), dye: k * dyed * s.dye };
}

export const flocTileMm = (nature: SheetNature | undefined, formMm: number): number => FLOC_TILE * (nature ? FLOC_CELL * nature.mm : formMm);