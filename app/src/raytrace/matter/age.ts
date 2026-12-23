/**
 * Old paper, traced live and in a photo (paper.aging, 0 new .. 1 old): wood and air turn it brown. It goes slowly over the sheet and further at the edges, damp has left stains with a
 * rim, the fibres took it unevenly, and there are specks. One colour to multiply with; white where the paper is new.
 *
 * Measured on photos of old kraft and of a sheet soaked in tea: brown against pale 0.65, 0.53 and 0.43 (red, green, blue) over some centimetres; about one speck of
 * 0.25 to 0.5 mm on every square centimetre of the kraft, a quarter of that on the other. The three colours go together: always about as 0.5, 0.74 and 1 in depth.
 * Over 3 to 15 mm paper that only grew old is calm: 0.87 in green on a letter of 1778 and on a stained sheet, 0.8 to 0.86 here (soaked in tea it is mottled, 0.8).
 */
import type { V3 } from '../scene';

/** Of a material: how old (0..1), its sheet: middle and half its width and height, mm, y down, and which way it ran through the machine (model/pulp.ts). */
export interface Age { much: number; at: readonly [number, number, number, number]; turn: number }
export const AGE_FLOATS = 4;
/** `box`: x0, y0, x1, y1 of the sheet, y up. */
export function ageOf(much: number | undefined, [x0, y0, x1, y1]: readonly [number, number, number, number], turn = 0): Age | undefined {
  return much && much > 0.001 ? { much: Math.min(1, much), at: [(x0 + x1) / 2, -(y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2], turn } : undefined;
}
/** How much of each colour a depth of 1 takes: exp(-depth * this). */
export const BROWN: V3 = [0.5, 0.74, 1];
/** And all of an old sheet is yellower: blue goes long before the brown comes. Measured against something white in the same picture: a notebook page and a sheet
 *  soaked in tea send back 0.50 to 0.59 as much blue as red where red is down to 0.77 (with 0.12 here, white card had 0.73 and looked grey). The green keeps the hue
 *  where theirs is (Lab, balanced on the white: a* +0.6 to +1.5, 86 to 88 degrees; without it the card was olive). Paper that is brown from new, as kraft, has little blue left to lose. */
export const YELLOW: V3 = [0, 0.055, 0.36];

/** Needs vnoise and hash4. a: how old, turn, seed: of the sheet, sheet: as Age.at, own: its colour when new. */
export const AGE_WGSL = /* wgsl */ `
fn turnBy(p: vec2f, c: f32, s: f32) -> vec2f { return vec2f(c * p.x + s * p.y, c * p.y - s * p.x); }
fn agedAt(a: f32, turn: f32, seed: f32, sheet: vec4f, p: vec2f, own: vec3f) -> vec3f {
  if (a <= 0.0) { return vec3f(1.0); }
  // (along the way the machine ran all of it is longer than across)
  let c = cos(turn); let s = sin(turn); let q = vec2f(c * p.x + s * p.y, c * p.y - s * p.x) + 83.0 * fract(seed * vec2f(3.77, 7.13));
  let w = vec2f(vnoise(q / 11.0), vnoise(q / 11.0 + 51.0)) - 0.5;
  // (vnoise lies on a square grid: each layer is turned another way and bent by a slower one, or a stain ends in straight sides and square corners)
  let v = vec2f(vnoise(q / 29.0 + 61.0), vnoise(q / 29.0 + 17.0)) - 0.5; let b = q / vec2f(1.3, 1.0) + 34.0 * v + 7.0 * w;
  let slow = smoothstep(0.22, 0.78, 0.5 * vnoise(turnBy(b, 0.84, 0.545) / 33.0) + 0.32 * vnoise(turnBy(b, 0.914, -0.407) / 17.0 + 7.0) + 0.18 * vnoise(turnBy(b, 0.326, 0.946) / 8.0 + 3.0));
  let g = sheet.zw - abs(p - sheet.xy); let d = max(0.0, min(g.x, g.y)); let rim = exp(-d / (1.5 + 4.5 * vnoise(p / 14.0 + 23.0)));
  // air comes in from the edges: brown some centimetres deep, and fading inwards
  let far = exp(-d / (min(24.0, 0.32 * min(sheet.z, sheet.w) + 4.0) * (0.45 + 1.1 * vnoise(p / 31.0 + 5.0))));
  // where it was damp; a wide, soft step, or it reads as camouflage
  let n = 0.36 * vnoise(q / 9.5 + 1.6 * w + 19.0) + 0.32 * vnoise(q / 3.1 + 41.0 + 0.8 * w) + 0.2 * vnoise(q / 1.3 + 67.0) + 0.12 * vnoise(q / 0.5 + 29.0) - mix(0.57, 0.5, slow);
  // a few larger stains: the water dried from their rim in, so parts of the rim are darkest
  let t = 0.74 * vnoise(turnBy(b, 0.914, -0.407) / 24.0 + 37.0) + 0.19 * vnoise(turnBy(b, 0.326, 0.946) / 8.0 + 71.0) + 0.07 * vnoise(q / 2.6 + 11.0) - 0.63;
  let damp = 0.06 * smoothstep(-0.14, 0.14, n) + 0.1 * smoothstep(-0.01, 0.03, t) + 0.13 * exp(-t * t / 0.000256) * smoothstep(0.2, 0.7, vnoise(q / 13.0 + 91.0));
  let k = q + 2.4 * w + vec2f(0.0, 1.6) * vnoise(q / 6.0 + 31.0);
  let fibres = 0.38 * (0.36 * vnoise(turnBy(k, 0.97, 0.242) / vec2f(2.7, 1.5) + 5.0) + 0.34 * vnoise(turnBy(k, 0.982, -0.191) / vec2f(1.7, 0.95) + 9.0) + 0.3 * vnoise(turnBy(k, 0.999, 0.052) / vec2f(1.0, 0.55) + 13.0) - 0.5);
  var o = exp(-max(0.0, a * (0.14 + 0.38 * slow + 0.42 * far + 0.3 * rim * rim + damp + fibres)) * vec3f(${BROWN.join(', ')}) - a * smoothstep(0.2, 0.8, own.b / max(own.r, 1e-3)) * vec3f(${YELLOW.join(', ')}));
  // (each speck lies whole in its own square)
  let u = p / 8.0 + 47.0 * fract(seed * 5.31); let id = floor(u); let h = hash4(id + 19.0);
  if (h.w < 0.6 * a) { let d = 8.0 * length((u - id - 0.1 - 0.8 * h.xy) * vec2f(1.0, 0.7 + 0.6 * h.z)) + 0.12 * (vnoise(p / 0.12) - 0.5); let r = 0.08 + 0.18 * h.z * h.z; o *= 1.0 - 0.72 * smoothstep(r + 0.05, r - 0.05, d) * vec3f(0.85, 0.95, 1.0); }
  return o;
}
`;
