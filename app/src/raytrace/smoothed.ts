/**
 * A sheet that was crumpled and smoothed out again (paper.wrinkle), traced live and in a photo. One large sheet out of the same calculation that crumples
 * a card (src/crumple), worked out beforehand (scripts/smoothed-sheet.mjs); every sheet is a piece of it, cut at a place of its own, turned its own
 * way. So nothing repeats, and its folds run as folds do. Only its light and shade: the sheet itself stays flat, and so does its edge.
 */
import { EVEN_LEAST, EVEN_MOST, EVEN_POWER, FOLD_SLOPE, SLOW_APART_MM, SLOW_MM, type SheetFolds } from '../sheet/folds';
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';
import { mulberry32 } from '../util/random';
import url from './smoothed.png?url';

/** How steep that sheet is where it lies, on average (RMS, mm per mm). */
export const SMOOTHED_SLOPE = 0.2120;
/** Its side, mm, and the smallest it is made: a small piece was a small ball, with small facets. */
const SIDE_MM = 300, LEAST_MM = 120, ROOM = 1.35;
const PX = 1024;

/**
 * Of a material. slope: how steep; torn: how much of the cracks shows; at: place on the large sheet (0..1, for the middle of the table), which way it is
 * turned (bits: x and y changed, x mirrored, y mirrored), 1 / mm.
 */
export interface Smoothed { slope: number; torn: number; at: readonly [number, number, number, number] }
/** `much`: paper.wrinkle. `box`: x0, y0, x1, y1 of the sheet, y up. Handled only a little, paper is bent but not broken. */
export function smoothedOf(much: number | undefined, [x0, y0, x1, y1]: readonly [number, number, number, number], seed: number): Smoothed | undefined {
  if (!much || much < 0.005) return undefined;
  const w = Math.min(1, much), r = mulberry32((seed ^ 0x5c1f) >>> 0), turn = Math.floor(8 * r()), long = Math.max(x1 - x0, y1 - y0);
  const side = Math.max(long, Math.min(SIDE_MM, Math.max(LEAST_MM, ROOM * long)));
  const [w2, h2] = turn & 1 ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0], [a, b] = turned(turn, (x0 + x1) / 2, -(y0 + y1) / 2);
  // (its middle lies so that all of it is on the large sheet)
  const place = (l: number): number => 0.5 + (r() - 0.5) * Math.max(0, 1 - l / side);
  return { slope: SMOOTHED_SLOPE * w, torn: Math.min(1, Math.max(0, (w - 0.3) / 0.6)), at: [place(w2) - a / side, place(h2) - b / side, turn, 1 / side] };
}
/**
 * A sheet with folds (sheet/folds.ts): the same place of the large sheet, at the same strength, as Standard and 3D paper. Its turn also says so
 * to the shader: 8 + turn (+ 8 mirrored) + the sheet's own angle on the table as a share of a whole turn.
 */
export function smoothedFolds({ slope, torn, marked, at: [px, py, turn, k], world: [cx, cy, angle, mirrored] }: SheetFolds): Smoothed {
  const c = Math.cos(angle), s = Math.sin(angle), [a, b] = turned(turn, c * cx + s * cy, (s * cx - c * cy) * (mirrored ? -1 : 1));
  const share = angle / (2 * Math.PI);
  return { slope, torn, at: [px - a * k, py - b * k, 8 + turn + (mirrored ? 8 : 0) + (marked ? 16 : 0) + 0.999 * (share - Math.floor(share)), k] };
}
/** (as in the shader) */
export function turned(turn: number, x: number, y: number): [number, number] {
  const [a, b] = turn & 1 ? [y, x] : [x, y];
  return [turn & 2 ? -a : a, turn & 4 ? -b : b];
}

/** RGB of the picture as the shader reads it: slopes, their square (it tells what a coarser level no longer shows), cracks. */
export function smoothedTexels(rgba: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(rgba.length), k = SLOPE_RANGE / 127;
  for (let i = 0; i < out.length; i += 4) {
    out[i] = rgba[i];
    out[i + 1] = rgba[i + 1];
    out[i + 2] = Math.min(255, Math.round((((rgba[i] - 128) * k) ** 2 + ((rgba[i + 1] - 128) * k) ** 2) * (255 / MOMENT_RANGE)));
    out[i + 3] = rgba[i + 2];
  }
  return out;
}
let texels: Uint8Array<ArrayBuffer> | null = null, flat: Uint8Array<ArrayBuffer> | null = null, coming: Promise<void> | null = null;
/** What has come so far: a flat sheet until `smoothedReady`. */
export const smoothedPicture = (): Uint8Array<ArrayBuffer> => texels ?? (flat ??= new Uint8Array(PX * PX * 4).map((_, i) => ((i & 3) < 2 ? 128 : 0)));
/** Fetches it once. Never throws: without it paper is only not wrinkled. */
export function smoothedReady(): Promise<void> {
  return (coming ??= (async () => {
    try {
      const img = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const g = new OffscreenCanvas(PX, PX).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      texels = smoothedTexels(g.getImageData(0, 0, PX, PX).data);
      flat = null;
    } catch (e) {
      coming = null; // (the next view asks again)
      console.warn('no wrinkles', e);
    }
  })());
}

