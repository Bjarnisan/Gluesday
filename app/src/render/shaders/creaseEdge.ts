/**
 * The wavy outline of a crumpled card (crumple/edge.ts), put on the finished picture of the card. Two small programs, compiled when the
 * first crumpled card is drawn: one where the picture holds what is around the card (a table), one where the card is alone.
 */
import { OUT_MM } from '../../crumple/edge';
import { CARD_TEAR } from './cardTear';
import { HEADER } from './common';
import { DESK_SHADOW } from './desk';

const edge = (torn: boolean): string => /* glsl */ `
${torn ? CARD_TEAR : ''}uniform sampler2D u_edge;    // where the picture of this place comes from: dx, dy; height of the paper (mm)
uniform vec2 u_cardMm;
uniform sampler2D u_burn;    // a = burnt away
uniform float u_burnt;
vec3 back(vec2 p) { return textureLod(u_edge, (p + ${OUT_MM.toFixed(1)}) / (u_cardMm + ${(2 * OUT_MM).toFixed(1)}), 0.0).xyz; }
/** Millimetres outside the card (below 0 = inside), for a place in the flat picture. */
float outside(vec2 q) { ${torn ? 'if (u_tearA.x > 0.5) return -cardTearAt(q * u_pxPerMm, u_cardMm * u_pxPerMm).r / u_pxPerMm; ' : ''}vec2 d = abs(q - 0.5 * u_cardMm) - 0.5 * u_cardMm; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float hole(vec2 q) { return u_burnt > 0.5 ? textureLod(u_burn, clamp(q / u_cardMm, 0.0, 1.0), 0.0).a : 0.0; }
/** How much of a pixel is card. (The distance can change faster than the place does, where the paper is drawn together.) */
float cover(float far, float pix) {
  float w = clamp(length(vec2(dFdx(far), dFdy(far))), 0.5 * pix, 4.0 * pix);
  return 1.0 - smoothstep(-0.6 * w, 0.6 * w, far);
}
/** Is there paper between this place and the lamp? \`slope\` = towards the lamp, mm along the table per mm up. */
float shaded(vec2 p, vec2 slope) {
  float h = back(p + slope * 2.0).z;
  h = back(p + slope * h).z;
  vec2 q = p + slope * h;
  q += back(q).xy;
  float pen = 0.1 + 0.26 * h;
  return (1.0 - smoothstep(-pen, pen, outside(q))) * (1.0 - hole(q)) * smoothstep(0.2, 1.2, h);
}
/** Sharp in-between values (Catmull-Rom, held between the four neighbours: no halo). \`at\` in texels. */
vec4 sharp(sampler2D t, vec2 at, ivec2 last) {
  vec2 c = at - 0.5, b = floor(c), f = c - b;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec4 wx = vec4(w0.x, w1.x, w2.x, w3.x), wy = vec4(w0.y, w1.y, w2.y, w3.y);
  vec4 sum = vec4(0.0), lo = vec4(1e9), hi = vec4(-1e9);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec4 v = texelFetch(t, clamp(ivec2(b) + ivec2(i - 1, j - 1), ivec2(0), last), 0);
    sum += v * wx[i] * wy[j];
    if ((i == 1 || i == 2) && (j == 1 || j == 2)) { lo = min(lo, v); hi = max(hi, v); }
  }
  return clamp(sum, lo, hi);
}
`;

/** The picture with the table in it: what is around the card is lit as it was around the straight edge, but stays where it is. */
export const EDGE_SCENE_FS = /* glsl */ `${HEADER}
layout(location=0) out vec4 o_color;
layout(location=1) out vec4 o_height;
uniform sampler2D u_pic, u_high, u_table;   // the finished scene, its heights, the table without the card and its shadow
uniform vec4 u_map;          // mm of the picture's first pixel (its corner), mm per pixel
uniform vec2 u_slope;        // towards the lamp
uniform float u_cast;        // how dark the shadow of a raised edge is (0 = there is nothing it could fall on)
uniform float u_cut;         // nothing around the card (render/cutSheet.ts): 1 its colour as if the paper went on, 2 how much is paper
uniform float u_pxPerMm;
${edge(true)}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(u_pic, 0) - 1;
  vec2 p = u_map.xy + gl_FragCoord.xy * u_map.zw;
  vec3 e = back(p);
  o_color = texelFetch(u_pic, at, 0);
  o_height = texelFetch(u_high, at, 0);
  float pix = u_map.z;
  vec2 q = p + e.xy;
  float far = outside(q);
  float a = cover(far, pix);
  if (dot(e.xy, e.xy) < 1e-6) { if (u_cut > 1.5) discard; return; }
  // (just inside the straight edge: the pixels on it are half table)
  vec2 in_ = clamp(q, vec2(1.6 * pix), u_cardMm - 1.6 * pix);
  vec4 card = sharp(u_pic, (in_ - u_map.xy) / u_map.zw, last);
  float open = hole(q) * step(far, 0.0);
  a *= 1.0 - open;
  if (u_cut > 1.5) { o_color = vec4(a); return; }
  if (a < 1.0) {
    vec2 c = q - 0.5 * u_cardMm, over = abs(c) - 0.5 * u_cardMm, off = q;
    float least = 1.2 * pix;
    if (u_tearA.x > 0.5) {
      // beside a torn edge, clear of its fibres
      vec2 g = vec2(outside(q + vec2(0.2, 0.0)), outside(q + vec2(0.0, 0.2))) - far;
      if (open < 0.004) off += g / max(length(g), 1e-4) * max(0.35 - far, 0.0);
    } else if (open < 0.004 && far < least) { if (over.x > over.y) off.x += sign(c.x) * (least - over.x); else off.y += sign(c.y) * (least - over.y); }
    ivec2 there = clamp(ivec2((off - u_map.xy) / u_map.zw), ivec2(0), last);
    vec3 lit = texelFetch(u_pic, there, 0).rgb / max(texelFetch(u_table, there, 0).rgb, vec3(0.02));
    if (u_tearA.x > 0.5) lit = min(lit, vec3(1.0));
    lit = min(clamp(lit, 0.0, 4.0), vec3(1.0 - u_cast * shaded(p, u_slope)) * max(lit, vec3(1.0)));
    vec3 around = texelFetch(u_table, at, 0).rgb * lit;
    o_color = vec4(mix(around, card.rgb, a), 1.0);
    if (a < 0.5) o_height = texelFetch(u_high, there, 0);
  }
  // (nothing around it: the paper's own colour all the way, how much of the pixel is paper the cover says)
  if (a >= 1.0 || u_cut > 0.5) o_color = vec4(card.rgb, 1.0);
  if (a >= 0.5) o_height = texelFetch(u_high, clamp(ivec2((in_ - u_map.xy) / u_map.zw), ivec2(0), last), 0);
}`;

