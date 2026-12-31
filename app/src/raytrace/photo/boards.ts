/**
 * The dark wooden table of a photo for cards with `Project.woodAs` (RND-232; places/varnish.ts is what older cards keep), and what it shares
 * with the pale one (birch.ts). The same boards in the same places and, on the whole, of the same colour as before, but cut from a log: the
 * year rings are cylinders round a pith that lies askew and wavers, so that where the saw meets them they are long lines that run the length
 * of the board and close into arches. The pores are short, fine, faint and many, and lie along the fibres. On top a varnish whose sheen is
 * uneven, with hair scratches one sees only against the light. All sizes in mm; no cup rings (they looked drawn), nothing darker than old
 * polish in a pore.
 */
import { DARK_WOOD } from '../../render/shaders/darkWood';
import { SPECKS } from './places/varnish';
import { WOOD_PARTS } from './wood';

/** Needs WOOD_PARTS (grain, covers, vessels, scratch) and NOISE. */
const LOG = /* glsl */ `
struct Grain { float early; float late; float knot; float ring; float v; float quarter; };
/**
 * A board out of its log. x: mm along (runs on for ever), y: mm across the board, bw: its width, xx: mm from its middle, id: which board.
 * early, late: how much of the wood a year begins with and ends with is here (0..1); v: across the fibres as they wander and go round a knot.
 */
Grain logAt(float x, float y, float xx, float bw, vec2 id, float pix) {
  vec4 h = hash42(id * vec2(1.0, 7.0) + vec2(19.0, 3.0)), k = hash42(id.yx * vec2(5.0, 1.0) + vec2(2.0, 61.0));
  Grain r;
  r.knot = 0.0;
  r.ring = 0.0;
  // the fibres: slow bends, smaller ones, and a slight raggedness that keeps any line from being ruled
  float v = y + (fbm3(vec2(x * 0.0042 + h.x * 40.0, y * 0.007 + h.y * 9.0)) - 0.5) * 15.0 + (vnoise(vec2(x * 0.019, y * 0.045 + h.z * 30.0)) - 0.5) * 2.6 + (vnoise(vec2(x * 0.11, y * 0.5 + h.w * 30.0)) - 0.5) * 0.45;
  r.v = v;
  // the pith: under a flat sawn board, off to the side of a quarter sawn one
  r.quarter = step(0.66, h.y);
  float pith = r.quarter > 0.5 ? (h.x < 0.5 ? -110.0 - 60.0 * h.z : bw + 110.0 + 60.0 * h.z) : bw * mix(0.18, 0.82, h.x);
  pith += (vnoise(vec2(xx * 0.004, h.w * 80.0)) - 0.5) * 26.0 + (k.z - 0.5) * 0.04 * xx;
  // (how deep under the face the pith lies: it grows or falls along the board, so that the arches of a stretch all point one way; where it
  // wavers back now and then an eye closes in them)
  float raw = mix(16.0, 52.0, h.z) + (h.w < 0.5 ? -1.0 : 1.0) * mix(0.09, 0.17, fract(h.w * 7.0)) * xx + (fbm3(vec2(xx * 0.0048 + k.w * 30.0, h.x * 50.0)) - 0.5) * 30.0 + (vnoise(vec2(xx * 0.021, h.y * 70.0)) - 0.5) * 5.0;
  float deep = r.quarter > 0.5 ? 14.0 : min(7.0 + 0.5 * (raw + sqrt(raw * raw + 120.0)), 95.0 + 0.04 * raw);
  float rad = length(vec2(v - pith, deep));
  float year = mix(1.9, 3.4, k.y);
  float rc = rad / year;
  // good years and bad ones, and no ring is smooth
  rc += (vnoise(vec2(rc * 0.29, h.w * 60.0)) - 0.5) * 3.1 + (vnoise(vec2(rc * 0.83, h.z * 60.0)) - 0.5) * 0.7 + (grain(vec2(x * 0.32, v * 0.9) + h.xy * 300.0) - 0.5) * 0.11;
  float f = fract(rc);
  vec2 rh = hash22(vec2(floor(rc), id.x * 7.0 + id.y));
  float aa = clamp(pix * max(abs(v - pith) / max(rad, 1.0), 0.12) / year, 0.012, 0.5);
  float w = 0.16 + 0.2 * rh.x;
  float early = 1.0 - smoothstep(0.55 * w, 1.35 * w + aa, f) + smoothstep(1.0 - 1.5 * aa - 0.02, 1.0, f);
  float late = smoothstep(0.30, 0.94, f) * (1.0 - smoothstep(1.0 - 1.5 * aa - 0.03, 1.0, f)) * (0.2 + 0.8 * rh.y) * (0.45 + 1.1 * vnoise(vec2(x * 0.011 + rh.x * 40.0, floor(rc) * 3.7)));
  float blur = smoothstep(0.22, 0.5, aa);
  r.early = mix(min(early, 1.0), 0.3, blur);
  r.late = mix(late, 0.22, blur);
  return r;
}
`;

