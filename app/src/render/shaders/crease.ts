/**
 * The creases of a crumpled card (render/creaseDraw.ts), drawn over the card and everything that was on it when it was crumpled.
 * The frame holds display values, where a change of the light on a surface is a plain ratio: pass 0 multiplies by
 * (light on the creased paper / light on the flat paper), with the same lamps and room as the card itself (shaders/rig.ts);
 * pass 1 (blended with MAX, so it can only brighten: nothing on white paper) shows the inside of the paper (`u_core`, white in most) where the print cracked;
 * pass 2 (added) lifts the line where paper of one colour all through was bent as sharply: paler than its face, never white.
 */
import { CHIPS, FAINT_MM } from '../../crumple/cracks';
import { NO_CRACK_MM } from '../../crumple/bake';
import { HEADER } from './common';

/**
 * How much paler, in display values. Loosened fibres scatter 1.25 to 1.65 times as much (raytrace/matter/crease.ts, measured on folds of dyed
 * paper): by Kubelka and Munk that lifts red, green, pink and grey alike by 0.035 to 0.045 in every channel.
 */
export const PALE_LINE = 0.042;

export const CREASE_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;   // canvas px -> clip
uniform vec2 u_size;   // card, canvas px
out vec2 v_px;
void main() {
  v_px = a_unit * u_size;
  gl_Position = vec4((u_view * vec3(v_px, 1.0)).xy, 0.0, 1.0);
}`;

export const CREASE_FS = /* glsl */ `${HEADER}
#define RIG_N 4
in vec2 v_px;
layout(location=0) out vec4 o_color;
uniform sampler2D u_map;      // slope x, slope y (mm per mm, y down), height mm, distance to a crack mm
uniform sampler2D u_hread;    // height mm so far; g, b = share of the two shadow lamps that arrives
uniform sampler2D u_before;   // the same before this run of pieces (u_masked)
uniform float u_masked;
uniform mat3 u_toMap;         // canvas px -> uv of the map (a piece that moved took its creases along)
uniform vec4 u_turn;          // slope of the map -> slope on the canvas (2x2, by columns)
uniform float u_up;           // relief; below 0 on the other side of the paper
uniform float u_pxPerMm;
uniform float u_crack;        // 0..1 how much the print has cracked
uniform float u_pass;
uniform float u_lit;          // 1: the card was crumpled since creases throw shadows
uniform vec3 u_core;          // the inside of the card's paper, linear
uniform float u_wave;         // > 0: the waves of a wet card; how much they are made of, and written for a blend that can also brighten
uniform vec4 u_lPos[RIG_N];
uniform vec4 u_lCol[RIG_N];
uniform vec4 u_lFall[RIG_N];
uniform vec3 u_sh[9];
uniform vec3 u_mapMm;         // map width, height in mm; mm per texel
uniform sampler2D u_burn;     // r = scorched, g = burnt through (burn/charTex.ts)
uniform vec4 u_burnRect;      // its place on the card, canvas px; width 0 = nothing burnt
uniform float u_holeH;        // mm: up to this height there is only the card, so a burnt spot is a real hole
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 room(vec3 n) {
  vec3 e = u_sh[0] + u_sh[1] * n.y + u_sh[2] * n.z + u_sh[3] * n.x + u_sh[4] * (n.x * n.y) + u_sh[5] * (n.y * n.z)
    + u_sh[6] * (3.0 * n.z * n.z - 1.0) + u_sh[7] * (n.x * n.z) + u_sh[8] * (n.x * n.x - n.y * n.y);
  return max(e, u_sh[0] * 0.05);
}
// Does the paper stand above the ray to the lamp? (toL: along the canvas, unit; rise: the tangent of the lamp's height; h0: the height here, mm)
float shaded(vec2 toL, float rise, float h0) {
  float t = 0.0, over = 0.0, step = 0.4;
  for (int i = 0; i < 7; i++) {
    t += step;
    vec2 at = (u_toMap * vec3(v_px + toL * t * u_pxPerMm, 1.0)).xy;
    over = max(over, textureLod(u_map, at, 1.0).z * u_up - h0 - rise * t);
    step *= 1.3;
  }
  return smoothstep(0.02, 0.25, over);
}
// (+ on a ridge, per mm: what the slopes on either side of this place say)
float convex(vec2 uv) {
  vec2 e = 0.4 / u_mapMm.xy;
  return -(textureLod(u_map, uv + vec2(e.x, 0.0), 0.0).x - textureLod(u_map, uv - vec2(e.x, 0.0), 0.0).x
    + textureLod(u_map, uv + vec2(0.0, e.y), 0.0).y - textureLod(u_map, uv - vec2(0.0, e.y), 0.0).y) / 0.8 * u_up;
}
void main() {
  vec2 uv = (u_toMap * vec3(v_px, 1.0)).xy;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 z = texelFetch(u_hread, at, 0);
  if (u_masked > 0.5 && abs(z.r - texelFetch(u_before, at, 0).r) < 0.01) discard;
  // paper that burnt away takes no creases (a piece stuck over the hole lies higher and keeps them)
  float hole = 0.0;
  vec2 b = (v_px - u_burnRect.xy) / max(u_burnRect.zw, vec2(1.0));
  if (u_burnRect.z > 0.0 && z.r <= u_holeH && b == clamp(b, 0.0, 1.0)) hole = clamp((textureLod(u_burn, b, 0.0).g - 0.38) * 4.0, 0.0, 1.0);
  if (hole > 0.99) discard;
  vec4 m = textureLod(u_map, uv, 0.0);
  vec2 g = (m.x * u_turn.xy + m.y * u_turn.zw) * u_up;
  vec3 N = normalize(vec3(-g, 1.0));
  vec2 lamp = clamp(z.gb, 0.0, 1.0);
  // a valley sees less of the room than a ridge: the height against its surroundings, some 3 and 8 mm wide
  float near = textureLod(u_map, uv, 4.0).z, far = textureLod(u_map, uv, 5.4).z;
  float hollow = max((near - m.z) * u_up, 0.0) * 0.4 + max((far - m.z) * u_up, 0.0) * 0.08;
  float open = 1.0 / (1.0 + hollow);
  vec3 P = vec3(v_px / u_pxPerMm, 0.0);
  vec3 flatL = room(vec3(0.0, 0.0, 1.0));
  vec3 lit = room(N) * open;
  for (int i = 0; i < RIG_N; i++) {
    vec4 lp = u_lPos[i];
    vec4 fa = u_lFall[i];
    vec3 d = lp.xyz - P * lp.w;
    float r2 = dot(d, d);
    vec3 L = d * inversesqrt(r2);
    float lz = max(L.z, 0.05);
    vec3 e = u_lCol[i].rgb * exp2(fa.w * log2(max(L.z, 1e-3) * fa.z * fa.x / (r2 + fa.y)));
    if (i == 0) e *= lamp.x;
    if (i == 1) e *= lamp.y;
    flatL += e;
    if (u_lit > 0.5 && i < 2 && dot(L.xy, L.xy) > 1e-6) e *= 1.0 - 0.75 * shaded(normalize(L.xy), L.z / length(L.xy), m.z * u_up);
    // (the light bounced about between the facets: a face turned away is never black)
    lit += e * (max(dot(N, L), 0.0) / lz * 0.94 + 0.06) * mix(open, 1.0, 0.6);
  }
  // cracks: frayed along their length, sharp across it at any zoom
  float w = fwidth(v_px.x) / u_pxPerMm;
  vec2 mm = uv * u_mapMm.xy;
  // chipped into flakes: gaps along the fold, ragged sides
  float d = (u_pass > 1.5 ? ${(2 * NO_CRACK_MM).toFixed(1)} - m.w : m.w) + (noise(mm * 6.5) - 0.5) * ${CHIPS[0]} + (noise(mm * 1.7 + 7.0) - 0.4) * ${CHIPS[1]};
  float crack = u_crack * smoothstep(0.5 * w + ${FAINT_MM}, -0.5 * w - ${FAINT_MM}, d);
  if (u_pass < 0.5) {
    vec3 k = lit / max(flatL, vec3(1e-3));
    if (u_lit > 0.5) {
      // the broken line along a ridge, and a dark one beside it on the side away from the main lamp; uneven along its length
      vec2 to = u_lPos[0].xy - P.xy * u_lPos[0].w;
      vec2 side = (u_toMap * vec3(v_px + to / max(length(to), 1e-4) * 0.55 * u_pxPerMm, 1.0)).xy;
      float line = smoothstep(0.35, 1.4, convex(uv)), lee = smoothstep(0.35, 1.4, convex(side)) * (1.0 - line);
      vec2 g2 = uv * u_mapMm.xy;
      float uneven = smoothstep(0.2, 0.8, noise(g2 * 0.55)) * (0.6 + 0.8 * noise(g2 * 2.1 + 17.0));
      k *= (1.0 + 0.16 * line * uneven) * (1.0 - 0.2 * lee * (0.3 + 0.7 * uneven));
    }
    o_color = vec4(mix(pow(k, vec3(1.0 / 2.2)), vec3(1.0), hole), 1.0);
    if (u_wave > 0.0) {
      // (a soft room nearly hides so gentle a slope: the main lamp's side of each wave is told apart as the eye does)
      vec2 to = u_lPos[0].xy - P.xy * u_lPos[0].w;
      float side = dot(-g, to / max(length(to), 1e-4));
      o_color.rgb = max(pow(max(1.0 + (k - 1.0) * u_wave, vec3(0.0)), vec3(1.0 / 2.2)) * (1.0 + 0.3 * side), 0.0) * 0.5;
    }
  } else if (u_pass > 1.5) {
    if (crack < 0.004) discard;
    o_color = vec4(vec3(${PALE_LINE}) * pow(lit / max(flatL, vec3(1e-3)), vec3(1.0 / 2.2)) * crack * (1.0 - hole), 0.0);
  } else {
    if (crack < 0.004) discard;
    vec3 core = u_core * (0.88 + 0.2 * noise(mm * 11.0));
    o_color = vec4(pow(core * lit, vec3(1.0 / 2.2)) * crack * (1.0 - hole), 0.0);
  }
}`;