/** Needs pSlope, pRest, Mat (old.z: how steep, old.w: how torn, bent: as Smoothed.at) and paperTex. xy: slope, z: what of it is too fine to see, w: how torn. */
export const SMOOTHED_WGSL = (layer: number): string => /* wgsl */ `
fn foldSlope(q: vec2f, lod: f32) -> vec2f { return pSlope(textureSampleLevel(paperTex, paperSamp, clamp(q, vec2f(0.001), vec2f(0.999)), ${layer}, lod)); }
fn foldSlow(q: vec2f, w: f32) -> vec2f {
  let lod = log2(${SLOW_MM.toFixed(1)} * ${PX}.0 * w); let o = ${SLOW_APART_MM.toFixed(1)} * w;
  return 0.25 * (foldSlope(q + vec2f(o, 0.4 * o), lod) + foldSlope(q - vec2f(o, 0.4 * o), lod) + foldSlope(q + vec2f(-0.4 * o, o), lod) + foldSlope(q - vec2f(-0.4 * o, o), lod));
}
fn smoothedAt(m: Mat, p: vec2f, px: f32) -> vec4f {
  var turn = i32(m.bent.z); var l = p; var c = 1.0; var s0n = 0.0; var mir = 1.0; let folds = turn >= 8;
  // (folds: the place is the sheet's own, as it lies turned on the table)
  if (folds) {
    let a = fract(m.bent.z) * ${(2 * Math.PI) / 0.999}; c = cos(a); s0n = sin(a); mir = select(1.0, -1.0, ((turn - 8) & 8) != 0); turn = (turn - 8) & 7;
    // (the tracer has y down, the sheet's place was given with y up)
    l = vec2f(c * p.x - s0n * p.y, (s0n * p.x + c * p.y) * mir);
  }
  var q = l * m.bent.w;
  if ((turn & 1) != 0) { q = q.yx; } if ((turn & 2) != 0) { q.x = -q.x; } if ((turn & 4) != 0) { q.y = -q.y; }
  // (a sheet larger than that one goes on as its mirror image)
  q += m.bent.xy; let odd = (vec2i(floor(q)) & vec2i(1)) == vec2i(1); q = fract(q); q = select(q, 1.0 - q, odd);
  let t = textureSampleLevel(paperTex, paperSamp, clamp(q, vec2f(0.001), vec2f(0.999)), ${layer}, max(0.0, log2(px * ${PX}.0 * m.bent.w)));
  var s0 = pSlope(t); var crack = t.a;
  if (folds) {
    // (sheet/folds.ts: the same folds, without the lean over more than 2 cm and evened out. Every slope is lit here in full and nothing is
    // drawn stronger: the sheet is as steep as one without folds of its own, which photos had before)
    let w = pow(clamp(m.old.z / ${FOLD_SLOPE.toFixed(3)}, 0.0, 1.0), ${(1 / 0.85).toFixed(4)});
    let wide = log2(${SLOW_MM.toFixed(1)} * ${PX}.0 * m.bent.w); var much = textureSampleLevel(paperTex, paperSamp, clamp(q, vec2f(0.001), vec2f(0.999)), ${layer}, wide).b * ${MOMENT_RANGE}.0;
    s0 -= foldSlow(q, m.bent.w);
    let again = smoothstep(0.2, 0.85, w);
    if (again > 0.0) {
      let r = vec2f(1.0 - q.y, q.x);
      let t2 = textureSampleLevel(paperTex, paperSamp, clamp(r, vec2f(0.001), vec2f(0.999)), ${layer}, max(0.0, log2(px * ${PX}.0 * m.bent.w)));
      let g2 = pSlope(t2) - foldSlow(r, m.bent.w); s0 = (s0 + again * vec2f(g2.y, -g2.x)) / sqrt(1.0 + again * again); crack = max(crack, again * t2.a);
      much = (much + again * textureSampleLevel(paperTex, paperSamp, clamp(r, vec2f(0.001), vec2f(0.999)), ${layer}, wide).b * ${MOMENT_RANGE}.0) / (1.0 + again);
    }
    s0 *= clamp(pow(max(much, 0.01), -${EVEN_POWER.toFixed(2)}), ${EVEN_LEAST.toFixed(2)}, ${EVEN_MOST.toFixed(2)});
  }
  var s = select(s0, -s0, odd);
  if ((turn & 2) != 0) { s.x = -s.x; } if ((turn & 4) != 0) { s.y = -s.y; } if ((turn & 1) != 0) { s = s.yx; }
  if (folds) { let g = vec2f(s.x, -s.y * mir); s = vec2f(c * g.x - s0n * g.y, -(s0n * g.x + c * g.y)); }
  // (the tracer lights each slope fully: what reads right in Standard turns black under a low lamp here)
  let z = m.old.z * select(1.0, 0.7, folds);
  return vec4f(s * z, pRest(t, pSlope(t)) * z * z, select(crack, smoothstep(0.55, 1.0, crack), folds) * m.old.w);
}
// (sheet/folds.ts FOLD_MARKS_GLSL, the same sums; to: toward the lamp, world)
fn foldConvex(q: vec2f, w: f32, lod: f32) -> f32 {
  let e = 0.3 * w;
  return -(foldSlope(q + vec2f(e, 0.0), lod).x - foldSlope(q - vec2f(e, 0.0), lod).x + foldSlope(q + vec2f(0.0, e), lod).y - foldSlope(q - vec2f(0.0, e), lod).y) / 0.6;
}
fn foldHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn foldNoise(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(foldHash(i), foldHash(i + vec2f(1.0, 0.0)), f.x), mix(foldHash(i + vec2f(0.0, 1.0)), foldHash(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn foldMarked(col: vec3f, m: Mat, p: vec2f, px: f32, to: vec3f) -> vec3f {
  var turn = i32(m.bent.z);
  if (turn < 24) { return col; }
  let amt = m.old.z; let grow = smoothstep(0.08, 0.28, amt);
  if (grow <= 0.0) { return col; }
  let a = fract(m.bent.z) * ${(2 * Math.PI) / 0.999}; let c = cos(a); let s0n = sin(a);
  turn = turn - 24; let mir = select(1.0, -1.0, (turn & 8) != 0); turn = turn & 7;
  let across = max(length(to.xy), 1e-4);
  var l = vec2f(c * p.x - s0n * p.y, (s0n * p.x + c * p.y) * mir);
  var d = vec2f(c * to.x - s0n * to.y, (s0n * to.x + c * to.y) * mir) / across;
  let local = l;
  var q = l * m.bent.w;
  if ((turn & 1) != 0) { q = q.yx; d = d.yx; } if ((turn & 2) != 0) { q.x = -q.x; d.x = -d.x; } if ((turn & 4) != 0) { q.y = -q.y; d.y = -d.y; }
  q += m.bent.xy; let odd = (vec2i(floor(q)) & vec2i(1)) == vec2i(1); q = fract(q); q = select(q, 1.0 - q, odd); d = select(d, -d, odd);
  let lod = max(0.0, log2(px * ${PX}.0 * m.bent.w));
  let rise = abs(to.z) / across;
  let reach = clamp(0.45 / max(rise, 0.01), 0.3, 1.6); var over = 0.0;
  for (var i = 0; i < 5; i++) {
    let t = reach * (f32(i) + 0.8) / 5.0;
    over = max(over, smoothstep(1.3, 3.4, foldConvex(q + d * t * m.bent.w, m.bent.w, max(lod, 0.3))) * (1.0 - 0.13 * f32(i)));
  }
  over *= 1.0 - smoothstep(0.6, 1.4, rise);
  let fine = 1.0 - smoothstep(0.5, 1.1, px);
  let line = smoothstep(1.9, 3.8, foldConvex(q, m.bent.w, max(lod, 0.3)));
  let lee = smoothstep(1.9, 3.8, foldConvex(q + d * 0.55 * m.bent.w, m.bent.w, max(lod, 0.3)));
  let uneven = smoothstep(0.2, 0.8, foldNoise(local * 0.55)) * (0.6 + 0.8 * foldNoise(local * 2.1 + vec2f(17.0)));
  let k = grow * vec3f(over * (1.0 - line), fine * line * uneven, fine * lee * (1.0 - line) * (0.3 + 0.7 * uneven));
  let dye = 0.45 + 0.55 * min(col.r, min(col.g, col.b));
  let pale = col + (vec3f(1.0) - col) * 0.015 * k.y * dye;
  return pale * (1.0 + 0.14 * k.y * dye) * (1.0 - 0.3 * k.x) * (1.0 - 0.22 * k.z * dye);
}
`;