/** What both wooden tables have. Needs WOOD_PARTS. */
export const BOTH = /* glsl */ `
/** Streaks of fibres, three sizes, each many times longer than wide; -0.5..0.5 or so. */
float fibresAt(float x, float v, vec2 seed, float pix) {
  float a = grain(vec2(x * 0.022, v * 0.75) + seed * 900.0) - 0.5;
  float b = (grain(vec2(x * 0.075, v * 2.4) + seed.yx * 700.0) - 0.5) * (1.0 - smoothstep(0.25, 0.7, pix));
  float c = (grain(vec2(x * 0.26, v * 7.5) + seed * 500.0) - 0.5) * (1.0 - smoothstep(0.07, 0.22, pix));
  return 0.5 * a + 0.33 * b + 0.3 * c;
}
/** Hair scratches of years of wiping: they change only how the light glances off. */
float hairs(vec2 p, float pix) {
  return min(1.0, scratch(p, 17.0, 4.0, pix) + scratch(p + 7.0, 23.0, 12.0, pix) + scratch(p + 19.0, 31.0, 21.0, pix) + scratch(p + 3.0, 53.0, 27.0, pix));
}

/**
 * The knot a table in three has, one for the whole of it and well away from the card (it must not draw the eye): where it is on the table,
 * mm, and its radius (0: this table has none).
 */
vec3 tableKnot() {
  vec4 h = hash42(vec2(u_wearSeed, 517.0));
  if (h.x > 0.3) return vec3(0.0);
  float a = -3.14159 * mix(0.15, 0.85, h.y);
  return vec3(laid(u_mid + mix(220.0, 360.0, h.z) * vec2(cos(a), sin(a))), mix(2.4, 4.0, h.w));
}
/** How much of the way to the knot (across) the fibres are drawn together: they part some 30 mm before it and close again behind it. e: from the knot, mm. */
float knotPull(vec2 e) { vec2 q = e / vec2(34.0, 15.0); return 0.82 * exp(-dot(q, q)); }
/** The knot itself, in the same parted wood. x: how much of it is here, y: its own rings, -1..1 (dark in the middle and along its rim), z: the dense wood round it. */
vec3 knotAt(vec2 e, float R, float pix) {
  float q = length(e / vec2(1.4, 1.0)) / R + 0.30 * (vnoise(e * 0.45 + 7.0) - 0.5) + 0.10 * (vnoise(e * 1.7) - 0.5);
  float rings = 0.22 * sin(q * 13.0 + 4.0 * vnoise(e * 0.6)) * smoothstep(0.2, 0.6, q) - 0.5 * (1.0 - smoothstep(0.1, 0.7, q)) - 0.3 * smoothstep(0.65, 0.95, q);
  return vec3(1.0 - smoothstep(0.82, 1.15 + pix / R, q), rings, exp(-q * q * 0.35));
}`;

