/**
 * The dark varnished table for a photo (its boards and stain: render/shaders/darkWood.ts). What makes it look real is the varnish: a broad, soft
 * shine that takes the colour out of the wood, wavers, is duller where hands and cloths went, and shows every scratch and dent that one does
 * not see beside it. Dark wood also shows dust, as pale specks finer than a pixel or two. All of it from numbers, sizes in mm as on real tables.
 */
import { DARK_WOOD } from '../../../render/shaders/darkWood';
import { CLOSE, WOOD_PARTS } from '../wood';

/** Needs hash42. */
export const SPECKS = /* glsl */ `
/** Specks of dust: at most one in each cell of so many mm, of r.x to r.y mm radius, uneven. How much of the texel it covers. */
float specks(vec2 p, float cell, vec2 r, float seed, float dense, float pix) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.3 + 9.0);
  if (h.x > dense) return 0.0;
  float size = mix(r.x, r.y, h.y * h.y * h.y);
  vec2 q = p - (id + mix(vec2(0.25), vec2(0.75), h.zw)) * cell;
  q = mat2(cos(6.28 * k.x), -sin(6.28 * k.x), sin(6.28 * k.x), cos(6.28 * k.x)) * q * vec2(1.0, 1.0 + 1.5 * k.y);
  // (smaller than a texel: it only tints it)
  float w = max(size, 0.6 * pix);
  return (1.0 - smoothstep(0.6 * w, 1.2 * w, length(q))) * min(1.0, size * size / (w * w)) * (0.5 + 0.5 * k.z);
}
`;

