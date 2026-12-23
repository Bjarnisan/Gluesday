/**
 * Grey studio paper for a photo: a wide strip from a roll, the plainest thing one can lay a card on. Plain, but never perfect: it was rolled
 * up, so it lies in long shallow waves; somebody's fingers bent small half-moons into it when it was carried; sleeves have polished it in places;
 * and there is dust. Close up it is paper: matted fibres, a few paler and darker ones. Behind a card that stands it goes up in a curve (behind.ts).
 */
import { WEAR } from '../wear';
import { SPECKS } from './varnish';

export const GREY_PAPER = /* glsl */ `
${WEAR}
${SPECKS}
/** Value noise that never repeats (vnoise comes round after 256 cells). */
float flock(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
/** A half-moon where a finger bent the sheet: at most one in each cell of so many mm. Its slope, and in z how sharp it is here. */
vec3 bent(vec2 p, float cell, float seed, float dense) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.7 + 5.0);
  if (h.x > dense) return vec3(0.0);
  float r = mix(7.0, 19.0, h.y), a0 = h.z * 6.283, span = mix(0.5, 1.1, h.w);
  vec2 q = p - (id + mix(vec2(0.35), vec2(0.65), k.xy)) * cell;
  float d = length(q), a = atan(q.y, q.x) - a0;
  a = (a - 6.283 * floor(a / 6.283 + 0.5)) / span;
  if (abs(a) >= 1.0 || d < 0.5) return vec3(0.0);
  float e = (d - r * (1.0 + 0.12 * a * a)) / mix(0.7, 1.8, k.z), much = (1.0 - a * a) * mix(0.3, 1.0, k.w);
  // (a step down on one side of the line, that runs out on the other)
  return vec3(q / d * (e < 0.0 ? exp(e) : -0.6 * exp(-0.45 * e)) * 0.085 * much, much * exp(-e * e * 2.0));
}
void photoStudio(vec2 pmm, vec2 pc, float pix, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  float key = u_wearSeed, far_ = calm(pc);
  // (each roll its own grey: from light to middle, a little warm or a little cool)
  float mid = mix(0.47, 0.60, fract(key * 0.618)), hue = fract(key * 0.371) - 0.5;
  // ---- pulp
  float see = 1.0 - smoothstep(0.10, 0.34, pix), see2 = 1.0 - smoothstep(0.3, 0.9, pix);
  vec2 g = mat2(0.96, 0.28, -0.28, 0.96) * pmm;
  float fine = flock(g * vec2(1.5, 5.5)) + flock(g.yx * vec2(1.7, 5.0) + 40.0) - 1.0, matted = flock(pmm / 0.55 + 11.0) - 0.5;
  float tuft = fbm3(pmm / 3.1 + 5.0) - 0.5, cloud = fbm3(pmm / 38.0 + key) - 0.5, wide = fbm3(pmm / 210.0 + 3.0 + key) - 0.5;
  float light = 1.0 + 0.035 * fine * see + 0.04 * matted * see2 + 0.035 * tuft + 0.03 * cloud + 0.05 * wide;
  vec3 c = mid * (1.0 + hue * vec3(0.035, 0.0, -0.055)) * light;
  // ---- where sleeves and boxes went over it: a shade darker and smoother
  float rubbed = smoothstep(0.54, 0.74, fbm3(pmm * vec2(0.013, 0.021) + 60.0 + key)) * mix(0.4, 1.0, far_);
  c *= 1.0 - 0.035 * rubbed;
  // ---- how it lies: waves from the roll, all one way, and soft ones every way
  grad = vec2(0.0, vnoised(vec2(pmm.x / 420.0, pmm.y / 85.0) + key).z * 0.030);
  grad += (vnoised(pmm / 130.0 + 8.0 + key).yz + 0.4 * vnoised(pmm / 41.0 + 21.0).yz) * 0.020;
  vec3 b = (bent(pmm, 137.0, 7.0 + key, 0.42) + bent(pmm + 53.0, 211.0, 19.0 + key, 0.6)) * far_;
  grad += b.xy;
  c *= 1.0 - 0.05 * b.z;
  // ---- tooth
  grad += (vec2(flock(pmm / 0.42), flock(pmm / 0.42 + 71.0)) - 0.5) * 0.075 * see2 + vec2(0.02, 0.035) * fine * see;
  gloss = 0.30 + 0.14 * rubbed;
  rough = 0.66 - 0.10 * rubbed;
  if (u_lived > 0.5) {
    float some = 0.6 + 0.9 * fbm3(pmm * 0.02 + 5.0 + key);
    float pale = max(specks(pmm, 4.1, vec2(0.03, 0.14), 21.0 + key, 0.22 * some, pix), specks(pmm + 5.0, 23.0, vec2(0.08, 0.28), 33.0 + key, 0.3 * some, pix));
    float dark = max(specks(pmm + 2.0, 9.0, vec2(0.03, 0.13), 45.0 + key, 0.25 * some, pix), specks(pmm + 9.0, 47.0, vec2(0.10, 0.34), 57.0 + key, 0.3 * some, pix) * far_);
    c = mix(c, vec3(0.82, 0.81, 0.79), 0.55 * pale);
    c = mix(c, vec3(0.20, 0.17, 0.14), 0.6 * dark);
  }
  // (tilt is kept in steps of 1/255: without this long waves have contours like a map)
  grad += 0.0078 * (hash42(pmm / pix).xy - 0.5);
  alb = toLin(c);
}
`;
