/**
 * Wrinkles as folds (CUT-220): a sheet with the mark is drawn from the one large sheet that the Crumple action's own calculation pressed to a ball
 * and smoothed out (raytrace/smoothed.png), every sheet a piece of it, cut at a place of its own and turned its own way. So the folds are one connected
 * net of many sizes and nothing repeats. Standard (render/foldsDraw.ts), 3D paper (three/material) and Ray traced (raytrace/smoothed.ts) read the
 * same place of it. Pure.
 *
 * The slider grows one pattern: its broad bends come first and grow all the way, the sharp folds between them come up later, the cracked print last.
 * From a fifth of the slider the same sheet's folds come up a second time, a quarter turned: it was crushed again the other way, so no part stays smooth.
 * What of the large sheet bends over more than about 2 cm is taken out (a corner of it stands tilted as a whole, which read as a dark patch), and
 * where it is nearly smooth its folds are drawn stronger, so that they lie all over.
 */
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';

/** How steep the sheet is at Wrinkles 100 %, on average (mm per mm). */
export const FOLD_SLOPE = 0.38;
/** How far the edge comes in at most, mm per mm of mean slope above RAG_FROM (sheet/foldRag.ts): 0.9 mm at Wrinkles 100 %, nothing below about 35 %: a gentle wrinkle leaves the cut as it was. */
export const RAG_MM = 4, RAG_FROM = 0.16;
/** Lengths of the large sheet, mm: its side, and the smallest it is made (a small piece was a small ball, with small facets). */
const SIDE_MM = 300, LEAST_MM = 120, ROOM = 1.35;
/** What counts as a broad bend (mm), and how much stronger those are drawn than they are on the large sheet. */
export const BROAD_MM = 9, BROAD_GAIN = 1.8;
/** Over more than this (mm) no part of a sheet leans to one side; and how far apart the four taps that find that lean lie. */
export const SLOW_MM = 16, SLOW_APART_MM = 7;
/** How far a sheet's local folds are evened out: its strength goes as their local mean square to this power, between these. */
export const EVEN_POWER = 0.35, EVEN_LEAST = 0.8, EVEN_MOST = 1.8;

/**
 * The pattern under a spot, the same in Standard and 3D paper (and, in WGSL, in raytrace/smoothed.ts). tex: the large sheet as raytrace/smoothed.ts
 * packs it (red and green: slope in units of its mean; alpha: cracks). local: mm from the middle of the sheet, y down. at: foldsAt. fine: FoldAmount.
 * Returns the slope (in units of FoldAmount.slope, y down) and the cracks.
 */
export const FOLDS_AT_GLSL = /* glsl */ `
vec2 foldSlope(sampler2D tex, vec2 q, float lod) { return (textureLod(tex, q, lod).rg * 255.0 - 128.0) * ${(SLOPE_RANGE / 127).toFixed(6)}; }
vec2 foldSlow(sampler2D tex, vec2 q, float w) {
  float lod = log2(${SLOW_MM.toFixed(1)} * 1024.0 * w), o = ${SLOW_APART_MM.toFixed(1)} * w;
  return 0.25 * (foldSlope(tex, q + vec2(o, 0.4 * o), lod) + foldSlope(tex, q - vec2(o, 0.4 * o), lod) + foldSlope(tex, q + vec2(-0.4 * o, o), lod) + foldSlope(tex, q - vec2(-0.4 * o, o), lod));
}
vec3 foldsUnder(sampler2D tex, vec2 local, vec4 at, float pixMm, float fine) {
  int turn = int(at.z);
  vec2 q = local;
  if ((turn & 1) != 0) q = q.yx;
  if ((turn & 2) != 0) q.x = -q.x;
  if ((turn & 4) != 0) q.y = -q.y;
  q = q * at.w + at.xy;
  // (a sheet larger than the large one goes on as its mirror image)
  bvec2 odd = bvec2((int(floor(q.x)) & 1) != 0, (int(floor(q.y)) & 1) != 0);
  q = fract(q);
  q = mix(q, 1.0 - q, vec2(odd));
  float lod = max(0.0, log2(pixMm * 1024.0 * at.w)), broad = max(lod, log2(${BROAD_MM.toFixed(1)} * 1024.0 * at.w));
  float o = ${(BROAD_MM / 2.6).toFixed(2)} * at.w;
  vec2 soft = 0.25 * (foldSlope(tex, q + vec2(o, 0.4 * o), broad) + foldSlope(tex, q - vec2(o, 0.4 * o), broad) + foldSlope(tex, q + vec2(-0.4 * o, o), broad) + foldSlope(tex, q - vec2(-0.4 * o, o), broad));
  vec2 s = ${BROAD_GAIN.toFixed(2)} * (soft - foldSlow(tex, q, at.w)) + min(fine, 1.0) * (foldSlope(tex, q, lod) - soft);
  float wide = log2(${SLOW_MM.toFixed(1)} * 1024.0 * at.w), much = textureLod(tex, q, wide).b * ${MOMENT_RANGE.toFixed(1)};
  float again = max(0.0, fine - 1.0), crack = textureLod(tex, q, lod).a;
  if (again > 0.0) {
    vec2 r = vec2(1.0 - q.y, q.x);
    vec2 g = foldSlope(tex, r, lod) - foldSlow(tex, r, at.w);
    s += again * vec2(g.y, -g.x);
    much = (much + again * textureLod(tex, r, wide).b * ${MOMENT_RANGE.toFixed(1)}) / (1.0 + again);
    crack = max(crack, again * textureLod(tex, r, lod).a);
  }
  s *= clamp(pow(max(much, 0.01), -${EVEN_POWER.toFixed(2)}), ${EVEN_LEAST.toFixed(2)}, ${EVEN_MOST.toFixed(2)});
  s = mix(s, -s, vec2(odd));
  if ((turn & 2) != 0) s.x = -s.x;
  if ((turn & 4) != 0) s.y = -s.y;
  if ((turn & 1) != 0) s = s.yx;
  // (only the sharpest ridges crack the print: the fine net of the large sheet would read as crazed glaze)
  return vec3(s, smoothstep(0.55, 1.0, crack));
}
`;