/** The card alone: over the desk on screen (with its shadow on it), or as a file that is see-through beyond the edge. */
export const EDGE_SHEET_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_tex;
uniform float u_file;        // 1: a file (colour, coverage), every pixel is its own; 0: on screen, over the desk
uniform float u_moved;       // 1: the picture has the paper already where it is now (3D paper, Ray traced)
uniform float u_mips, u_exact;
uniform vec2 u_vp, u_pan;    // device px; css px
uniform float u_zoom, u_dpr, u_pxPerMm;
uniform vec4 u_to;           // device px (y down) -> texels: (dev - xy) * zw
uniform vec2 u_perMm;        // texels per mm of the card
uniform vec2 u_last;         // the last texel of the picture
uniform vec3 u_light;        // towards the lamp
uniform vec2 u_share;        // how much of the desk's light comes from the lamp, and from everywhere
uniform float u_shade;
${edge(false)}
${DESK_SHADOW}
void main() {
  vec2 dev = u_file > 0.5 ? gl_FragCoord.xy : vec2(gl_FragCoord.x, u_vp.y - gl_FragCoord.y);
  vec2 p = u_file > 0.5 ? dev / u_perMm : (dev / u_dpr - u_pan) / u_zoom / u_pxPerMm;
  float pix = u_file > 0.5 ? 1.0 / u_perMm.x : 1.0 / (u_zoom * u_dpr * u_pxPerMm);
  vec3 e = back(p);
  vec2 q = p + e.xy;
  float far = outside(q);
  float open = hole(q) * step(far, 0.0);
  float a = cover(far, pix) * (1.0 - open);
  vec4 c = vec4(0.0);
  if (a > 0.0) {
    // the pixels right on the edge show the paper just inside it
    float in_ = max(0.75 * pix, 1.1 / u_perMm.x);
    vec2 held = clamp(q, vec2(in_), u_cardMm - in_);
    vec2 s = u_moved > 0.5 ? p + (held - q) : held;
    vec2 g = (dev - u_to.xy) * u_to.zw;
    bool still = dot(s - p, s - p) < 1e-8;
    g += still ? vec2(0.0) : (s - p) * u_perMm;
    vec2 size = vec2(textureSize(u_tex, 0));
    if (u_mips > 0.5) c = textureGrad(u_tex, g / size, vec2(u_to.z / size.x, 0.0), vec2(0.0, u_to.w / size.y));
    else if (still && (u_exact > 0.5 || u_file > 0.5)) c = texelFetch(u_tex, clamp(ivec2(floor(g)), ivec2(0), ivec2(u_last)), 0);
    else c = sharp(u_tex, g, ivec2(u_last));
  }
  if (u_file > 0.5) { o = vec4(c.rgb, a * c.a); return; }
  float dim = 1.0;
  if (a < 1.0 && u_shade > 0.0) {
    vec2 slope = u_light.xy / max(u_light.z, 0.2);
    // the edge stands as high here as the paper nearest to this place; what is higher up throws a wider and softer shadow
    float up = e.z;
    vec2 fall = p + slope * 1.2;
    fall += back(fall).xy;
    vec2 occ = deskShadow(length(vec2(max(far, 0.0), 0.8 * up)), outside(fall), 1.2, 0.12, 2.5, 0.22 / (1.0 + 0.25 * up), pix) * (1.0 - hole(clamp(q, vec2(0.0), u_cardMm)));
    if (open > 0.0) {
      // down in a hole that was burnt: the rim above throws a little shadow (as render/burnCard.ts)
      float rim = 0.0;
      for (int i = 1; i <= 4; i++) rim += 1.0 - hole(q + normalize(u_light.xy + 1e-5) * 0.45 * float(i));
      occ = mix(occ, vec2(0.13 * rim, 0.05 * rim), open);
    }
    occ.x = max(occ.x, 0.8 * shaded(p, slope));
    float left = u_share.x * (1.0 - occ.x) + u_share.y * (1.0 - 0.75 * occ.y);
    dim = mix(1.0, pow(left, 1.0 / 2.2), u_shade);
  }
  o = vec4(c.rgb * a, 1.0 - (1.0 - a) * dim);
}`;
