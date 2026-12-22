/**
 * The shape of the card's own sheet (sheet/sheet.ts), as the light tells of it: drawn once over the card and all that is glued to it,
 * because what is glued down follows the sheet beneath. The frame holds display values, where a change of the light on a surface is a
 * plain ratio: (light on the bent sheet / light on a flat one), with the lamps and the room of the card itself (shaders/rig.ts).
 */
import { HEADER } from './common';
import { CREASE_VS } from './crease';

/** How far (mm) the outline of the card lies inside its rectangle where a corner stands up (sheet/sheet.ts liftedCorner), at canvas px c. */
export const SHEET_CORNER = /* glsl */ `
uniform vec4 u_corner;        // the corner x, y; how far it is felt (canvas px); depth mm (0: a flat card)
float cornerIn(vec2 c) {
  float k = max(1.0 - length(c - u_corner.xy) / max(u_corner.z, 1.0), 0.0);
  return u_corner.w * k * k;
}
`;

export const SHEET_VS = CREASE_VS;

export const SHEET_FS = /* glsl */ `${HEADER}
in vec2 v_px;
layout(location=0) out vec4 o_color;
uniform sampler2D u_map;      // slope x, slope y (mm per mm, y down), height mm, tone
uniform sampler2D u_hread;    // height mm so far; g, b = share of the two shadow lamps that arrives
uniform vec2 u_size;          // card, canvas px
uniform float u_pxPerMm;
uniform float u_cardH;        // mm: the bare card
uniform float u_gain;         // how much of the light on the bend is seen
uniform vec2 u_even;          // its steady change from side to side that is left out (sheetDraw.ts sheetLight)
uniform vec4 u_lPos[4];
uniform vec4 u_lCol[4];
uniform vec4 u_lFall[4];
uniform vec3 u_sh[9];
${SHEET_CORNER}
vec3 room(vec3 n) {
  vec3 e = u_sh[0] + u_sh[1] * n.y + u_sh[2] * n.z + u_sh[3] * n.x + u_sh[4] * (n.x * n.y) + u_sh[5] * (n.y * n.z)
    + u_sh[6] * (3.0 * n.z * n.z - 1.0) + u_sh[7] * (n.x * n.z) + u_sh[8] * (n.x * n.x - n.y * n.y);
  return max(e, u_sh[0] * 0.05);
}
void main() {
  vec4 z = texelFetch(u_hread, ivec2(gl_FragCoord.xy), 0);
  vec4 m = textureLod(u_map, v_px / u_size, 0.0);
  // what stands on foam does not bend with the card
  float with = 1.0 - smoothstep(0.9, 2.2, z.r - u_cardH);
  vec3 N = normalize(vec3(-m.xy * with, 1.0));
  vec2 lamp = clamp(z.gb, 0.0, 1.0);
  vec3 P = vec3(v_px / u_pxPerMm, 0.0);
  vec3 flatL = room(vec3(0.0, 0.0, 1.0)), lit = room(N);
  for (int i = 0; i < 4; i++) {
    vec4 fa = u_lFall[i];
    vec3 d = u_lPos[i].xyz - P * u_lPos[i].w;
    float r2 = dot(d, d);
    vec3 L = d * inversesqrt(r2);
    vec3 e = u_lCol[i].rgb * exp2(fa.w * log2(max(L.z, 1e-3) * fa.z * fa.x / (r2 + fa.y)));
    if (i == 0) e *= lamp.x;
    if (i == 1) e *= lamp.y;
    flatL += e;
    lit += e * max(dot(N, L), 0.0) / max(L.z, 0.05);
  }
  vec3 k = 1.0 + (lit / max(flatL, vec3(1e-3)) - 1.0) * u_gain - dot(v_px / u_size - 0.5, u_even) * with;
  // the clouds of the pulp: only where the card itself is seen; thicker pulp is a trace warmer
  k *= 1.0 + m.w * vec3(0.8, 1.0, 1.35) * (1.0 - smoothstep(0.02, 0.05, z.r - u_cardH));
  // the table that shows where a corner stands up is not the card
  if (u_corner.w > 0.0) { vec2 e = min(v_px, u_size - v_px); k = mix(vec3(1.0), k, step(cornerIn(v_px) * u_pxPerMm, min(e.x, e.y))); }
  // (blended as 2 x this x what is there: it can brighten)
  o_color = vec4(0.5 * pow(max(k, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}`;

/**
 * GLSL: height (mm) of the card's edge next to a point, from the sheet's own rim (sheet.ts rimOf: 4 points a side, clockwise from the
 * top left corner). `t`: the nearest point of the card, 0..1 along both sides.
 */
export const SHEET_RIM = /* glsl */ `
uniform vec4 u_rim0;
uniform vec4 u_rim1;
uniform vec4 u_rim2;
uniform vec4 u_rim3;
float sheetRim(vec2 t) {
  vec4 d = vec4(t.y, 1.0 - t.x, 1.0 - t.y, t.x);
  float s = d.x <= min(d.y, min(d.z, d.w)) ? t.x : d.y <= min(d.z, d.w) ? 1.0 + t.y : d.z <= d.w ? 3.0 - t.x : 4.0 - t.y;
  float at = clamp(s, 0.0, 3.99999) * 4.0;
  int i = int(at);
  float f = at - float(i);
  vec4 r[4] = vec4[4](u_rim0, u_rim1, u_rim2, u_rim3);
  int a = (i + 15) & 15, c = (i + 1) & 15, e = (i + 2) & 15;
  float p0 = r[a >> 2][a & 3], p1 = r[i >> 2][i & 3], p2 = r[c >> 2][c & 3], p3 = r[e >> 2][e & 3];
  // (through the points; round a corner the side before it does not matter)
  if ((i & 3) == 0) p0 = 2.0 * p1 - p2;
  if ((i & 3) == 3) p3 = 2.0 * p2 - p1;
  return max(0.0, p1 + 0.5 * f * (p2 - p0 + f * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + f * (3.0 * (p1 - p2) + p3 - p0))));
}`;
