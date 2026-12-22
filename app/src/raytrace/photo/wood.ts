/**
 * The program's wooden table for a photo: the same boards (render/shaders/surface.ts kind 1: their width, joints, tone and lacquer),
 * but with the grain a real oak board has when one looks closely. Each board is cut from a log that lies a little askew: the year
 * rings are cylinders, and where the saw meets them they show as lines along the edges and as arches in the middle. Oak grows a row
 * of wide vessels every spring; cut open lengthwise they are the fine dark dashes, crowded along each ring.
 */
export const WOOD = /* glsl */ `
/** Value noise that never repeats (vnoise comes round after 256 cells: a few centimetres of fibres). */
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
/** One layer of open vessels: dashes in cells of len x wid mm along the grain. ring: phase in the year, 0..1. */
float vessels(vec2 g, vec2 cell, float seed, float dense, float soft, out float edge) {
  vec2 q = g / cell;
  q.x += hash12(vec2(floor(q.y), seed)) * 7.0;                   // rows are not in step
  vec2 id = floor(q), f = fract(q);
  vec4 h = hash42(id + seed * 31.0);
  float half_ = 0.18 + 0.32 * h.y;                               // half its length, in cells
  float x = abs(f.x - mix(half_, 1.0 - half_, h.z)) / half_;
  float taper = sqrt(max(0.0, 1.0 - x * x));
  float w = (0.16 + 0.24 * h.w) * taper;                         // half its width
  float y = (f.y - 0.5) * 1.0;
  float a = (1.0 - smoothstep(w - soft, w + soft, abs(y))) * step(h.x, dense) * step(x, 1.0) * min(1.0, taper * 3.0);
  edge = a * clamp(y / max(w, 0.05), -1.0, 1.0);
  return a;
}
void photoWood(vec2 pmm, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- the boards, as in surface()
  float pw = 150.0;
  float plank = floor(pmm.y / pw);
  float py = pmm.y - plank * pw;
  vec4 ph = hash42(vec2(plank, 3.0));
  float jl = 1100.0 + 700.0 * ph.z;
  float jo = ph.x * 2000.0;
  float joint = floor((pmm.x + jo) / jl);
  float jx = pmm.x + jo - joint * jl;
  vec4 bh = hash42(vec2(plank, joint + 17.0));
  vec4 bk = hash42(vec2(plank + 5.0, joint + 41.0));
  // ---- the log: where the board was in it, and how far askew it lies
  vec2 g = vec2(pmm.x + bh.x * 3000.0, py);
  // (the fibres wander a little; everything follows them)
  float wander = (fbm3(vec2(g.x * 0.0022, bh.y * 50.0 + g.y * 0.006)) - 0.5) * 26.0 + (vnoise(vec2(g.x * 0.011, bh.w * 40.0 + g.y * 0.02)) - 0.5) * 2.4;
  float v = g.y + wander;
  float mid = pw * (0.12 + 0.76 * bk.x);
  float deep = mix(14.0, 70.0, bk.y) + (jx - 0.5 * jl) * mix(-0.035, 0.035, bk.z) + (fbm3(vec2(g.x * 0.0045, v * 0.012) + bh.zw * 30.0) - 0.5) * 34.0;
  float r = length(vec2(v - mid, deep));
  float year = mix(1.2, 2.2, bh.z);
  float rc = r / year;
  rc += (vnoise(vec2(rc * 0.31, bh.w * 60.0)) - 0.5) * 1.6;       // good and bad years
  float rf = fract(rc);
  vec2 rh = hash22(vec2(floor(rc), plank * 7.0 + joint));
  // how steeply the saw met the rings: flat cuts spread each year over a wide stretch
  float slant = abs(v - mid) / max(r, 1.0);
  float wideYear = year / max(slant, 0.12);
  float seeYear = 1.0 - smoothstep(0.25, 0.6, pixMm / wideYear);
  // spring wood (vessels) from 0, summer wood dense and darker towards 1
  float spring = 1.0 - smoothstep(0.10, 0.42 + 0.15 * rh.x, rf) + smoothstep(0.97, 1.0, rf);
  float summer = smoothstep(0.35, 0.92, rf) * (1.0 - smoothstep(0.96, 1.0, rf)) * (0.35 + 0.65 * rh.y);
  spring = mix(0.35, spring, seeYear);
  summer = mix(0.28, summer, seeYear);
  // ---- fibres: fine streaks many times longer than wide
  float seeF = 1.0 - smoothstep(0.1, 0.45, pixMm);
  float fine = (0.6 * grain(vec2(g.x * 0.09, v * 2.3) + bh.xy * 900.0) + 0.4 * mix(0.5, grain(vec2(g.x * 0.21, v * 6.1) + bh.yx * 700.0), seeF)) - 0.5;
  float broad = fbm3(vec2(g.x * 0.004, v * 0.16) + bh.zw * 70.0) - 0.5;
  float cloud = fbm3(vec2(g.x * 0.006, v * 0.02) + bh.yx * 20.0) - 0.5;
  // ---- vessels
  float soft = clamp(pixMm / 0.24, 0.08, 0.5), e1, e2;
  float p1 = vessels(vec2(g.x, v), vec2(4.2, 0.19), 3.0 + bh.x * 50.0, 0.05 + 0.55 * spring, soft, e1);
  float p2 = vessels(vec2(g.x, v + 0.17), vec2(2.3, 0.14), 9.0 + bh.y * 50.0, 0.05 + 0.34 * spring + 0.10 * summer, soft * 1.5, e2);
  float seeP = 1.0 - smoothstep(0.12, 0.5, pixMm);
  float pores = mix(0.16 + 0.22 * spring, max(p1, 0.7 * p2), seeP);
  // ---- pith rays, seen end on: short, a shade darker, lens shaped
  float ray = smoothstep(0.80, 0.90, grain(vec2(g.x * 0.35, v * 4.0) + 31.0)) * (1.0 - smoothstep(0.2, 0.5, pixMm));
  vec3 earlyC = vec3(0.80, 0.675, 0.505), lateC = vec3(0.655, 0.51, 0.355);
  vec3 c = mix(earlyC, lateC, clamp(0.22 + 0.40 * summer + 0.5 * fine + 0.5 * broad + 0.35 * cloud, 0.0, 1.0));
  c *= 1.0 - pores * vec3(0.19, 0.235, 0.28);
  c *= 1.0 - ray * vec3(0.05, 0.06, 0.07);
  c *= vec3(1.0) + (ph.w - 0.5) * vec3(0.13, 0.16, 0.2) + (bh.w - 0.5) * vec3(0.10, 0.12, 0.14);
  // ---- seams: a dark gap, edges eased
  vec4 sm = smoothstep(0.0, 0.16 + pixMm, vec4(py, pw - py, jx, jl - jx));
  float seam = sm.x * sm.y * sm.z * sm.w;
  c *= mix(0.22, 1.0, seam);
  alb = toLin(c);
  // lacquer lies thin: it sinks into the vessels and swells with the summer wood
  float round_ = smoothstep(0.0, 0.8, pw - py) - smoothstep(0.0, 0.8, py);
  grad = vec2(0.0, (e1 * 0.05 + e2 * 0.02) * seeP + fine * 0.02 - round_ * 0.12 + broad * 0.012);
  // a table top is never quite flat: the mirror image of a window wavers
  grad += (vnoised(pmm / 47.0).yz * vec2(0.6, 1.0) + vnoised(pmm / 13.0 + 7.0).yz * 0.35) * 0.012;
  gloss = 0.85 * (1.0 - 0.45 * pores) * mix(0.3, 1.0, seam);
  rough = 0.23 + 0.08 * (cloud + 0.5) + 0.16 * pores;
}
`;
