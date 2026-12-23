/**
 * Old paper in a photo (paper.aging, 0 new .. 1 old): wood and air turn it brown. It goes slowly over the sheet and further at the edges, damp has left stains with a
 * rim, the fibres took it unevenly, and there are specks. One colour to multiply with; white where the paper is new.
 *
 * Measured on photos of old kraft and of a sheet soaked in tea: brown against pale 0.65, 0.53 and 0.43 (red, green, blue) over some centimetres, 0.88, 0.80 and 0.73
 * over 3 to 15 mm, 0.90, 0.82 and 0.76 over 0.4 to 3 mm; stains 0.83, 0.82 and 0.75; about one speck of 0.25 to 0.5 mm on every square centimetre of the kraft,
 * a quarter of that on the other. The three colours go together: always about as 0.5, 0.74 and 1 in depth.
 */
import type { V3 } from '../scene';

/** Of a material: how old (0..1) and its sheet: middle and half its width and height, mm, y down. */
export interface Age { much: number; at: readonly [number, number, number, number] }
export const AGE_FLOATS = 4;
/** `box`: x0, y0, x1, y1 of the sheet, y up. */
export function ageOf(much: number | undefined, [x0, y0, x1, y1]: readonly [number, number, number, number]): Age | undefined {
  return much && much > 0.001 ? { much: Math.min(1, much), at: [(x0 + x1) / 2, -(y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2] } : undefined;
}
/** How much of each colour a depth of 1 takes: exp(-depth * this). */
export const BROWN: V3 = [0.5, 0.74, 1];

/** Needs vnoise, hash4 and Matter: how old in nature.y, the sheet in age. */
export const AGE_WGSL = /* wgsl */ `
fn turnBy(p: vec2f, c: f32, s: f32) -> vec2f { return vec2f(c * p.x + s * p.y, c * p.y - s * p.x); }
fn agedAt(M: Matter, p: vec2f) -> vec3f {
  let a = M.nature.y; if (a <= 0.0) { return vec3f(1.0); }
  // (along the way the machine ran all of it is longer than across)
  let c = cos(M.nature.z); let s = sin(M.nature.z); let q = vec2f(c * p.x + s * p.y, c * p.y - s * p.x) + 83.0 * fract(M.seed * vec2f(3.77, 7.13));
  let w = vec2f(vnoise(q / 11.0), vnoise(q / 11.0 + 51.0)) - 0.5;
  // (vnoise lies on a square grid: each layer is turned another way and bent by a slower one, or a stain ends in straight sides and square corners)
  let v = vec2f(vnoise(q / 29.0 + 61.0), vnoise(q / 29.0 + 17.0)) - 0.5; let b = q / vec2f(1.3, 1.0) + 34.0 * v + 7.0 * w;
  let slow = smoothstep(0.29, 0.71, 0.5 * vnoise(turnBy(b, 0.84, 0.545) / 33.0) + 0.32 * vnoise(turnBy(b, 0.914, -0.407) / 17.0 + 7.0) + 0.18 * vnoise(turnBy(b, 0.326, 0.946) / 8.0 + 3.0));
  let g = M.age.zw - abs(p - M.age.xy); let rim = exp(-max(0.0, min(g.x, g.y)) / (1.5 + 4.5 * vnoise(p / 14.0 + 23.0)));
  // damp: more of it where the sheet is brown already; it dried from its rim in, so the rim is darkest
  let n = 0.36 * vnoise(q / 9.5 + 1.6 * w + 19.0) + 0.32 * vnoise(q / 3.1 + 41.0 + 0.8 * w) + 0.2 * vnoise(q / 1.3 + 67.0) + 0.12 * vnoise(q / 0.5 + 29.0) - mix(0.59, 0.48, slow);
  let damp = 0.24 * smoothstep(-0.02, 0.05, n) + 0.05 * exp(-n * n / 0.0004);
  let k = q + 2.4 * w + vec2f(0.0, 1.6) * vnoise(q / 6.0 + 31.0);
  let fibres = 0.5 * (0.36 * vnoise(turnBy(k, 0.97, 0.242) / vec2f(2.7, 1.5) + 5.0) + 0.34 * vnoise(turnBy(k, 0.982, -0.191) / vec2f(1.7, 0.95) + 9.0) + 0.3 * vnoise(turnBy(k, 0.999, 0.052) / vec2f(1.0, 0.55) + 13.0) - 0.5);
  var o = exp(-max(0.0, a * (0.12 + 0.66 * slow + 0.4 * rim * rim + damp + fibres)) * vec3f(${BROWN.join(', ')}));
  // (each speck lies whole in its own square)
  let u = p / 8.0 + 47.0 * fract(M.seed * 5.31); let id = floor(u); let h = hash4(id + 19.0);
  if (h.w < 0.6 * a) { let d = 8.0 * length((u - id - 0.1 - 0.8 * h.xy) * vec2f(1.0, 0.7 + 0.6 * h.z)) + 0.12 * (vnoise(p / 0.12) - 0.5); let r = 0.08 + 0.18 * h.z * h.z; o *= 1.0 - 0.72 * smoothstep(r + 0.05, r - 0.05, d) * vec3f(0.85, 0.95, 1.0); }
  return o;
}
`;
