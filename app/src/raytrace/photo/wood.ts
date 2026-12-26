/**
 * The program's wooden table for a photo: the same boards (render/shaders/surface.ts kind 1: their width, joints, tone and lacquer),
 * but with the grain a real oak board has when one looks closely. Each board is cut from a log that lies a little askew: the year
 * rings are cylinders, and where the saw meets them they show as lines along the edges and as arches in the middle. Oak grows a row
 * of wide vessels every spring; cut open lengthwise they are the fine dark dashes, crowded along each ring. Sizes are real ones: a
 * vessel is 0.05-0.2 mm wide, so the table is painted at the scale of the picture (table.ts `tiles`) and nothing here is widened to show.
 * From very near (NEAR) one no longer sees streaks but what they are made of: rows of short, nearly black pores in calm wood, each a chain of
 * cells with a hard end and a lip that takes the light, small pale flecks, and the dark line where a year ends. That comes in by itself.
 */

import { WEAR_WOOD } from './wear';

/** What any wood is painted from. */
export const WOOD_PARTS = /* glsl */ `
${WEAR_WOOD}
/** Value noise that never repeats (vnoise comes round after 256 cells: a few centimetres of fibres). */
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
/** How much of a texel pix wide the strip from -w to w covers, seen from y. */
float covers(float y, float w, float pix) { return clamp((min(y + 0.5 * pix, w) - max(y - 0.5 * pix, -w)) / pix, 0.0, 1.0); }
/**
 * One layer of vessels the saw has opened: thin strokes along the grain, at most one in each cell of len x wid mm, wide.x..wide.y mm
 * across. Many are short and a few are long; they narrow to nothing at both ends, are a little uneven and here and there grown shut.
 * How dark each is differs: some are shallow, some are deep and full of old polish. edge: which side of the stroke, -1..1.
 */
float vessels(vec2 g, vec2 cell, vec2 wide, float seed, float dense, float pix, out float edge) {
  float row = floor(g.y / cell.y), x = g.x / cell.x + hash12(vec2(row, seed)) * 7.0;
  vec2 id = vec2(floor(x), row);
  vec4 h = hash42(id + seed * 31.0), k = hash42(id.yx + seed * 17.0 + 5.0);
  edge = 0.0;
  if (h.x > dense) return 0.0;
  float long_ = 0.5 * mix(0.14, 1.0, h.y * h.y);                 // half its length, in cells
  float along = (fract(x) - mix(long_, 1.0 - long_, h.z)) / long_;
  if (abs(along) >= 1.0) return 0.0;
  // (a short one is a thin one: it only just broke the surface)
  float w = 0.5 * mix(wide.x, wide.y, h.w * h.w * smoothstep(0.0, 0.5, h.y)) * sqrt(1.0 - along * along) * (0.7 + 0.6 * grain(vec2(g.x * 2.1, row * 7.3 + seed)));
  float y = g.y - (row + 0.5) * cell.y - (k.x - 0.5) * max(0.0, cell.y - wide.y) - along * (k.y - 0.5) * 0.35 * cell.y;
  float shut = smoothstep(0.16, 0.34, grain(vec2(g.x * 0.9 + k.z * 60.0, row * 3.1)));
  float a = covers(y, w, max(pix, 0.012)) * shut;
  edge = a * clamp(y / max(w, 0.01), -1.0, 1.0);
  return a * mix(0.22, 1.0, k.w * k.w);
}
/** A hair scratch in the varnish: at most one in each cell of so many mm, in any direction. */
float scratch(vec2 p, float cell, float seed, float pix) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed);
  if (h.x > 0.45) return 0.0;
  float a = h.y * 6.283, l = cell * (0.08 + 0.3 * h.z * h.z);
  vec2 d = vec2(cos(a), sin(a)), q = p - (id + 0.5) * cell;
  float t = dot(q, d), y = dot(q, vec2(-d.y, d.x)) + 0.004 * t * t * (h.w - 0.5);
  return covers(y, 0.02, max(pix, 0.04)) * (1.0 - smoothstep(0.6, 1.0, abs(t) / l)) * h.w;
}
`;