/** How much steeper the real ridges are than the smoothed sheet's slopes, for the shadow they throw. */
const RIDGE_HEIGHT = 2;

/**
 * Since the mark 2: the shadow a ridge throws, and its thin line of broken fibres with a dark line beside it on the side away from the lamp. Needs
 * FOLDS_AT_GLSL before it. local, at, pixMm as foldsUnder. toL: toward the lamp in the sheet's own frame (x right, y down), unit; rise: the tangent of
 * the lamp's height over the sheet; amt: FoldAmount.slope. Returns (shadow, bright line, dark line), each 0..1. (WGSL: raytrace/smoothed.ts foldMarksAt)
 */
export const FOLD_MARKS_GLSL = /* glsl */ `
float foldHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float foldNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(foldHash(i), foldHash(i + vec2(1, 0)), f.x), mix(foldHash(i + vec2(0, 1)), foldHash(i + vec2(1, 1)), f.x), f.y);
}
// (+ on a ridge, per mm)
float foldConvex(sampler2D tex, vec2 q, float w, float lod) {
  float e = 0.3 * w;
  return -(foldSlope(tex, q + vec2(e, 0.0), lod).x - foldSlope(tex, q - vec2(e, 0.0), lod).x + foldSlope(tex, q + vec2(0.0, e), lod).y - foldSlope(tex, q - vec2(0.0, e), lod).y) / 0.6;
}
vec3 foldMarks(sampler2D tex, vec2 local, vec4 at, float pixMm, vec2 toL, float rise, float amt) {
  float grow = smoothstep(0.08, 0.28, amt);
  if (grow <= 0.0) return vec3(0.0);
  int turn = int(at.z);
  vec2 q = local, d = toL;
  if ((turn & 1) != 0) { q = q.yx; d = d.yx; }
  if ((turn & 2) != 0) { q.x = -q.x; d.x = -d.x; }
  if ((turn & 4) != 0) { q.y = -q.y; d.y = -d.y; }
  q = q * at.w + at.xy;
  bvec2 odd = bvec2((int(floor(q.x)) & 1) != 0, (int(floor(q.y)) & 1) != 0);
  q = fract(q);
  q = mix(q, 1.0 - q, vec2(odd));
  d = mix(d, -d, vec2(odd));
  float lod = max(0.0, log2(pixMm * 1024.0 * at.w));
  vec2 slow = foldSlow(tex, q, at.w);
  // walk toward the lamp: does the paper stand above the ray?
  float t = 0.0, h = 0.0, over = 0.0, step = 0.4;
  for (int i = 0; i < 5; i++) {
    vec2 s = foldSlope(tex, q + d * (t + 0.5 * step) * at.w, max(lod, log2(0.5 * step * 1024.0 * at.w))) - slow;
    h += dot(s, d) * amt * ${RIDGE_HEIGHT.toFixed(2)} * step;
    t += step;
    over = max(over, h - rise * t);
    step *= 1.32;
  }
  float fine = 1.0 - smoothstep(0.5, 1.1, pixMm);
  float line = smoothstep(1.9, 3.8, foldConvex(tex, q, at.w, max(lod, 0.3)));
  float lee = smoothstep(1.9, 3.8, foldConvex(tex, q + d * 0.55 * at.w, at.w, max(lod, 0.3)));
  // (broken unevenly along its length)
  float uneven = smoothstep(0.2, 0.8, foldNoise(local * 0.55)) * (0.6 + 0.8 * foldNoise(local * 2.1 + 17.0));
  return grow * vec3(smoothstep(0.02, 0.18, over), fine * line * uneven, fine * lee * (1.0 - line) * (0.3 + 0.7 * uneven));
}
// (col: the paper's colour; marks: what foldMarks returned)
vec3 foldMarked(vec3 col, vec3 marks) {
  vec3 pale = col + (vec3(1.0) - col) * 0.04 * marks.y;
  return pale * (1.0 + 0.08 * marks.y) * (1.0 - 0.17 * marks.x) * (1.0 - 0.13 * marks.z);
}
`;