export const OLD_BOARDS = /* glsl */ `${WOOD_PARTS}${DARK_WOOD}${SPECKS}${BOTH}${LOG}
void photoOldBoards(vec2 pmm, vec2 pc, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  vec2 g;
  float board, joint, tone;
  darkBase(pmm, g, board, joint, tone);
  vec4 bh = hash42(vec2(board, 83.0)), bk = hash42(vec2(board, 131.0));
  float x = pmm.x + bh.x * 3000.0, y = pmm.y - boardAt(board), bw = boardAt(board + 1.0) - boardAt(board);
  // (these boards run on for ever: one long log after another, each seen for a good metre round the card)
  vec3 kn = tableKnot();
  float here = 0.0;
  vec2 e = vec2(0.0);
  if (kn.z > 0.0 && kn.y > boardAt(board) && kn.y <= boardAt(board + 1.0)) {
    kn.y = boardAt(board) + clamp(kn.y - boardAt(board), 22.0, bw - 22.0);
    e = pmm - kn.xy;
    here = 1.0;
  }
  float xx = pmm.x + (bk.y - 0.5) * 500.0;
  Grain r = logAt(x, y - here * e.y * knotPull(e), xx, bw, vec2(board, 5.0), pixMm);
  vec3 knot = here > 0.5 ? knotAt(e, kn.z, pixMm) : vec3(0.0);
  r.knot = knot.x;
  r.ring = knot.y;
  float v = r.v;
  float fib = fibresAt(x, v, bh.xy, pixMm);
  float cloud = fbm3(vec2(x * 0.0065, v * 0.020) + bh.yx * 20.0) - 0.5, streak = fbm3(vec2(x * 0.010, v * 0.20) + bh.zw * 70.0) - 0.5;
  // (where the fibres lie in waves they take the stain in turns)
  float ripple = (vnoise(vec2(x * 0.085 + 2.5 * vnoise(vec2(v * 0.09, x * 0.012)), v * 0.028 + bk.x * 40.0)) - 0.5) * smoothstep(0.45, 0.75, fbm3(vec2(x * 0.006, v * 0.02) + bh.xz * 30.0));
  float rich = 0.5 + 1.0 * fbm3(vec2(x * 0.012, v * 0.055) + bh.wx * 90.0), e1, e2, e3;
  float p1 = vessels(vec2(x, v), vec2(2.3, 0.33), vec2(0.07, 0.15), 3.0 + bh.x * 50.0, 0.66 * rich + 0.2 * r.early, pixMm, e1);
  float p2 = vessels(vec2(x, v + 0.21), vec2(2.8, 0.21), vec2(0.05, 0.11), 9.0 + bh.y * 50.0, 0.75 * rich, pixMm, e2);
  float p3 = vessels(vec2(x, v + 0.11), vec2(1.5, 0.14), vec2(0.03, 0.07), 14.0 + bh.z * 50.0, 0.55 * rich, pixMm, e3);
  float seeP = 1.0 - smoothstep(0.16, 0.55, pixMm);
  float pores = mix(0.09 * rich, max(max(p1, 0.8 * p2), 0.55 * p3), seeP) * (1.0 - r.knot);
  // (walnut takes the stain in clouds and streaks; its years show less than oak's, one strongly and the next hardly)
  // (broad bands along the board, and one soft arch where the years swell up to the face: faint, so that it is not the same everywhere)
  float bands = vnoise(vec2(x * 0.0016, v * 0.045 + bk.z * 30.0)) - 0.5;
  float up = length(vec2(v - bw * mix(0.3, 0.7, bk.x), 34.0 + 24.0 * sin(xx * 0.0047 + bh.y * 6.283)));
  float arch = exp(-pow((up - 46.0) / 9.0, 2.0)) - 0.6 * exp(-pow((up - 66.0) / 11.0, 2.0));
  float mottle = vnoise(vec2(x * 0.16, v * 0.55) + bh.wy * 80.0) - 0.5;
  float t = clamp(0.48 - 0.24 * r.late + 0.04 * r.early + 0.85 * cloud + 0.50 * streak + 0.55 * fib + 0.55 * ripple + 0.16 * mottle + 0.16 * (bk.w - 0.5) + 0.24 * bands + 0.13 * arch - 0.02, -0.1, 1.15);
  vec3 c = mix(vec3(0.165, 0.095, 0.068), vec3(0.375, 0.235, 0.155), t);
  c *= 1.0 + 0.10 * fib + (grain(vec2(x * 1.3, v * 6.0) + bh.zy * 300.0) - 0.5) * 0.15 * (1.0 - smoothstep(0.07, 0.2, pixMm));
  c *= 1.0 - pores * vec3(0.32, 0.36, 0.40);
  // (the lip of a pore was planed thin and took less stain)
  c *= 1.0 + 0.10 * (1.0 - pores) * clamp(e1 + e2, 0.0, 1.0) * seeP;
  c = mix(c, vec3(0.135, 0.078, 0.052) * (1.0 + 0.35 * r.ring), 0.85 * r.knot);
  c *= vec3(1.0) + (bh.w - 0.5) * vec3(0.10, 0.13, 0.16);
  c *= vec3(0.979, 0.974, 0.983); // (as dark as the older table, places/varnish.ts, on the whole)  // (a joint opens here and there and is filled up elsewhere)
  float shut = 1.0 - (1.0 - smoothstep(0.0, 0.12 + pixMm, joint)) * smoothstep(0.50, 0.72, vnoise(vec2(pmm.x * 0.013, board * 7.0 + 0.5)));
  c *= mix(0.78, 1.0, shut);
  // ---- the varnish: thick enough to fill nearly everything, never quite flat
  float hair = hairs(pmm, pixMm);
  grad = vec2(0.0, (e1 * 0.035 + e2 * 0.02) * seeP + fib * 0.016 + (1.0 - shut) * 0.05);
  grad += (vnoised(pmm / 61.0).yz * vec2(0.7, 1.0) + vnoised(pmm / 17.0 + 7.0).yz * 0.4 + vnoised(pmm / 4.3 + 3.0).yz * 0.22) * 0.013;
  float wiped = fbm3(pmm * vec2(0.012, 0.02) + 12.0 + u_wearSeed) - 0.5, touched = fbm3(pmm * 0.045 + 40.0 + u_wearSeed) - 0.5;
  gloss = 0.70 * (1.0 - 0.3 * pores) * (1.0 + 0.2 * hair) * mix(0.6, 1.0, shut);
  rough = 0.43 + 0.18 * wiped + 0.12 * touched + 0.08 * pores - 0.05 * fib + 0.09 * hair;
  if (u_lived > 0.5) {
    vec3 was = c;
    livedIn(pmm, pc, vec4(1e3), board, pixMm, c, grad, gloss, rough);
    c = mix(was, c, 0.35);
    float far_ = calm(pc), key = u_wearSeed;
    float cut = dragged(pmm + 71.0, 92.0, 91.0 + key, 0.5, pixMm) * far_;
    c += 0.05 * cut * vec3(1.0, 0.80, 0.62);
    gloss *= 1.0 - 0.4 * cut;
    rough += 0.10 * cut;
    // a little dust, more of it further from the card
    float some = mix(0.5, 1.0, far_) * (0.55 + 0.9 * fbm3(pmm * 0.02 + 5.0 + key));
    float dust = max(specks(pmm, 1.7, vec2(0.02, 0.10), 21.0 + key, 0.22 * some, pixMm), specks(pmm + 5.0, 13.0, vec2(0.06, 0.24), 33.0 + key, 0.20 * some, pixMm));
    c = mix(c, vec3(0.60, 0.575, 0.54), 0.45 * dust);
    gloss *= 1.0 - 0.6 * dust;
  }
  // (tilt and roughness are kept in steps of 1/255: without this the shine has contours like a map)
  vec4 even = hash42(pmm / pixMm) - 0.5;
  grad += 0.0078 * even.xy;
  rough += 0.005 * even.z;
  alb = toLin(max(c, vec3(0.02)));
}
`;