/** From this many mm for a texel on (a picture has 1.6 of them to a pixel) the pores are drawn one by one, and at the second all of them are. Further off nothing changes but the rounding of a few pixels (docs/RAYTRACING.md). */
const NEAR = [0.070, 0.054] as const;
/** What is only seen from near (on dark wood from a little further off too: its pores are what is sharp about it, places/varnish.ts). */
export const CLOSE = /* glsl */ `
/**
 * Pores as they are: at most one in each cell of len x wid mm. It is one vessel cut open: as wide along its length, blunt at its ends, and made of cells of
 * half a mm to a mm one behind the other, so here and there it is closed. x: how much of the texel it covers, y: its side towards the light, z: its slope.
 */
vec3 pore(vec2 g, vec2 cell, vec2 wide, float seed, float dense, float pix) {
  float row = floor(g.y / cell.y), x = g.x / cell.x + hash12(vec2(row, seed)) * 7.0;
  vec2 id = vec2(floor(x), row);
  vec4 h = hash42(id + seed * 13.0), k = hash42(id.yx + seed * 29.0 + 3.0);
  if (h.x > dense) return vec3(0.0);
  float half_ = 0.5 * mix(0.16, 0.92, h.y * h.y), along = (fract(x) - mix(half_, 1.0 - half_, h.z)) / half_;
  if (abs(along) >= 1.0) return vec3(0.0);
  float t = g.x / mix(0.45, 1.6, k.z * k.z) + k.x * 90.0 + 0.5 * grain(vec2(g.x * 1.1, row + 9.0)), part = fract(t), n = floor(t);
  vec4 c = hash42(vec2(n, row * 3.0 + seed));
  // (every sixth cell is closed; between two of them a wall is left, mostly too thin to see)
  float wall = 0.03 + 0.16 * c.y * c.y * c.y, open_ = step(0.16, c.x) * mix(mix(0.45, 1.0, c.y), 1.0, smoothstep(0.0, wall, min(part, 1.0 - part)));
  float w = 0.5 * mix(wide.x, wide.y, h.w) * smoothstep(1.0, 0.55, abs(along)) * (0.72 + 0.30 * c.z + 0.55 * (grain(vec2(g.x * 6.0, row * 5.0 + seed)) - 0.5));
  float y = g.y - (row + 0.5) * cell.y - (k.x - 0.5) * max(0.0, cell.y - wide.y) - along * (k.y - 0.5) * 0.4 * cell.y - (c.w - 0.5) * 0.2 * wide.x - (grain(vec2(g.x * 2.3, row * 3.0 + seed + 5.0)) - 0.5) * 0.10;
  float px = max(pix, 0.012), a = covers(y, w, px) * open_;
  return vec3(a * mix(0.55, 1.0, k.w), clamp((min(y + 0.5 * px, w + 0.05) - max(y - 0.5 * px, w)) / px, 0.0, 1.0) * open_, a * clamp(y / max(w, 0.01), -1.0, 1.0));
}
`;