export const VARNISHED = /* glsl */ `
${WOOD_PARTS}
${CLOSE}
${DARK_WOOD}
${SPECKS}/** Something small fell on it or was pushed over it: a short bent groove, broad at one end. Returns how much of it is here and its slope. */
vec3 nick(vec2 p, float cell, float seed, float dense, float pix) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.9 + 3.0);
  if (h.x > dense) return vec3(0.0);
  float a = h.y * 6.283, l = mix(0.5, 3.6, h.z * h.z);
  vec2 d = vec2(cos(a), sin(a)), n = vec2(-d.y, d.x), q = p - (id + mix(vec2(0.3), vec2(0.7), k.xy)) * cell;
  float t = dot(q, d) / l, y = dot(q, n) + (h.w - 0.5) * 0.22 * l * t * t + (vnoise(vec2(t * l * 1.3, h.w * 90.0)) - 0.5) * 0.35;
  if (abs(t) >= 1.0) return vec3(0.0);
  float w = mix(0.07, 0.32, k.z * k.z) * sqrt(1.0 - t * t) * (0.65 + 0.5 * t) * (0.45 + 1.1 * vnoise(vec2(t * l * 2.6 + 7.0, h.w * 70.0))) + 0.01;
  float s = covers(y, w, max(pix, 0.05));
  return vec3(s, n * (s * clamp(y / w, -1.0, 1.0) * 0.45));
}
void photoVarnished(vec2 pmm, vec2 pc, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  vec2 g;
  float board, joint, tone;
  vec3 c = darkBase(pmm, g, board, joint, tone);
  vec4 bh = hash42(vec2(board, 83.0));
  // (fibres run round what was a twig or a bump, close up here and apart there: never side by side like combed hair)
  g.y += (vnoise(vec2(g.x * 0.021, g.y * 0.09) + bh.zx * 30.0) - 0.5) * 2.6 + (vnoise(vec2(g.x * 0.06, g.y * 0.31) + bh.yw * 30.0) - 0.5) * 1.0 + (vnoise(vec2(g.x * 0.19, g.y * 0.9) + bh.xw * 30.0) - 0.5) * 0.4;
  // ---- fibres, and pores: short, fine and everywhere (this wood has no rings of them as oak has), filled with stain
  float fine = 0.6 * grain(vec2(g.x * 0.07, g.y * 1.7) + bh.xy * 900.0) + 0.4 * mix(0.5, grain(vec2(g.x * 0.19, g.y * 5.3) + bh.yx * 700.0), 1.0 - smoothstep(0.1, 0.45, pixMm)) - 0.5;
  float rich = 0.35 + 1.2 * fbm3(vec2(g.x * 0.010, g.y * 0.06) + bh.wx * 90.0), e1, e2;
  float p1 = vessels(g, vec2(4.2, 0.34), vec2(0.05, 0.15), 3.0 + bh.x * 50.0, 0.42 * rich, pixMm, e1);
  float p2 = vessels(g + vec2(0.0, 0.21), vec2(7.5, 0.22), vec2(0.03, 0.09), 9.0 + bh.y * 50.0, 0.36 * rich, pixMm, e2);
  float seeP = 1.0 - smoothstep(0.14, 0.5, pixMm), pores = mix(0.06 * rich, max(p1, 0.8 * p2), seeP);
  // (short torn fibres where the plane pulled at the grain)
  fine += 0.75 * (grain(vec2(g.x * 0.33, g.y * 2.4) + bh.zw * 600.0) - 0.5) * smoothstep(0.42, 0.62, vnoise(vec2(g.x * 0.03, g.y * 0.11) + bh.xw * 40.0));
  // (clear in some places and drowned in stain in others)
  fine *= mix(0.35, 1.35, smoothstep(0.34, 0.62, fbm3(vec2(g.x * 0.014, g.y * 0.05) + bh.wy * 50.0)));
  // (and each streak ends somewhere)
  fine *= mix(0.45, 1.25, smoothstep(0.30, 0.66, vnoise(vec2(g.x * 0.055, g.y * 0.55) + bh.wz * 80.0)));
  c *= 1.0 + 0.55 * fine;
  c *= 1.0 - pores * vec3(0.42, 0.46, 0.50);
  // (single open pores and single fibres, sharp where the card is sharp: without them the grain looks out of focus beside it)
  float seeQ = 1.0 - smoothstep(0.24, 0.44, pixMm), crowd = clamp(rich * mix(0.55, 1.25, vnoise(vec2(g.x * 0.04, g.y * 0.35) + bh.zx * 70.0)), 0.0, 1.0);
  vec3 q1 = pore(g, vec2(3.4, 0.62), vec2(0.10, 0.26), 41.0 + bh.x * 50.0, 0.50 * crowd, pixMm), q2 = pore(g + vec2(0.7, 0.23), vec2(1.9, 0.40), vec2(0.06, 0.15), 47.0 + bh.y * 50.0, 0.44 * crowd, pixMm);
  vec3 q = (q1.x > q2.x ? q1 : q2) * seeQ;
  float hair_ = (grain(vec2(g.x * 0.45, g.y * 4.4) + bh.yz * 500.0) - 0.5) * (1.0 - smoothstep(0.16, 0.36, pixMm)) + 0.7 * (grain(vec2(g.x * 0.9, g.y * 9.0) + bh.xw * 400.0) - 0.5) * (1.0 - smoothstep(0.07, 0.20, pixMm));
  c *= 1.0 + 0.26 * hair_;
  c *= 1.0 - 0.62 * q.x;
  // (the lip of a pore is planed thin and took less stain; it makes up for the light the pores take)
  c *= 1.0 + 0.30 * q.y * (1.0 - q.x) * seeQ + 0.045 * crowd * seeQ;
  // (a joint opens here and there and is filled up elsewhere)
  float shut = 1.0 - (1.0 - smoothstep(0.0, 0.12 + pixMm, joint)) * smoothstep(0.50, 0.72, vnoise(vec2(pmm.x * 0.013, board * 7.0 + 0.5)));
  c *= mix(0.72, 1.0, shut);
  // ---- the varnish: thick enough to fill nearly everything, never quite flat
  grad = vec2(0.0, (e1 * 0.05 + e2 * 0.03) * seeP + 0.12 * q.z + (fine + hair_) * 0.016 + (1.0 - shut) * 0.05);
  grad += (vnoised(pmm / 61.0).yz * vec2(0.7, 1.0) + vnoised(pmm / 17.0 + 7.0).yz * 0.4 + vnoised(pmm / 4.3 + 3.0).yz * 0.22) * 0.013;
  float wiped = fbm3(pmm * vec2(0.012, 0.02) + 12.0 + u_wearSeed) - 0.5, touched = fbm3(pmm * 0.045 + 40.0 + u_wearSeed) - 0.5;
  gloss = 0.70 * (1.0 - 0.35 * pores) * mix(0.6, 1.0, shut);
  rough = 0.43 + 0.18 * wiped + 0.12 * touched + 0.10 * pores;
  if (u_lived > 0.5) {
    livedIn(pmm, pc, vec4(1e3), board, pixMm, c, grad, gloss, rough);
    float far_ = calm(pc), key = u_wearSeed;
    // hair scratches of years of wiping, and a few that went through the varnish: those are pale
    float hair = scratch(pmm, 19.0, 2.0 + key, pixMm) + scratch(pmm + 31.0, 27.0, 8.0 + key, pixMm) + scratch(pmm + 11.0, 44.0, 15.0 + key, pixMm);
    float cut = dragged(pmm + 71.0, 92.0, 91.0 + key, 0.5, pixMm) * far_;
    // and coarse ones: a box or a pan was pushed over it
    cut = max(cut, dragged(pmm / 2.1 + 17.0, 61.0, 97.0 + key, 0.62, pixMm / 2.1) * far_);
    c += (0.05 * hair * (0.4 + 0.6 * far_) + 0.13 * cut) * vec3(1.0, 0.80, 0.62);
    gloss *= 1.0 - 0.5 * min(1.0, hair) - 0.55 * min(1.0, cut);
    vec3 hit = nick(pmm, 33.0, 51.0 + key, 0.40, pixMm) + nick(pmm + 13.0, 71.0, 57.0 + key, 0.75, pixMm) + nick(pmm + 29.0, 17.0, 63.0 + key, 0.22, pixMm);
    // (a few that one can feel: something heavy or a corner)
    hit += (nick(pmm / 2.6 + 7.0, 27.0, 71.0 + key, 0.5, pixMm / 2.6) + nick(pmm / 1.7 + 19.0, 23.0, 79.0 + key, 0.42, pixMm / 1.7)) * far_;
    hit *= mix(0.35, 1.0, far_);
    grad += hit.yz;
    c *= 1.0 - 0.35 * hit.x;
    gloss *= 1.0 - 0.55 * hit.x;
    rough += 0.10 * hair + 0.12 * cut;
    // dust, more of it further from the card (somebody wiped the place with a hand), and a few crumbs
    float some = mix(0.5, 1.0, far_) * (0.55 + 0.9 * fbm3(pmm * 0.02 + 5.0 + key));
    float dust = max(specks(pmm, 1.7, vec2(0.02, 0.13), 21.0 + key, 0.34 * some, pixMm), specks(pmm + 5.0, 13.0, vec2(0.07, 0.30), 33.0 + key, 0.30 * some, pixMm));
    c = mix(c, vec3(0.60, 0.575, 0.54), 0.62 * dust);
    gloss *= 1.0 - 0.8 * dust;
  }
  // (tilt and roughness are kept in steps of 1/255: without this the shine has contours like a map)
  vec4 even = hash42(pmm / pixMm) - 0.5;
  grad += 0.0078 * even.xy;
  rough += 0.005 * even.z;
  alb = toLin(max(c, vec3(0.02)));
}
`;
