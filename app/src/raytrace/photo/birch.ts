/**
 * The pale wooden table of a photo for cards with `Project.woodAs` (RND-232; wood.ts is what older cards keep): a kitchen table of birch,
 * staves some 4 cm wide glued side by side, their ends butting where they happen to, each from its own tree. So the table lives by the steps
 * in tone from stave to stave (pale cream beside honey), not by its grain: within a stave the wood is nearly even, with soft faint lines a few
 * millimetres to a centimetre apart (cylinders round the pith of its log, so a flat sawn stave here and there has one long arch), broad
 * soft clouds, now and then one short dark dash or a tiny knot, and on one stave in six the strong figure of birch, bands across the grain that are mostly in the shine
 * and so come and go with the view. A satin varnish over all of it, with fine streaks along the grain in the reflection.
 * All sizes in mm. On the whole as light and as warm as the table of wood.ts.
 */
import { BOTH } from './boards';
import { WOOD_PARTS } from './wood';

export const BOARDS = /* glsl */ `${WOOD_PARTS}${BOTH}
/** Where the k-th end joint of a stave lies, along it (mm): pieces of 3 to 12 widths, never in step with the stave beside it. */
float endAt(float k, float i) { return 300.0 * (k + 0.62 * (hash42(vec2(k, i + 71.0)).x - 0.5)); }
void photoBoards(vec2 pmm, vec2 pc, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- which piece of which stave: all of one width, 4 cm
  float sw = 40.0, i = floor(pmm.y / sw), py = pmm.y - i * sw;
  float along = pmm.x + hash42(vec2(i, 3.0)).x * 2000.0;
  float joint = floor(along / 300.0);
  if (along < endAt(joint, i)) joint -= 1.0;
  else if (along >= endAt(joint + 1.0, i)) joint += 1.0;
  float jl = endAt(joint + 1.0, i) - endAt(joint, i), jx = along - endAt(joint, i), xx = jx - 0.5 * jl;
  vec4 h = hash42(vec2(i * 1.0 + 19.0, joint * 7.0 + 3.0)), k = hash42(vec2(joint * 5.0 + 2.0, i + 61.0)), m = hash42(vec2(i + 5.0, joint + 41.0));
  float x = pmm.x + m.x * 3000.0;
  // ---- a tiny knot here and there, the wood swirled round it; none near the card, where it would draw the eye
  vec4 n = hash42(vec2(joint + 97.0, i * 3.0 + 11.0));
  vec2 e = pmm - vec2(pmm.x - jx + jl * mix(0.2, 0.8, n.y), (i + mix(0.3, 0.7, n.z)) * sw);
  float R = mix(1.2, 2.8, n.w);
  float here = n.x < 0.05 && length(pmm - e - laid(u_mid)) > 190.0 ? 1.0 : 0.0;
  // ---- the log: most staves cut well off its middle (lines that run straight on), one in five flat under it (a long soft arch)
  float y = py - here * e.y * knotPull(e * 1.6);
  float v = y + (fbm3(vec2(x * 0.0055 + h.x * 40.0, y * 0.012 + h.y * 9.0)) - 0.5) * 9.0 + (vnoise(vec2(x * 0.021, y * 0.05 + h.z * 30.0)) - 0.5) * 1.8 + (vnoise(vec2(x * 0.1, y * 0.4 + h.w * 30.0)) - 0.5) * 0.4 + (k.z - 0.5) * 0.05 * xx;
  bool flatSawn = h.y < 0.16;
  float pith = flatSawn ? sw * mix(0.3, 0.7, h.x) : (h.x < 0.5 ? -mix(25.0, 130.0, h.z) : sw + mix(25.0, 130.0, h.z));
  float way = h.w < 0.5 ? jx / jl : 1.0 - jx / jl;
  float deep = flatSawn ? mix(5.0, 5.0 + 0.11 * jl, way) + (vnoise(vec2(xx * 0.012, h.y * 70.0)) - 0.5) * 5.0 : mix(8.0, 60.0, k.x);
  float rad = length(vec2(v - pith, deep));
  float year = mix(2.4, 6.5, k.y * k.y);
  float rr = rad / year;
  float rc = rr + (vnoise(vec2(rr * 0.47, h.w * 60.0)) - 0.5) * 1.5 + (vnoise(vec2(rr * 0.19, h.z * 60.0)) - 0.5) * 2.4;
  float f = fract(rc);
  vec2 rh = hash22(vec2(floor(rc), i * 7.0 + joint));
  float aa = clamp(pixMm * max(abs(v - pith) / max(rad, 1.0), 0.1) / year, 0.012, 0.5);
  // (a year ends in a soft line, coming on slowly and stopping short; many hardly show, and none is as strong all along)
  float shows = clamp(smoothstep(0.12, 0.9, rh.y) * (0.2 + 1.6 * vnoise(vec2(x * 0.009 + rh.x * 40.0, floor(rc) * 3.7))), 0.0, 1.0);
  float line = smoothstep(0.45 - 0.2 * rh.x, 0.95, f) * (1.0 - smoothstep(0.97 - 1.6 * aa, 1.0, f)) * shows;
  // (where the saw ran along one ring it would be a broad stain)
  float steep = smoothstep(0.03, 0.2, abs(v - pith) / max(rad, 1.0));
  line = mix(line * mix(0.25, 1.0, steep), 0.12, smoothstep(0.22, 0.5, aa));
  // ---- the knot's own wood
  vec3 knot = here > 0.5 ? knotAt(e, R, pixMm) : vec3(0.0);
  line *= 1.0 - knot.x;
  float fib = fibresAt(x, v, m.zw, pixMm);
  // ---- colour: each piece its own tone, one in five a honey one; broad soft clouds in it
  float tone = m.y - 0.5 + (m.z < 0.2 ? -0.6 : 0.15);
  float cloud = fbm3(vec2(x * 0.022, v * 0.03) + m.wx * 50.0) - 0.5, patch_ = fbm3(vec2(x * 0.06, v * 0.085) + m.xy * 70.0) - 0.5;
  vec3 c = vec3(0.79, 0.66, 0.49);
  c *= 1.0 + tone * vec3(0.12, 0.21, 0.36) + (k.w - 0.5) * vec3(0.03, 0.0, -0.04);
  c *= 1.0 + (cloud + 0.4 * patch_) * vec3(0.09, 0.135, 0.22);
  c *= 1.0 - line * (flatSawn ? 0.7 : 1.0) * vec3(0.050, 0.075, 0.115);
  c *= 1.0 + 0.052 * fib;
  // (birch from near: a fine even speckle of short fibres)
  c *= 1.0 + (grain(vec2(x * 0.55, v * 3.2) + h.zy * 300.0) - 0.5) * 0.045 * (1.0 - smoothstep(0.1, 0.35, pixMm));
  // ---- here and there one short dark dash along the fibres, a pith fleck
  float cell = floor(x / 130.0);
  vec4 d = hash42(vec2(cell + 7.0, i * 13.0 + joint));
  float long_ = 1.0 + 4.0 * d.w * d.w, wide = 0.09 + 0.09 * fract(d.w * 9.0);
  vec2 from = vec2(x - (cell + 0.15 + 0.7 * d.y) * 130.0, v - sw * mix(0.14, 0.86, d.z));
  float dash = d.x < 0.65 ? (1.0 - smoothstep(0.15 * long_, 0.55 * long_, abs(from.x))) * clamp((wide - abs(from.y)) / max(pixMm, 0.05) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * wide / max(pixMm, 0.01)) : 0.0;
  c *= 1.0 - dash * vec3(0.36, 0.48, 0.56);
  c *= 1.0 - 0.10 * knot.z * vec3(0.8, 1.0, 1.2);
  c = mix(c, vec3(0.47, 0.29, 0.15) * (1.0 + 0.6 * knot.y) * (0.9 + 0.2 * grain(vec2(x, v) * 2.0)), 0.85 * knot.x);
  // ---- the figure of birch, strong on one stave in six: uneven, blurred bands across the grain. A paler trace in the paint, above all a
  // tilt of the fibres, so seen in the shine
  float wave = 0.0;
  if (k.w < 0.17) {
    float along_ = x + (h.x - 0.5) * 1.2 * y + 9.0 * vnoise(vec2(y * 0.09, x * 0.04)) + 4.0 * vnoise(vec2(y * 0.25, x * 0.1) + 5.0);
    wave = (fbm3(vec2(along_ * 0.11, y * 0.045) + h.wx * 90.0) - 0.5) * 2.6 * smoothstep(0.28, 0.6, vnoise(vec2(x * 0.014, y * 0.02) + h.zy * 40.0)) * (1.0 - smoothstep(1.2, 2.6, pixMm));
  }
  c *= 1.0 + wave * vec3(0.045, 0.065, 0.095);
  c *= vec3(0.987, 0.975, 0.961); // (on the whole as light and as warm as the boards of wood.ts)
  // ---- the joints: glued tight, a hair of a dark line
  vec2 off = vec2(min(py, sw - py), min(jx, jl - jx));
  float thin = clamp(0.35 / (0.1 + pixMm), 0.3, 1.0);
  float seam = (1.0 - smoothstep(0.03, 0.12 + pixMm, min(off.x, off.y))) * thin;
  c *= 1.0 - seam * vec3(0.24, 0.29, 0.34);
  // ---- the varnish: satin, worn matt where things were moved about, its reflection drawn out into short streaks along the grain
  float matt = smoothstep(0.40, 0.68, fbm3(pmm * 0.016 + 31.0)), hair = hairs(pmm, pixMm);
  // (and finer ones by the hundred, that show only where the lamp is mirrored)
  float fine = min(1.0, scratch(pmm + 41.0, 7.0, 61.0, pixMm) + scratch(pmm + 13.0, 11.0, 67.0, pixMm) + scratch(pmm + 29.0, 9.0, 73.0, pixMm));
  float streak = (grain(vec2(pmm.x * 0.09, pmm.y * 1.3) + 40.0) - 0.5) * (1.0 - smoothstep(0.3, 0.9, pixMm));
  grad = vec2(0.045 * wave, fib * 0.012 + streak * 0.022 + fine * 0.02);
  grad += (vnoised(pmm / 47.0).yz * vec2(0.6, 1.0) + vnoised(pmm / 13.0 + 7.0).yz * 0.35) * 0.012;
  grad += (vnoised(pmm / 2.1 + 3.0).yz * 0.5 + vnoised(pmm / 0.7 + 9.0).yz * 0.3) * 0.012 * (1.0 - smoothstep(0.1, 0.35, pixMm));
  gloss = 0.538 * (1.0 - 0.2 * matt) * (1.0 + 0.3 * hair) * (1.0 - 0.3 * seam) * (1.0 - 0.3 * dash);
  rough = 0.386 + 0.12 * matt - 0.04 * line + 0.10 * streak + 0.10 * hair + 0.10 * fine + 0.12 * dash;
  if (u_lived > 0.5) {
    vec3 was = c;
    livedIn(pmm, pc, vec4(1e3), i, pixMm, c, grad, gloss, rough); // (no old dirt along the joints: a glued top has none)
    c = mix(was, c, 0.3);
  }
  alb = toLin(c);
}
`;