export const WOOD = /* glsl */ `${WOOD_PARTS.slice(0, -1)}${CLOSE.slice(0, -1)}
uniform float u_whole; // 1: a picture of the whole table that is as fine as one from near (photo/fine.ts): from further off one still sees the streaks
void photoWood(vec2 pmm, vec2 pc, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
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
  rc += (vnoise(vec2(rc * 0.31, bh.w * 60.0)) - 0.5) * 2.4;       // good and bad years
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
  // ---- vessels: crowded where a year begins, few in its summer wood; some stretches of a board have more than others
  float rich = 0.45 + 1.1 * fbm3(vec2(g.x * 0.012, v * 0.05) + bh.wx * 90.0), e1, e2, e3;
  float p1 = vessels(vec2(g.x, v), vec2(5.6, 0.21), vec2(0.06, 0.19), 3.0 + bh.x * 50.0, 0.012 + 0.62 * spring * spring * rich, pixMm, e1);
  float p2 = vessels(vec2(g.x, v + 0.17), vec2(13.0, 0.15), vec2(0.04, 0.11), 9.0 + bh.y * 50.0, 0.05 + 0.40 * spring * rich, pixMm, e2);
  float p3 = vessels(vec2(g.x, v + 0.31), vec2(2.6, 0.10), vec2(0.03, 0.07), 14.0 + bh.z * 50.0, 0.16 + 0.25 * summer + 0.3 * spring, pixMm, e3);
  float seeP = 1.0 - smoothstep(0.14, 0.5, pixMm);
  float pores = mix(0.012 + 0.105 * spring * rich, max(max(p1, 0.8 * p2), 0.6 * p3), seeP);
  // ---- pith rays. Where the saw ran along them (the years stand upright in the board) they are pale, glossy flecks across the grain;
  // elsewhere they are cut off short: thin dark lenses
  float upright = smoothstep(0.80, 0.97, slant);
  float fleck = upright * smoothstep(0.60, 0.85, grain(vec2(g.x * 1.15 + v * 0.5 + 6.0 * vnoise(vec2(v * 0.13, g.x * 0.03)), v * 0.42 + bh.x * 300.0)) + 0.30 * fine + 0.25 * (vnoise(vec2(g.x * 0.03, v * 0.06) + bh.zy * 80.0) - 0.6)) * (1.0 - smoothstep(0.3, 1.2, pixMm));
  float e4, lens = (1.0 - upright) * vessels(vec2(g.x, v + 0.4), vec2(14.0, 0.9), vec2(0.05, 0.16), 21.0 + bh.w * 50.0, 0.16, pixMm, e4) * seeP;
  pores *= 1.0 - 0.75 * fleck;
  vec3 earlyC = vec3(0.80, 0.675, 0.505), lateC = vec3(0.655, 0.51, 0.355);
  vec3 c = mix(earlyC, lateC, clamp(0.20 + 0.30 * summer + 0.36 * fine + 0.46 * broad + 0.55 * cloud, 0.0, 1.0));
  c *= 1.0 - pores * vec3(0.43, 0.60, 0.74);
  c *= 1.0 - lens * vec3(0.20, 0.25, 0.28);
  c *= 1.0 + fleck * vec3(0.024, 0.027, 0.03);
  // (single fibres, between the vessels)
  float hair = grain(vec2(g.x * 0.13, v * 9.0) + bh.yz * 500.0) + 0.6 * grain(vec2(g.x * 0.3, v * 17.0) + bh.zx * 400.0) - 0.8;
  c *= 1.0 + hair * vec3(0.10, 0.12, 0.14) * (1.0 - smoothstep(0.05, 0.22, pixMm));
  float near = 1.0 - smoothstep(${NEAR[1].toFixed(3)}, ${NEAR[0].toFixed(3)}, pixMm);
  vec3 q = vec3(0.0);
  if (near > 0.0) {
    // the rows: a year begins with two or three of them close together, and has hardly any for the rest of it
    float crowd = spring * spring * rich, by = v + 0.12 * (grain(vec2(g.x * 0.7, v * 1.9) + bh.xw * 200.0) - 0.5);
    vec3 a1 = pore(vec2(g.x, by), vec2(4.6, 0.38), vec2(0.10, 0.23), 41.0 + bh.x * 50.0, 0.03 + 1.25 * crowd, pixMm), a2 = pore(vec2(g.x, by + 0.13), vec2(2.7, 0.29), vec2(0.07, 0.16), 47.0 + bh.y * 50.0, 0.05 + 1.05 * crowd, pixMm);
    vec3 a3 = pore(vec2(g.x, by + 0.29), vec2(1.3, 0.17), vec2(0.03, 0.08), 53.0 + bh.z * 50.0, 0.10 + 0.22 * summer, pixMm);
    q = a1.x > a2.x ? a1 : a2;
    q.y = max(a1.y, a2.y) * (1.0 - q.x);
    // calm wood between them: the streaks were what one sees of the pores from further off
    vec3 calm_ = mix(earlyC, lateC, clamp(0.20 + 0.30 * summer * mix(0.3, 1.0, grain(vec2(g.x * 0.05, rc * 1.3))) + (0.17 + 0.17 * u_whole) * fine + 0.46 * broad + 0.55 * cloud, 0.0, 1.0));
    float felt = grain(vec2(g.x * 1.6, v * 11.0) + bh.zy * 300.0) + 0.7 * grain(vec2(g.x * 3.7, v * 19.0) + bh.yx * 200.0) - 0.85;
    calm_ *= 1.0 + felt * vec3(0.085, 0.10, 0.115);
    // where a year ends the wood is dense: a thin line, dark on one side only
    calm_ *= 1.0 - 0.10 * seeYear * smoothstep(0.62, 0.95, rf) * (1.0 - smoothstep(0.95, 1.0, rf)) * rh.y * smoothstep(0.25, 0.75, grain(vec2(g.x * 0.09 + rh.x * 50.0, v * 0.8))) * vec3(0.8, 1.0, 1.15);
    // flecks: rays the saw cut through, small and pale where they stand up, thin and brown where they lie along
    float spot = smoothstep(0.70, 0.86, grain(vec2(g.x * 0.95 + v * 0.45, v * 1.9) + bh.wz * 250.0)) * smoothstep(0.35, 0.65, grain(vec2(g.x * 0.12, v * 0.3) + bh.xz * 90.0));
    calm_ *= 1.0 + spot * (1.0 - 0.75 * u_whole) * vec3(0.07, 0.08, 0.09) + fleck * vec3(0.012, 0.014, 0.016);
    calm_ *= 1.0 - lens * vec3(0.22, 0.28, 0.32);
    calm_ = mix(calm_, calm_ * vec3(0.72, 0.62, 0.54), 0.8 * a3.x);
    // old polish and dust in the pores: dark, with hardly any of the wood's colour left; the lip is wood that was planed thin
    calm_ = mix(calm_, vec3(0.47, 0.32, 0.20) * (0.78 + 0.44 * grain(vec2(g.x * 3.0, v * 4.0))), 0.66 * q.x) * (1.0 + 0.12 * q.y);
    c = mix(c, calm_, near);
    pores = mix(pores, max(q.x, 0.4 * a3.x), near);
  }
  // no two boards are of the same tree: lighter and darker, redder and more yellow
  c *= vec3(1.0) + (ph.w - 0.5) * vec3(0.13, 0.16, 0.2) + (bh.w - 0.5) * vec3(0.15, 0.17, 0.19) + (bk.w - 0.5) * vec3(0.05, -0.01, -0.06);
  // ---- seams: a dark gap, edges eased
  vec4 sm = smoothstep(0.0, 0.16 + pixMm, vec4(py, pw - py, jx, jl - jx));
  float seam = sm.x * sm.y * sm.z * sm.w;
  c *= mix(0.22, 1.0, seam);
  // lacquer lies thin: it sinks into the vessels and swells with the summer wood
  float round_ = smoothstep(0.0, 0.8, pw - py) - smoothstep(0.0, 0.8, py);
  grad = vec2(0.0, (e1 * 0.09 + e2 * 0.05) * seeP + fine * 0.02 - round_ * 0.12 + broad * 0.012);
  if (near > 0.0) {
    // (the varnish sinks into each pore and has a skin of its own)
    grad.y = mix(grad.y, 0.34 * q.z - 0.10 * q.y + fine * 0.012 - round_ * 0.12, near);
    grad += near * (vnoised(pmm / 1.7 + 3.0).yz * 0.5 + vnoised(pmm / 0.6 + 9.0).yz * 0.3) * 0.022;
  }
  // a table top is never quite flat: the mirror image of a window wavers
  grad += (vnoised(pmm / 47.0).yz * vec2(0.6, 1.0) + vnoised(pmm / 13.0 + 7.0).yz * 0.35) * 0.012;
  // (the varnish fills a vessel only partly: it hardly shines. Wiped a thousand times, the rest is satin, with a few hair scratches)
  float worn = scratch(pmm, 71.0, 2.0, pixMm) + scratch(pmm + 31.0, 43.0, 8.0, pixMm);
  gloss = 0.50 * (1.0 - 0.75 * pores) * (1.0 + 0.08 * fleck) * (1.0 - 0.3 * worn) * mix(0.3, 1.0, seam);
  rough = 0.40 + 0.08 * (cloud + 0.5) - 0.05 * summer + 0.2 * pores + 0.12 * worn;
  if (u_lived > 0.5) livedIn(pmm, pc, vec4(py, pw - py, jx, jl - jx), plank, pixMm, c, grad, gloss, rough);
  alb = toLin(c);
}
`;
