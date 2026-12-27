/**
 * The unevenness a sheet has from the felt it was pressed on. Slope, so only light brings it out: strong in light from the side, hardly there in light from everywhere.
 * (The slow faces of a sheet that was handled are height: shape/life.ts kept. Its fibres: fibres.ts.)
 */
import { hashSeed, mulberry32 } from '../../util/random';

const drawn = (seed: number): number => mulberry32(hashSeed(Math.round(seed * 9973), 'felt'))();
/**
 * How strong the felt shows on this sheet, times what its paper has (table.ts felt). Toothed paper: no two sheets alike, and none without.
 * Smooth card and office paper: with its clouds and fibres 0.22 to 0.41 % of light and dark under 0.3 mm in light from the side (real sheets: half of them 0.2 to 0.47, the middle 0.33), never what
 * watercolour paper has (blind test of white squares: a sheet of ours with 1.5 % was told at once).
 */
export const feltOf = (seed: number, smooth = false): number => (smooth ? 0.5 * 2.3 ** drawn(seed) : 0.75 * 1.75 ** drawn(seed));

/** M.felt: slope, size mm, 1 = a smooth sheet (-1 = watercolour paper, -2 = rough watercolour paper), 1 = dyed construction paper. */
export const FELT_WGSL = /* wgsl */ `
/** vnoise and its slope. */
fn hdnoise(p: vec2f) -> vec3f {
  let i = floor(p); let f = p - i; let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let g = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let a = vhash(i); let b = vhash(i + vec2f(1.0, 0.0)); let c = vhash(i + vec2f(0.0, 1.0)); let k = a - b - c + vhash(i + vec2f(1.0, 1.0));
  return vec3f(a + (b - a) * w.x + (c - a) * w.y + k * w.x * w.y, g * vec2f(b - a + k * w.y, c - a + k * w.x));
}
/**
 * Watercolour paper: wet pulp that a woollen felt was pressed into. So it has small flat tops with steep little pits between them, short ridges that
 * mostly run the way of the felt, and here and there a deeper hollow, more of them and larger in rough paper. (Measured on real sheets: most of
 * its light and shade is 0.4 to 1.6 mm wide, one way has 1.4 to 2.2 times the slope of the other, and what is dark is smaller than what is light.
 * Round bumps of one size that lie every way looked like plaster.) x, y: slope; z: height, about -1 in a pit .. 0.5 on a top.
 */
fn pebbleAt(M: Matter, p: vec2f) -> vec3f {
  let c = cos(M.nature.z); let s = sin(M.nature.z); let r = p + 53.0 * fract(M.seed * vec2f(9.17, 3.71));
  var q = vec2f(c * r.x + s * r.y, c * r.y - s * r.x);   // x: the way the felt ran
  let mm = M.felt.y; let rough = M.felt.z < -1.5;
  // (crooked, so no ridge runs ruled; and by places more or less of it)
  q += 0.5 * mm * (vec2f(vnoise(q / (1.6 * mm) + 5.0), vnoise(q / (1.6 * mm) + 61.0)) - 0.5);
  let here = 0.55 + 0.9 * vnoise(q / 5.0 + 7.0);
  var o = vec2f(0.0); var high = 0.0;
  let much = select(vec4f(0.7, 1.0, 0.65, 0.25), vec4f(0.35, 0.75, 1.0, 0.5), rough);
  for (var k = 0; k < 4; k++) {
    let a = vec4f(0.5, -0.7, 0.95, -0.25)[k]; let u = vec2f(cos(a), sin(a)); let v = vec2f(-u.y, u.x);
    let st = q / (mm * vec4f(0.5, 0.95, 1.8, 3.4)[k] * FELT_GRAIN);
    let n = hdnoise(vec2f(dot(st, u), dot(st, v)) + 19.0 * f32(k));
    let top = smoothstep(0.34, 0.74, n.x);
    o += much[k] * here * (0.5 + 1.4 * (1.0 - top)) * (u * n.y + v * n.z) / FELT_GRAIN;
    if (k == 1 || k == 2) { high += 0.5 * (top - 0.55); }
  }
  // the pits: many, small, each of its own shape and depth
  let cell = mm * select(1.3, 2.1, rough);
  for (var k = 0; k < 2; k++) {
    let j = f32(k);
    let torn = vec2f(vnoise(q / (0.6 * mm) + vec2f(3.0 + j, 0.0)), vnoise(q / (0.6 * mm) + vec2f(0.0, 9.0 + j))) - 0.5;
    let g = (q + 0.9 * mm * torn) / (vec2f(1.25, 1.0) * cell) + 3.7 + 0.5 * j; let id = floor(g); let h = hash4(id + 29.0 + vec2f(7.0 * j, 0.0));
    if (h.w > select(0.65, 0.75, rough)) { continue; }
    let d = (g - id - 0.3 - 0.4 * h.xy) / (0.16 + 0.2 * h.z); let e = 1.0 - dot(d, d);
    if (e <= 0.0) { continue; }
    let own = fract(h.w * 37.0); let deep = select(1.2, 1.0, rough) * (0.3 + 1.4 * own * own);
    o += 4.0 * deep * e * d * vec2f(1.0 / 1.25, 1.0); high -= e * e;
  }
  o *= M.felt.x * select(0.65, 1.55, rough);
  return vec3f(c * o.x - s * o.y, s * o.x + c * o.y, clamp(high, -1.0, 0.5));
}
const FELT_GRAIN = vec2f(1.25, 0.85);
/** Paper with a tooth: short low ridges, 0.4 to 3 mm, that lie every way. */
fn toothSlope(M: Matter, p: vec2f) -> vec2f {
  if (M.felt.z < -0.5) { return pebbleAt(M, p).xy; }
  let q = p + 53.0 * fract(M.seed * vec2f(9.17, 3.71)); var s = vec2f(0.0);
  let much = vec4f(0.5, 1.0, 0.8, 0.5);
  for (var k = 0; k < 4; k++) {
    let a = M.nature.z + 0.4 + 2.1 * f32(k); let u = vec2f(cos(a), sin(a)); let v = vec2f(-u.y, u.x);
    let mm = M.felt.y * vec4f(0.5, 0.85, 1.5, 2.9)[k]; let l = mm * vec2f(1.2, 0.82);
    // (some places have more of it than others)
    let w = M.felt.x * much[k] * (0.7 + 0.6 * vnoise(q / 6.0 + 7.0 * f32(k)));
    let at = vec2f(dot(q, u), dot(q, v)) / l + 19.0 * f32(k); var g = hdnoise(at).yz * vec2f(0.82 / 1.2, 1.0);
    // (dyed sheets: a lamp from one side shows no streaks across the light. Half is slope turned a quarter, as in smoothSlope)
    if (M.felt.w > 0.5) { let h = hdnoise(at + vec2f(137.0, 71.0)).yz * vec2f(0.82 / 1.2, 1.0); g = 0.707 * (g + vec2f(-h.y, h.x)); }
    s += 1.5 * w * (u * g.x + v * g.y);
  }
  return s;
}
const SMOOTH_CROSS = 0.7; const SMOOTH_TURN = vec4f(0.0, 0.55, -0.45, 0.3); const SMOOTH_SIZE = vec4f(0.55, 1.05, 2.1, 4.3); const SMOOTH_MUCH = vec4f(0.5, 0.58, 0.58, 0.8);
/**
 * Smooth card and office paper: shallow and slow, of every size from 0.2 to 2 mm, none of which stands out (photos of 14 real white sheets: from 1.5 to 3 mm there is 0.4 of
 * what there is under 0.3 mm), a little longer along the way the sheet ran through the machine, on wandering lines, and nearly gone in some places. Bumps of one size,
 * evenly spread, look embossed. (Larger still: the clouds of its pulp, nature.ts whiteAt.)
 * A lamp from one side shows of hills only the slopes that face it: streaks across the light, which real sheets hardly have. So a third of this
 * is no height at all but slope turned a quarter (SMOOTH_CROSS; one way 0.15 as measured in photos of white sheets, 0.32 without).
 */
fn smoothSlope(M: Matter, p: vec2f) -> vec2f {
  let c = cos(M.nature.z); let s = sin(M.nature.z); let r = p + 53.0 * fract(M.seed * vec2f(9.17, 3.71));
  var q = vec2f(c * r.x + s * r.y, c * r.y - s * r.x); let e = 5.0 * M.felt.y;
  q += 2.4 * M.felt.y * (vec2f(vnoise(q / e + 3.0), vnoise(q / e + 83.0)) - 0.5);
  let here = 0.35 + 1.3 * vnoise(q / vec2f(11.0, 7.0) + 7.0); var o = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let u = vec2f(cos(SMOOTH_TURN[k]), sin(SMOOTH_TURN[k])); let v = vec2f(-u.y, u.x);
    let at = vec2f(dot(q, u), dot(q, v)) / (M.felt.y * SMOOTH_SIZE[k] * vec2f(1.1, 0.91)) + 19.0 * f32(k); let g = hdnoise(at); let h = hdnoise(at + vec2f(137.0, 71.0));
    // (pits are sharper than hills)
    let a = (1.8 - 1.6 * g.x) * (u * g.y * 0.83 + v * g.z); let b = (1.8 - 1.6 * h.x) * (u * h.y * 0.83 + v * h.z);
    o += 1.5 * M.felt.x * SMOOTH_MUCH[k] * select(1.0, here, k < 3) * (a + SMOOTH_CROSS * vec2f(-b.y, b.x)) / sqrt(1.0 + SMOOTH_CROSS * SMOOTH_CROSS);
  }
  return vec2f(c * o.x - s * o.y, s * o.x + c * o.y);
}
fn feltSlope(M: Matter, p: vec2f) -> vec2f {
  if (M.felt.x <= 0.0) { return vec2f(0.0); }
  if (M.felt.z > 0.5) { return smoothSlope(M, p); }
  return toothSlope(M, p);
}
/** Light goes into a sheet and comes out a little beside: of the tooth of watercolour paper so much shows in the light that went through it (its shine keeps all). */
fn bodyTooth(M: Matter) -> f32 { return select(1.0, PAPER_SOFT, M.felt.z < -0.5); }
const PAPER_SOFT = 0.7;
/** A few faint flecks in white pulp, 0.1 to 0.3 mm, one in some 3 cm2: how much darker, 0..1. */
fn fleckAt(M: Matter, p: vec2f) -> f32 {
  let g = p / 11.0 + 43.0 * fract(M.seed * 4.73); let id = floor(g); let h = hash4(id + 3.0);
  if (h.w > 0.42) { return 0.0; }
  let d = (g - id - 0.1 - 0.8 * h.xy) * 11.0; let r = 0.06 + 0.1 * h.z;
  return (0.03 + 0.08 * fract(h.w * 37.0)) * smoothstep(r * 1.5, r * 0.5, length(d * vec2f(1.0, 0.6 + 0.4 * h.z)));
}
`;