export interface FoldAmount {
  /** Mean slope of the broad bends, mm per mm. */
  slope: number;
  /** How much of what is finer than the broad bends has come up, 0..1; above 1: how much of the second crush (fine - 1). */
  fine: number;
  /** How much of the cracks shows, 0..1. */
  torn: number;
}

const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function foldAmount(wrinkle: number): FoldAmount {
  const w = Math.min(1, Math.max(0, wrinkle));
  return { slope: FOLD_SLOPE * w ** 0.85, fine: 0.2 + 0.8 * step(0, 0.75, w) + step(0.2, 0.85, w), torn: step(0.35, 0.95, w) };
}

const fract = (v: number): number => v - Math.floor(v);

/**
 * Where a sheet of w x h mm lies on the large one. `spot`: its own place on its paper, mm (u_seedOff; render/foldsDraw.ts has the same sums in
 * GLSL). Returns its middle there (0..1) and which way it is turned (bits: x and y changed, x mirrored, y mirrored), 1 / mm.
 */
export function foldsAt([x, y]: readonly [number, number], w: number, h: number): [number, number, number, number] {
  const turn = Math.floor(8 * fract((x + y) / 71));
  const long = Math.max(w, h), side = Math.max(long, Math.min(SIDE_MM, Math.max(LEAST_MM, ROOM * long)));
  const [w2, h2] = turn & 1 ? [h, w] : [w, h];
  const place = (r: number, l: number): number => 0.5 + (r - 0.5) * Math.max(0, 1 - l / side);
  return [place(fract(x / 47), w2), place(fract(y / 53), h2), turn, 1 / side];
}

/** True: this sheet's wrinkles are folds. Foil keeps its own facets (the owner approved how it looks). */
export const hasFolds = (paper: string, pp: { folds?: 1 | 2; wrinkle: number }): boolean => !!pp.folds && pp.wrinkle > 0.002 && paper !== 'foil';

/** A sheet of 3D paper with folds (scene3d SheetMaterial.folds). */
export interface SheetFolds extends FoldAmount {
  /** Mark 2: ridges throw shadows and have their broken line. */
  marked?: boolean;
  /** foldsAt. */
  at: [number, number, number, number];
  /** The middle of the sheet in its own mm (u right, v up), and the grain its paper coordinates are turned by. */
  centre: [number, number];
  grain: number;
  /** Ray traced: the middle of the sheet on the table (mm, y up), which way its u axis points there, mirrored or not. */
  world: [number, number, number, boolean];
}
/** Undefined: no folds. The same place as Standard takes (render/shaders/folds.ts). */
export function sheetFolds(paper: string, pp: { folds?: 1 | 2; wrinkle: number }, spot: readonly [number, number], w: number, h: number, centre: [number, number], grain: number, F: { a: number; b: number; c: number; d: number; e: number; f: number; mirrored: boolean }): SheetFolds | undefined {
  const world: SheetFolds['world'] = [F.a * centre[0] + F.c * centre[1] + F.e, F.b * centre[0] + F.d * centre[1] + F.f, Math.atan2(F.b, F.a), F.mirrored];
  return hasFolds(paper, pp) ? { ...foldAmount(pp.wrinkle), ...(pp.folds === 2 ? { marked: true } : {}), at: foldsAt(spot, w, h), centre, grain, world } : undefined;
}
