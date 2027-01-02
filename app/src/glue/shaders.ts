/**
 * GLSL for glue surfaces (underlay / overlay / brush strokes) and tape strips. OWNER: glue agent.
 *
 * Colour convention (matches the renderer): the accumulation target holds sRGB-encoded colour;
 * shading is done in LINEAR rgb (toLin on read, toSrgb on write). The lighting model mirrors
 * render/shaders/paper.ts (normalised diffuse + lamp/ceiling/window environment reflection), so
 * glue and tape sit in the same light as the paper.
 *
 * Both programs read a copy of the target ("backdrop") and write the final colour with alpha 1
 * (or discard), so they work with the standard blendFunc(ONE, ONE_MINUS_SRC_ALPHA).
 *
 * Programs are compiled per glue type / tape kind (#define GT / TK) so each variant only contains
 * the code it needs: ANGLE/D3D compiles of the all-in-one shaders took seconds.
 */

import { STREW, STREW_GLSL } from '../three/render/glitterStrew';
import { GLITTER_GLUE as GG } from '../three/render/markLook';
import { HOT_GLUE_MAIN } from './hotGlueShader';
import { DUCT_FIB_MAX, DUCT_THREAD_MM, DUCT_WARP_MM, DUCT_WEFT_MM } from './tapeLook';
import { TAPE_RING_KINDS, edgeOcclusionGlsl, edgeOcclusionRampGlsl, edgeOcclusionTintGlsl, tapeRingStepMm } from '../render/edgeOcclusion';
import { edgeFibresCapsuleGlsl, tapeEdgeDefinesGlsl } from '../render/edgeFibres';

export const G_HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export const G_COMMON = /* glsl */ `
uint g_uh(uvec2 v) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
uvec2 g_cu(vec2 p) { return uvec2(ivec2(floor(p)) + ivec2(1048576)); }
float h12(vec2 p) { return float(g_uh(g_cu(p))) * 2.3283064e-10; }
vec2 h22(vec2 p) { uint h = g_uh(g_cu(p)); return vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0); }
vec4 h42(vec2 p) {
  uint h = g_uh(g_cu(p));
  uint g = h * 0x9e3779b9u + 0x7f4a7c15u; g ^= g >> 15; g *= 0x2c1b3c6du; g ^= g >> 12; g *= 0x297a2d39u; g ^= g >> 15;
  return vec4(float(h & 0xffffu), float(h >> 16), float(g & 0xffffu), float(g >> 16)) * (1.0 / 65535.0);
}
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) {
  float s = 0.5 * vn(p);
  p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + vec2(13.7, 7.3);
  s += 0.25 * vn(p);
  p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.01 + vec2(3.1, 17.9);
  s += 0.125 * vn(p);
  return s / 0.875;
}
/** smoothstep that also accepts reversed edges (GLSL smoothstep is undefined for e0 >= e1). */
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 satur(vec3 c, float s) { float l = luma(c); return max(mix(vec3(l), c, s), vec3(0.0)); }
float fres(float nv, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(nv, 0.0, 1.0), 5.0); }
`;

export const G_LIGHT = /* glsl */ `
uniform vec3 u_L;        // towards the light (canvas: x right, y down, z up)
uniform vec3 u_Lcol;     // key light colour (linear)
uniform vec3 u_Acol;     // ambient colour (linear)
uniform float u_amb, u_int, u_soft, u_lnorm;
uniform vec3 u_cam;      // camera position (canvas mm x,y; height mm)
uniform float u_mirror;  // PassContext.mirror: 0 as seen, 1 nothing is mirrored, 2 say how it would be
float mirrored() { return u_mirror > 0.5 ? 0.0 : 1.0; }
vec3 diffuseL(vec3 N) {
  return (u_Acol * u_amb * (0.55 + 0.45 * N.z) + u_Lcol * u_int * max(dot(N, u_L), 0.0)) * u_lnorm;
}
/** Environment seen in a reflection: the lamp (a soft box), the ceiling, a window. lamp = lamp luminance factor. */
vec3 envL(vec3 R, float rough, float lamp) {
  float c = dot(R, u_L);
  float rad = mix(0.08, 0.30, u_soft);
  float blur = 0.03 + rough * 0.45;
  float box = ss(cos(rad + blur), cos(max(rad - blur, 0.0)), c);
  float ceil = ss(-0.25, 1.0, R.z);
  vec3 W = normalize(vec3(-u_L.y, u_L.x, 0.9));
  float win = ss(cos(0.5 + blur), cos(max(0.5 - blur, 0.0)), dot(R, W));
  return mirrored() * (u_Lcol * box * u_int * (4.5 * lamp / (1.0 + rough * 5.0)) + u_Acol * (ceil * (0.22 + 0.5 * u_amb) + win * 0.35 * u_amb));
}
/** Smooth highlight lobe of the lamp (for curved glossy beads, where a hard-edged box looks like paint). */
vec3 specL(vec3 R, float rough, float lamp) {
  float a = mix(0.06, 0.22, u_soft);
  float k = 0.5 * a * a + rough * rough;
  float lobe = exp(-(1.0 - dot(R, u_L)) / k);
  return mirrored() * u_Lcol * u_int * lobe * lamp;
}
/** Room reflection without the lamp. */
vec3 roomL(vec3 R) {
  float ceil = ss(-0.25, 1.0, R.z);
  return mirrored() * u_Acol * ceil * (0.22 + 0.5 * u_amb);
}
/** u_mirror 2 (Decal3D.skin): surface N, reflecting (much) times what clear plastic does, GGX alpha a, where the thing covers what is there. */
vec4 mirrorMap(vec4 there, vec3 N, float much, float a, float cover) {
  return mix(there, vec4(0.5 + 0.5 * N.xy, 0.5 * clamp(much, 0.0, 2.0), a), clamp(cover, 0.0, 1.0));
}
`;

export const COPY_VS = /* glsl */ `${G_HEADER}
layout(location=0) in vec2 a_unit;
uniform vec4 u_rect; // clip x0,y0,x1,y1
void main() { gl_Position = vec4(mix(u_rect.xy, u_rect.zw, a_unit), 0.0, 1.0); }`;

export const COPY_FS = /* glsl */ `${G_HEADER}
uniform sampler2D u_src;
out vec4 o;
void main() { o = texelFetch(u_src, ivec2(gl_FragCoord.xy), 0); }`;

// ---------------------------------------------------------------------------
// Tape tent field: where tape spans a height step (a piece raised on foam, a 2.5D layer), it is
// held by its supports and drapes down at a limited slope. T(q) = max over supported points s of
// h(s) - slope * |q - s| (an additively weighted distance field of the surface under the tape
// footprint), computed on a small tape-aligned grid by jump flooding that propagates the best
// SOURCE point (so the cone distance is exact: no faceting). Passes:
//   init: rgba = (surface h, seed h or -1000, seed cell x, seed cell y)
//   jfa:  keeps the neighbour seed maximising seed h - slope * distance
//   final: rgba = (surface h, tape T, 0, 1)
// ---------------------------------------------------------------------------

export const TENT_INIT_FS = /* glsl */ `${G_HEADER}
uniform sampler2D u_height;
uniform mat3 u_mm2t;       // tape mm -> target px
uniform vec2 u_targetSize;
uniform vec3 u_grid;       // x0, y0 (tape mm of texel corner 0,0), cell mm
uniform vec2 u_half;       // supported footprint half extents (mm)
uniform float u_top;       // the paper is pressed down to this height (mm; render/tapePress.ts)
out vec4 o;
void main() {
  vec2 q = u_grid.xy + gl_FragCoord.xy * u_grid.z;
  float h = 0.0;
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) {
      vec2 s = q + (vec2(float(i), float(j)) - 0.5) * 0.5 * u_grid.z;
      vec2 tp = (u_mm2t * vec3(s, 1.0)).xy;
      h = max(h, texture(u_height, tp / u_targetSize).r);
    }
  h = min(h, u_top);
  bool sup = abs(q.x) < u_half.x && abs(q.y) < u_half.y;
  o = vec4(h, sup ? h : -1000.0, gl_FragCoord.xy);
}`;

export const TENT_JFA_FS = /* glsl */ `${G_HEADER}
uniform sampler2D u_src;
uniform int u_k;           // jump (cells)
uniform float u_drop;      // height drop per cell of distance (slope * cell)
uniform ivec2 u_n;         // grid size
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 pc = gl_FragCoord.xy;
  vec4 v = texelFetch(u_src, c, 0);
  vec3 best = v.gba;
  float bs = v.g > -999.0 ? v.g - u_drop * length(pc - v.ba) : -1.0e4;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) continue;
      ivec2 q = c + ivec2(i, j) * u_k;
      if (q.x < 0 || q.y < 0 || q.x >= u_n.x || q.y >= u_n.y) continue;
      vec4 w = texelFetch(u_src, q, 0);
      if (w.g < -999.0) continue;
      float s = w.g - u_drop * length(pc - w.ba);
      if (s > bs) { bs = s; best = w.gba; }
    }
  o = vec4(v.r, best);
}`;

export const TENT_FINAL_FS = /* glsl */ `${G_HEADER}
uniform sampler2D u_src;
uniform float u_drop;
out vec4 o;
void main() {
  vec4 v = texelFetch(u_src, ivec2(gl_FragCoord.xy), 0);
  float T = v.g > -999.0 ? v.g - u_drop * length(gl_FragCoord.xy - v.ba) : -1000.0;
  o = vec4(v.r, T, 0.0, 1.0);
}`;

/**
 * Bending stiffness ACROSS the tape: the cone field sags between supports that hold only part of
 * the width (a branch tip under one edge), which made a dark valley ("sausage") run along the
 * middle of the tape. A strip of tape cannot sag across its own width like that: every cell is
 * raised to max over the footprint rows of the same column of T - u_drop * row distance (a much
 * smaller slope than along the length). Output like TENT_FINAL: (surface h, T, 0, 1).
 */
export const TENT_STIFF_FS = /* glsl */ `${G_HEADER}
uniform sampler2D u_src;
uniform vec3 u_grid;       // x0, y0 (tape mm of texel corner 0,0), cell mm
uniform vec2 u_half;       // supported footprint half extents (mm)
uniform float u_drop;      // height drop per row (across slope * cell)
uniform ivec2 u_n;         // grid size
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 v = texelFetch(u_src, c, 0);
  float T = v.g;
  int j0 = max(0, int(ceil((-u_half.y - u_grid.y) / u_grid.z - 0.5)));
  int j1 = min(u_n.y - 1, int(floor((u_half.y - u_grid.y) / u_grid.z - 0.5)));
  for (int k = 0; k < 512; k++) {
    int j = j0 + k;
    if (j > j1) break;
    float t = texelFetch(u_src, ivec2(c.x, j), 0).g;
    if (t > -999.0) T = max(T, t - u_drop * abs(float(j - c.y)));
  }
  o = vec4(v.r, T, 0.0, 1.0);
}`;

// ---------------------------------------------------------------------------
// Glue surface
// ---------------------------------------------------------------------------

export const GLUE_VS = /* glsl */ `${G_HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;  // canvas px -> clip
uniform mat3 u_mat;   // texel -> canvas px
uniform vec2 u_size;  // texels
out vec2 v_tex;
out vec2 v_canvas;
void main() {
  vec2 t = a_unit * u_size;
  vec3 c = u_mat * vec3(t, 1.0);
  v_tex = t;
  v_canvas = c.xy;
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;

/** Glue surface fragment shader for one glue type (1 stick 2 pva 3 rubber 4 spray 5 glitter 6 hot 7 foam). */
function glueText(type: number): string {
  return /* glsl */ `${G_HEADER}
#define GT ${type | 0}
in vec2 v_tex;
in vec2 v_canvas;
uniform sampler2D u_map;       // G visible glue, B height, A glitter
uniform sampler2D u_backdrop;  // copy of the target (sRGB)
uniform vec2 u_targetSize;
uniform vec2 u_size;
uniform mat2 u_rot;            // texel frame -> canvas frame (rotation, maybe mirrored)
uniform mat2 u_t2t;            // texel offset -> target px offset
uniform float u_mmPerTexel;
uniform float u_tpx;           // target px per texel
uniform float u_pxPerMm;       // canvas px per mm
uniform float u_hmm;           // mm for B = 1
uniform float u_film;          // mm for G = 1
uniform float u_porosity;      // of the surface below 0..1
uniform float u_seed;
uniform float u_aging;
uniform vec3 u_glitter;        // sRGB
uniform float u_holo;
uniform float u_opacity;
uniform float u_wet;           // white and glitter glue still wet (opaque, glossy) instead of dried
uniform float u_few;           // glitter glue with fewer flakes (GlueLayer.laid.gel 2): their share; 0 = all of them
out vec4 o;
${G_COMMON}
${G_LIGHT}

vec4 mapAt(vec2 t) { return texture(u_map, t / u_size); }
float hAt(vec2 t) { vec4 m = mapAt(t); return m.b * u_hmm + m.g * u_film; }

#if GT == 2 || GT == 3 || GT == 5 || GT == 7
/** Shadow cast by tall glue (beads, blobs, pads) onto the surface, by marching towards the light. */
float castShadow(vec2 t, float h0, vec3 Lt) {
  float lxy = length(Lt.xy);
  if (lxy < 1e-3) return 0.0;
  vec2 d = Lt.xy / lxy;
  float tanE = Lt.z / lxy;
  float maxLen = clamp(u_hmm / max(tanE, 0.15), 0.2, 8.0);
  float occ = 0.0;
  for (int i = 1; i <= 6; i++) {
    float s = maxLen * float(i) / 6.0;
    float hq = hAt(t + d * s / u_mmPerTexel);
    float ray = h0 + s * tanE;
    float pen = 0.05 + 0.12 * s * (0.3 + u_soft);
    occ = max(occ, clamp((hq - ray) / pen, 0.0, 1.0));
  }
  return occ;
}
#endif

#if GT == 5
/**
 * Glitter flakes in the gel (references 06 glitter-glue: dense fine sparkle in a binder, mostly one
 * colour). Flakes are ~0.1-0.2 mm hexagons with normals scattered in a cone around the gel surface
 * normal N; a flake glints only when its mirror reflection hits the lamp (a few % of them, moving
 * with the light direction), the rest show the dim metallic base colour. Holographic glitter is
 * silver with a rare coloured (rainbow) glint. Returns linear rgb (premultiplied) and coverage.
 */
vec3 flakeColor(vec3 base, vec3 nf, vec3 V, float hz, out float glint) {
  vec3 Rf = reflect(-V, nf);
  float rad = mix(0.07, 0.26, u_soft);
  float c = dot(Rf, u_L);
  glint = ss(cos(rad + 0.025), cos(rad), c);
  vec3 b = base;
  if (u_holo > 0.5) {
    b = vec3(0.78, 0.79, 0.82);
    // ~1 in 8 glints coloured, the hue depending on the flake's tilt
    if (hz < 0.13) b = toLin(0.6 + 0.4 * cos(6.2831 * (fract(hz * 7.7 + dot(nf.xy, vec2(2.1, 1.3))) + vec3(0.0, 0.33, 0.67))));
  }
  // dim metallic body (it mirrors the dark room around the camera) + the lamp when it glints
  vec3 body = b * (diffuseL(nf) * 0.24 + roomL(Rf) * 0.75 + specL(Rf, 0.35, 0.5));
  vec3 g = mix(b, vec3(1.0), 0.45) * u_Lcol * u_int * 7.0 * glint;
  return body + g;
}
// Gel 2: flakes suspended at three depths (three/render/glitterStrew.ts), returned premultiplied. thick: of the glue here, mm.
${STREW_GLSL}
vec4 suspended(vec2 pmm, float thick, float tpmm, vec3 V, vec3 N) {
  float cs = ${GG.flakeMm.toFixed(3)};
  vec3 base = toLin(u_glitter);
  if (u_holo > 0.5) base = vec3(0.78, 0.79, 0.82);
  vec3 hue = base / max(max(base.r, max(base.g, base.b)), 1e-3);
  vec3 T1 = normalize(cross(abs(N.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), N));
  vec3 T2 = cross(N, T1);
  // where the eye, and the lamp, look into the glue: a deeper flake is seen (and shaded) further along
  vec2 into = -(transpose(u_rot) * V.xy) / max(V.z, 0.35) / 1.47;
  vec2 lamp = (transpose(u_rot) * u_L.xy) / max(u_L.z, 0.45) / 1.47;
  float px = 1.0 / (tpmm * cs);
  vec4 acc = vec4(0.0);
  if (thick < 0.005) return acc;
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float there = strewThere(l, thick);
    if (there <= 0.0) break;
    float depth = thick * (l == 0 ? ${STREW.depth[0].toFixed(2)} : l == 1 ? ${STREW.depth[1].toFixed(2)} : ${STREW.depth[2].toFixed(2)});
    vec2 at = pmm + into * depth;
    // (deeper ones are a little softened)
    vec4 h = strewFlake(at / cs + 2048.0, l, u_few, px * (1.0 + 0.8 * fl));
    float a = h.w * there;
    if (a <= 0.0) continue;
    vec2 tilt = (h.xy - 0.5) * 0.9;
    vec3 nf = normalize(N + T1 * tilt.x + T2 * tilt.y);
    float gl;
    vec3 c = flakeColor(base, nf, V, fract(h.x * 13.1), gl);
    // about half lie flat enough to give a broad soft light: bright, not dirt
    float flat_ = fract(h.x * 13.7 + h.y * 5.3);
    if (flat_ < 0.5) c += mix(base, vec3(1.0), 0.35) * diffuseL(N) * (0.15 + 0.9 * flat_);
    float dim = l == 0 ? ${STREW.dim[0].toFixed(2)} : l == 1 ? ${STREW.dim[1].toFixed(2)} : ${STREW.dim[2].toFixed(2)};
    c = mix(c, c * hue * 0.8, l == 0 ? ${STREW.tint[0].toFixed(2)} : l == 1 ? ${STREW.tint[1].toFixed(2)} : ${STREW.tint[2].toFixed(2)}) * dim;
    a *= l == 0 ? ${STREW.solid[0].toFixed(2)} : l == 1 ? ${STREW.solid[1].toFixed(2)} : ${STREW.solid[2].toFixed(2)};
    // the flakes on top throw their faint shadow on the deeper ones
    if (l > 0) c *= 1.0 - 0.3 * strewFlake((at + lamp * depth * 0.6) / cs + 2048.0, 0, u_few, px).w;
    acc += (1.0 - acc.a) * vec4(c * a, a);
  }
  // and on the paper, where the glue is thick enough to hold them over it
  float shade = strewFlake((pmm + lamp * thick * 0.9) / cs + 2048.0, 0, u_few, px * 2.0).w * strewThere(1, thick);
  acc.a += (1.0 - acc.a) * 0.22 * shade;
  return acc;
}
vec4 glitterFlakes(vec2 pmm, float dens, float tpmm, vec3 V, vec3 N) {
  if (dens < 0.004) return vec4(0.0);
  float cs = 0.2;
  vec3 base = toLin(u_glitter);
  if (u_holo > 0.5) base = vec3(0.78, 0.79, 0.82);
  // frame around the gel normal to scatter the flake normals in
  vec3 T1 = normalize(cross(abs(N.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), N));
  vec3 T2 = cross(N, T1);
  if (cs * tpmm < 2.0) {
    // flakes below ~2 px: the average body colour plus statistically placed glints. One
    // representative flake per pixel, hashed in mm space (stable when panning), decides whether
    // the pixel glints: its probability then follows the light direction like the real flakes.
    float cover = clamp(dens, 0.0, 1.0) * 0.8;
    vec2 pq = floor(pmm * tpmm);
    vec4 h = h42(pq + 17.0);
    vec2 tilt = (h.xy - 0.5) * 0.9;
    vec3 nf = normalize(N + T1 * tilt.x + T2 * tilt.y);
    float gl;
    vec3 c = flakeColor(base, nf, V, h.z, gl);
    // a pixel holds several flakes: only part of its area glints
    float area = clamp(cs * cs * tpmm * tpmm * 0.7, 0.15, 1.0);
    vec3 body = base * (diffuseL(N) * 0.24 + roomL(reflect(-V, N)) * 0.75 + specL(reflect(-V, N), 0.35, 0.5));
    c = body + (c - body) * area * step(h.w, dens);
    return vec4(c * cover, cover);
  }
  vec2 q = pmm / cs;
  vec2 ci = floor(q);
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 cell = ci + vec2(float(i), float(j));
      vec4 h = h42(cell + 31.7);
      if (h.x > dens * 0.9) continue;
      vec2 c = (cell + 0.2 + 0.6 * h.yz) * cs;
      vec2 d = pmm - c;
      float a = h.w * 6.2831;
      vec2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * d;
      float size = cs * (0.3 + 0.16 * fract(h.y * 7.31));
      float hex = max(abs(r.x), max(abs(0.5 * r.x + 0.866 * r.y), abs(0.5 * r.x - 0.866 * r.y)));
      float cov = clamp((size - hex) * tpmm + 0.5, 0.0, 1.0);
      if (cov <= 0.0) continue;
      vec4 h2 = h42(cell * 1.7 + 3.1);
      vec2 tilt = (h2.xy - 0.5) * 0.9;
      vec3 nf = normalize(N + T1 * tilt.x + T2 * tilt.y);
      float gl;
      vec3 c3 = flakeColor(base, nf, V, h2.z, gl);
      acc = acc * (1.0 - cov) + vec4(c3 * cov, cov);
    }
  return acc;
}
#endif

#if GT != 6
uniform sampler2D u_char;      // the card's burn marks (burn/charTex.ts): R = how brown
uniform vec4 u_charRect;       // x0, y0, width, height in canvas px; width 0 = none
#endif
#if GT == 4
/** Spray overspray droplets: x = droplet coverage, y = glint. */
vec2 speckles(vec2 pmm, float dens, float tpmm, vec3 V) {
  if (dens < 0.004) return vec2(0.0);
  float cs = 0.16;
  if (cs * tpmm < 1.6) {
    // droplets below ~1.6 px: a faint average plus the odd glint (hashed in mm space: stable)
    float tw = h12(floor(pmm * tpmm) * 1.7 + 3.0);
    return vec2(dens * 0.05, step(1.0 - dens * dens * 0.003, tw) * 0.5);
  }
  vec2 q = pmm / cs;
  vec2 ci = floor(q);
  float cov = 0.0, gl = 0.0;
  vec3 H = normalize(u_L + V);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 cell = ci + vec2(float(i), float(j));
      vec4 h = h42(cell + 7.3);
      if (h.x > dens * 0.35) continue;
      vec2 c = (cell + 0.15 + 0.7 * h.yz) * cs;
      float r = mix(0.018, 0.07, h.w * h.w);
      vec2 d = pmm - c;
      float dl = length(d);
      float k = clamp((r - dl) * tpmm + 0.5, 0.0, 1.0) * min(1.0, r * tpmm * 1.5);
      if (k <= 0.0) continue;
      vec2 qd = d / r;
      vec3 nd = normalize(vec3(u_rot * qd, sqrt(max(0.0, 1.0 - dot(qd, qd)))));
      cov = max(cov, k);
      gl = max(gl, k * pow(max(dot(nd, H), 0.0), 60.0));
    }
  return vec2(cov, gl);
}
#endif

#if GT == 6
${HOT_GLUE_MAIN}
#else
void main() {
  vec4 m = mapAt(v_tex);
  float tpmm = u_tpx / u_mmPerTexel;
  vec3 Lt = vec3(transpose(u_rot) * u_L.xy, u_L.z);
  float h0 = m.b * u_hmm + m.g * u_film;
#if GT == 2 || GT == 3 || GT == 5 || GT == 7
  float sh = castShadow(v_tex, h0, Lt);
#else
  float sh = 0.0;
#endif
  if (m.g < 0.004 && m.b < 0.004 && m.a < 0.004 && sh < 0.004) discard;
  // central differences over >= ~0.2 mm: the maps are generated at ~0.25 mm and bilinearly
  // upsampled, finer differences would show the cell facets in the highlights
  float e = max(max(1.0, 0.8 / u_tpx), 0.2 / u_mmPerTexel);
  float hl = hAt(v_tex - vec2(e, 0.0)), hr = hAt(v_tex + vec2(e, 0.0));
  float hu = hAt(v_tex - vec2(0.0, e)), hd = hAt(v_tex + vec2(0.0, e));
  vec2 g = vec2(hr - hl, hd - hu) / (2.0 * e * u_mmPerTexel);
#if GT == 7
  g *= 0.15;   // a pad is cut straight down: from above its sides are not seen, only its flat top
#endif
  vec3 nt = normalize(vec3(-g, 1.0));
  vec3 N = normalize(vec3(u_rot * nt.xy, nt.z));
  vec2 pmm = v_tex * u_mmPerTexel + vec2(u_seed * 3.7, u_seed * 1.9);
  vec3 P = vec3(v_canvas / u_pxPerMm, h0);
  vec3 V = normalize(u_cam - P);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  vec2 fc = gl_FragCoord.xy;
  vec3 C = toLin(texture(u_backdrop, fc / u_targetSize).rgb);
  vec3 col = C;
  float film = m.g, bead = m.b;
  vec3 Ng = N; float gMuch = 0.0, gA = 0.3;   // for mirrorMap
  float mv = ss(3.0, 9.0, tpmm);   // micro detail visibility
  vec2 ldir = normalize(Lt.xy + vec2(1e-5));

#if GT == 1
  // ---------------- glue stick: damp, darker, blotchy smear with a faint satin sheen
  float blot = 0.55 + 0.9 * fbm3(pmm * 0.7);
  // (u_wet -1: a swipe laid since GlueLayer.laid.film, dried: hardly seen but for a faint shine along its streaks and its crumbs)
  float wet = film * (0.35 + 0.65 * u_porosity) * blot * (u_wet < -0.5 ? mix(0.12, 0.45, ss(0.15, 0.55, dot(C, vec3(0.33)))) : 1.0);
  col = satur(C, 1.0 + 0.3 * wet) * (1.0 - 0.2 * wet);
  col *= mix(vec3(1.0), vec3(1.0, 0.99, 0.95), film * 0.6);
  // (the dried smear is matt and greyish: against coloured card that is all one sees of it)
  if (u_wet < -0.5) col = mix(col, toLin(vec3(0.8, 0.8, 0.78)) * diffuseL(N), 0.036 * film * (1.0 - ss(0.3, 0.7, dot(C, vec3(0.33)))));
  vec2 mn = (vec2(vn(pmm * 2.2), vn(pmm * 2.2 + 17.3)) - 0.5) * 0.5 * mv;
  vec3 Nm = normalize(N + vec3(u_rot * mn, 0.0));
  float gloss = film * (1.0 - 0.6 * u_porosity);
  col += fres(dot(Nm, V), 0.04) * envL(reflect(-V, Nm), 0.45, 0.8) * gloss * (u_wet < -0.5 ? 0.55 : 0.7);
  // waxy crumbs and lumps
  float lump = ss(0.08, 0.5, bead);
  // (a crumb of the new swipe is glue, not chalk: what it lies on shows through)
  col = mix(col, toLin(vec3(0.9, 0.89, 0.86)) * diffuseL(N), (u_wet < -0.5 ? 0.3 : 0.55) * lump);
  col += fres(nv, 0.04) * envL(R, 0.2, 1.5) * lump;
  Ng = Nm; gMuch = max(0.35 * gloss, lump); gA = 0.25;
#elif GT == 2 || GT == 5
  // ---------------- PVA (dried clear, glossy) / glitter gel
  float bc = ss(0.0, 0.05, bead);
  vec2 off = u_t2t * (-nt.xy * h0 * 0.33 / u_mmPerTexel);
  vec3 Cr = toLin(texture(u_backdrop, (fc + off) / u_targetSize).rgb);
  // the film soaks into / sits on the card like varnish: the card under it looks darker and richer
  // (the main cue of dried clear glue on coloured or dark card)
  float wet = film * (0.35 + 0.65 * u_porosity);
  // the glue switches off part of the scattering in the fibres (docs/DROPLETS.md: rho' = rho (1-k) / (1-k rho))
  float soak = 0.2 * clamp(film * 1.3 + bc, 0.0, 1.0) * (0.55 + 0.45 * u_porosity);
  col = Cr * (1.0 - soak) / (1.0 - soak * Cr) * (1.0 - 0.06 * wet);
  col *= mix(vec3(1.0), vec3(0.97, 0.93, 0.80), clamp(h0 / 0.8, 0.0, 1.0) * (0.06 + 0.9 * u_aging));
#if GT == 2
  // dried school glue is clear: only thick beads (> ~0.3 mm) stay faintly milky; A marks white
  // wisps where it was smeared thin (strokes). Scattering adds light whatever the card colour,
  // so keep it small: on dark card even 10 % reads as a grey blob.
  float wisp = m.a * (0.55 + 0.45 * vn(pmm * vec2(0.9, 3.0)));
  float haze = 0.04 * ss(0.3, 0.9, h0) + 0.11 * wisp;
  col = mix(col, toLin(vec3(0.86, 0.86, 0.83)) * diffuseL(N), haze);
#endif
#if GT == 5
  if (u_few > 0.0) {
    // gel 2: almost colourless (only the colour's hue, not its greyness), and what it lies on is hardly deepened
    vec3 hue = toLin(u_glitter); hue /= max(max(hue.r, max(hue.g, hue.b)), 1e-3);
    // (one bead: the paper a little deeper under it, a faint body of its own on dark paper)
    col = mix(C, Cr, 0.8);
    col = satur(col, 1.0 + 0.12 * bc) * (1.0 - 0.07 * bc) * mix(vec3(1.0), hue, bc * ${GG.gelHue});
    col += hue * diffuseL(N) * 0.014 * bc;
  } else col *= mix(vec3(1.0), mix(vec3(1.0), toLin(u_glitter), 0.5), bc * 0.7);
#endif
  // steep bead flanks: darker refraction rim; a bright caustic on the side away from the lamp
  float steep = ss(0.08, 0.55, 1.0 - nt.z);
  col *= mix(1.0, u_few > 0.0 ? 0.72 : 0.55, steep * bc);
  float caus = bc * ss(0.05, 0.6, dot(-nt.xy / max(length(nt.xy), 1e-4), ldir)) * ss(0.02, 0.3, 1.0 - nt.z);
  col += Cr * caus * 0.5 * u_int;
#if GT == 5
  vec4 gf;
  if (u_few > 0.0) {
    // gel 2: below about a pixel and a half a flake, the flakes of one place stand for all that a pixel holds
    float fine = 1.5 / ${GG.flakeMm.toFixed(3)};
    bool small = tpmm < fine;
    gf = suspended(small ? floor(pmm * fine) / fine + 0.5 / fine : pmm, h0, max(tpmm, fine), V, N) * ss(0.02, 0.14, bead);
  } else gf = glitterFlakes(pmm, m.a, tpmm, V, N);
  col = col * (1.0 - gf.a) + gf.rgb;
#endif
  float F = fres(nv, 0.045);
  // beads: sharp, small highlights; flat film: a broader, weaker sheen. Seen from above, a flat
  // glossy patch mirrors the dim region around the camera, not the bright ceiling: tone the room
  // reflection down where the surface faces the camera, so smears don't turn uniformly grey.
  // Thin brushed films (< ~0.3 mm) get their gloss from the brush ridges: a broad lamp lobe that
  // the ridge normals swing in and out of (streaky reflections) over a dark mirror image of the
  // room; tilted parts (the raised meniscus rim) get the sharp lamp highlight: a thin bright line.
  float tilt = ss(0.004, 0.08, 1.0 - nt.z);
  float thick = max(ss(0.25, 0.6, h0), ss(0.05, 0.25, 1.0 - nt.z));
  vec3 envB = specL(R, 0.03, 14.0) + roomL(R) * mix(0.35, 1.0, tilt);
  vec3 envT = specL(R, 0.2, 2.2) + specL(R, 0.03, 10.0) * tilt + roomL(R) * mix(0.12, 0.7, tilt);
  envB = mix(envT, envB, thick);
  vec3 envF = envL(R, 0.25, 1.0) - roomL(R) * mix(0.6, 0.2, tilt);
  float gF = film * (1.0 - 0.5 * u_porosity) * (1.0 - bc);
  col = col * (1.0 - F * max(bc, gF)) + F * (envB * bc + envF * gF);
#if GT == 5
  if (u_few > 0.0) {
    // the glue's smooth top passes over the flakes: an unbroken line of light lies above them, and a soft rim where it turns down
    float nh = max(dot(N, normalize(u_L + V)), 0.0);
    col += u_Lcol * u_int * bc * (0.55 * pow(nh, 90.0) + 0.07 * pow(nh, 12.0)) * (1.0 - sh);
    col += vec3(0.05) * bc * ss(0.25, 0.8, 1.0 - nt.z);
  }
#endif
  gMuch = max(bc, gF); gA = mix(0.15, 0.06, thick);
  float cover = max(bc, ss(0.03, 0.22, film));
  if (u_wet < -0.5) {
    // ---- white glue dried to a thin film (GlueLayer.laid.film): the card seen through it deeper, a shine on it, a low rim.
    // The card drank the water and went wavy: the film's shine and its shade go with those waves
    float on = ss(0.0, 0.5, film);
    vec2 q = pmm * 0.22;
    vec2 wave = vec2(vn(q + 3.1) - vn(q + 3.1 - vec2(0.12, 0.0)), vn(q + 3.1) - vn(q + 3.1 - vec2(0.0, 0.12))) / 0.12 + 0.5 * (vec2(vn(q * 2.7), vn(q * 2.7 + 9.4)) - 0.5);
    vec2 toLamp = normalize(Lt.xy + vec2(1e-5));
    float lean = dot(nt.xy, toLamp), waved = dot(wave, toLamp);
    vec3 Nf = normalize(vec3(u_rot * (nt.xy * 1.4 + wave * 0.06), nt.z));
    vec3 Rf = reflect(-V, Nf);
    float Ff = fres(clamp(dot(Nf, V), 0.0, 1.0), 0.045);
    vec3 deep = Cr * (1.0 - 0.13 * on) / (1.0 - 0.13 * on * Cr) * (1.0 - 0.015 * on);
    col = deep * (1.0 + 0.05 * on * waved);
    col += Ff * on * (specL(Rf, 0.06, 9.0) * 0.6 + specL(Rf, 0.3, 1.2) * 1.6 * ss(0.0, 0.6, waved) + roomL(Rf) * (0.14 + 0.2 * ss(-0.2, 0.8, waved)));
    // the rim: bright where it faces the lamp, a little dark behind; only there, never a line all round
    float steepF = ss(0.02, 0.22, lean);
    // (a thread of light that comes and goes along the edge)
    col += (vec3(1.0) - col) * on * steepF * 0.3 * ss(0.25, 0.75, vn(pmm * 0.55 + 17.0));
    col *= 1.0 - 0.14 * on * ss(0.02, 0.24, -lean);
    Ng = Nf; gMuch = on; gA = 0.06;
  } else if (u_wet > 0.5) {
    // still wet: opaque white with a smooth outline (from the coverage, not the height, whose edge shows the map's cells),
    // its slopes taken over half a millimetre; a soft contact shadow on the side away from the lamp and no line elsewhere
    float fw = clamp(fwidth(film), 0.04, 0.3);
    float wc = ss(0.5 - fw, 0.5 + fw, film);
    vec2 away = normalize(Lt.xy + vec2(1e-5)) / u_mmPerTexel;
    float shade = 0.5 * ss(0.35, 0.8, mapAt(v_tex + away * 0.3).g) + 0.5 * ss(0.35, 0.8, mapAt(v_tex + away * 0.75).g);
    float ew = 0.45 / u_mmPerTexel;
    vec2 gw = vec2(hAt(v_tex + vec2(ew, 0.0)) - hAt(v_tex - vec2(ew, 0.0)), hAt(v_tex + vec2(0.0, ew)) - hAt(v_tex - vec2(0.0, ew))) / 0.9;
    vec3 ntw = normalize(vec3(-gw, 1.0));
    vec3 Nw = normalize(vec3(u_rot * ntw.xy, ntw.z));
    vec3 Rw = reflect(-V, Nw);
    float Fw = fres(clamp(dot(Nw, V), 0.0, 1.0), 0.045);
    vec3 milk = toLin(vec3(0.93, 0.93, 0.915)) * diffuseL(Nw);
    vec3 glint = Fw * (specL(Rw, 0.03, 16.0) + specL(Rw, 0.14, 2.5) + roomL(Rw) * 0.35);
    vec3 under = C * (1.0 - 0.22 * shade);
#if GT == 2
    col = mix(under, milk + glint, wc);
#else
    // (u_wet 2: glitter glue that is a clear gel, GlueLayer.laid.gel: wet it is the dried colour under a wet skin)
    col = mix(under, mix(col, milk, u_wet > 1.5 ? 0.0 : 0.4) + glint, wc);
#endif
    sh = 0.0;
    Ng = Nw; gMuch = wc; gA = 0.06;
  } else {
    // dried: both flanks of the low rim read a little darker than the card, whichever way the lamp is
    col *= 1.0 - 0.13 * tilt * cover;
    // on white card the darkening and the reflections above all but vanish: there a dried film is known by its soft edge
    // (a little shade on the side away from the lamp, a little light on the side towards it, each about half a millimetre
    // wide: not an outline) and by its gloss (the brush ridges that face the lamp catch it)
    float onWhite = ss(0.45, 0.72, dot(C, vec3(0.2126, 0.7152, 0.0722)));
    vec2 toLamp = normalize(Lt.xy + vec2(1e-5));
    float dd = ss(0.03, 0.35, mapAt(v_tex + toLamp * 0.45 / u_mmPerTexel).g) - ss(0.03, 0.35, mapAt(v_tex - toLamp * 0.45 / u_mmPerTexel).g);
    col *= 1.0 - onWhite * (0.025 * cover + 0.07 * max(dd, 0.0));
    col += (vec3(1.0) - col) * onWhite * (0.18 * max(-dd, 0.0) + 0.25 * cover * ss(0.004, 0.06, dot(nt.xy, toLamp)));
  }
  col *= 1.0 - 0.25 * sh;
#elif GT == 3
  // ---------------- rubber cement: honey-coloured rubbery film + rolled crumbs
  float crumb = ss(0.05, 0.3, bead);
  vec3 amber = mix(vec3(0.97, 0.88, 0.66), vec3(0.84, 0.66, 0.38), clamp(u_aging, 0.0, 1.0));
  float fl = film * (0.7 + 0.3 * vn(pmm * 1.3));
  col = C * mix(vec3(1.0), amber, fl * 0.5);
  col = mix(col, toLin(vec3(0.88, 0.83, 0.70)) * diffuseL(N), fl * 0.05);
  col += fres(nv, 0.04) * envL(R, 0.5, 0.8) * fl * 0.6;
  // crumbs: pale, slightly translucent rolled rubber
  vec3 cA = toLin(mix(vec3(0.88, 0.83, 0.70), vec3(0.76, 0.69, 0.55), vn(pmm * 3.1)));
  col = mix(col, cA * diffuseL(N), crumb * 0.72);
  col += fres(nv, 0.04) * (specL(R, 0.15, 4.0) + roomL(R)) * crumb;
  gMuch = max(0.6 * fl, crumb); gA = 0.2;
  col *= 1.0 - 0.4 * sh;
#elif GT == 4
  // ---------------- spray adhesive: overspray mist + tacky sheen + fine droplet speckle
  // Dried spray mount is a web of tiny tacky droplets: on white card it reads as a faint greyish
  // wet mottle, on dark card as a dull whitish bloom with a satin sheen (it scatters a little light
  // and is glossier than the card), plus the odd glinting droplet.
  float fm = film * (0.7 + 0.6 * fbm3(pmm * 0.45 + 3.1));
  vec2 sp = speckles(pmm, film, tpmm, V);
  vec3 mist = toLin(vec3(0.83, 0.83, 0.81)) * diffuseL(vec3(0.0, 0.0, 1.0));
  // bloom: lighter on dark grounds, a slight grey/wet darkening on white (porous) card
  col = mix(C, mist, 0.032 * fm);
  col *= 1.0 - fm * (0.03 + 0.05 * u_porosity);
  // droplets: little clear domes, barely milky, with a glint
  col = mix(col, mix(C * 0.92, mist, 0.1), sp.x * 0.5);
  col += u_Lcol * u_int * sp.y * 0.2;
  // tacky satin sheen: orange-peel micro relief catching the lamp / window
  vec2 mn = (vec2(vn(pmm * 2.6), vn(pmm * 2.6 + 17.3)) - 0.5) * 0.22 * mix(0.4, 1.0, mv);
  vec3 Nm = normalize(N + vec3(u_rot * mn, 0.0));
  vec3 Rm = reflect(-V, Nm);
  col += fres(dot(Nm, V), 0.04) * (specL(Rm, 0.3, 1.2) + roomL(Rm) * 0.14) * fm * 0.8;
  float bc = ss(0.0, 0.08, bead);
  col += fres(nv, 0.04) * envL(R, 0.03, 4.0) * bc;
  col *= mix(1.0, 0.7, ss(0.1, 0.6, 1.0 - nt.z) * bc);
  Ng = Nm; gMuch = max(0.4 * fm, bc); gA = 0.21;
#elif GT == 7
  // ---------------- foam pad poking out from under the piece (references 07 foam tape / pads):
  // closed-cell PE foam: a fine honeycomb of ~0.25 mm cells (shallow dimples, slightly darker
  // walls), crushed and rougher on the cut sides; the exposed top is the adhesive face: a faint
  // tacky sheen with a little dust and maybe a fibre stuck to it.
  float fcv = ss(0.05, 0.35, film);
  vec2 vq = pmm / 0.26;
  vec2 vi = floor(vq);
  float f1 = 9.0, f2 = 9.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 cc = vi + vec2(float(i), float(j));
      vec2 pc = cc + 0.15 + 0.7 * h22(cc + 5.1);
      float d = length(vq - pc);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
  float wall = 1.0 - ss(0.0, 0.16, f2 - f1);
  float pore = ss(0.1, 0.65, f1);
  float side = ss(0.12, 0.5, 1.0 - nt.z);
  float cells = mv * (0.09 * pore + 0.06 * wall) * (1.0 + 0.8 * side);
  float rough = 1.0 - 0.08 * side * (0.6 + 0.4 * vn(pmm * vec2(7.0, 2.0)));
  vec3 foamA = toLin(vec3(0.95, 0.95, 0.93)) * (1.0 - cells) * rough * (0.97 + 0.03 * vn(pmm * 1.3));
  col = mix(C, foamA * diffuseL(N), fcv);
  float top = fcv * (1.0 - side);
  vec2 mn = (vec2(vn(pmm * 4.0), vn(pmm * 4.0 + 9.1)) - 0.5) * 0.14;
  vec3 Nm = normalize(N + vec3(u_rot * mn, 0.0));
  vec3 Rm = reflect(-V, Nm);
  col += fres(dot(Nm, V), 0.04) * (specL(Rm, 0.3, 1.2) + roomL(Rm) * 0.4) * top * 0.6;
  // dust specks and lint on the tacky face
  vec2 dq = pmm / 0.8;
  vec2 di = floor(dq);
  vec4 dh = h42(di + 77.0 + floor(u_seed));
  float dust = 0.0;
  if (dh.x < 0.09) {
    vec2 dc = (di + 0.2 + 0.6 * dh.yz) * 0.8;
    float r = 0.02 + 0.035 * dh.w;
    dust = clamp((r - length(pmm - dc)) * tpmm + 0.5, 0.0, 1.0) * min(1.0, r * tpmm * 1.5);
  }
  vec2 fq = pmm / 6.0;
  vec2 fi = floor(fq);
  vec4 fh = h42(fi + 191.0 + floor(u_seed));
  if (fh.x < 0.22) {
    vec2 a0 = (fi + 0.25 + 0.5 * fh.yz) * 6.0;
    float ang = fh.w * 6.2831;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 rel = pmm - a0;
    float u = dot(rel, dir);
    float v = dot(rel, vec2(-dir.y, dir.x)) - 0.25 * sin(u * 1.7 + fh.y * 6.0);
    float L = 0.8 + 1.6 * fh.z;
    float w = 0.012;
    float wpx = max(w, 0.45 / tpmm);
    float fib = ss(wpx + 0.5 / tpmm, wpx, abs(v)) * step(abs(u), L) * (w / wpx);
    dust = max(dust, fib * 0.8);
  }
  col = mix(col, toLin(vec3(0.38, 0.36, 0.33)) * diffuseL(N), dust * top * 0.75);
  Ng = Nm; gMuch = 0.6 * top; gA = 0.21;
  col *= 1.0 - 0.55 * sh;
#endif
  // over a burnt spot: glue browns with the paper, glitter glue turns black
  if (u_charRect.z > 0.0 && gMuch > 0.004) {
    float burnt = ss(0.3, 0.9, textureLod(u_char, (v_canvas - u_charRect.xy) / u_charRect.zw, 0.0).r);
    col *= mix(vec3(1.0), GT == 5 ? vec3(0.15) : vec3(0.42, 0.2, 0.07), burnt);
  }
  col = mix(C, col, clamp(u_opacity, 0.0, 1.0));
  o = vec4(toSrgb(col), 1.0);
  if (u_mirror > 1.5) o = mirrorMap(texture(u_backdrop, fc / u_targetSize), Ng, gMuch * clamp(u_opacity, 0.0, 1.0), gA, step(0.004, gMuch));
}
#endif
`;
}

// ---------------------------------------------------------------------------
// Tape
// ---------------------------------------------------------------------------

export const TAPE_VS = /* glsl */ `${G_HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;  // canvas px -> clip
uniform mat3 u_mat;   // tape mm -> canvas px
uniform vec4 u_quad;  // tape mm rect x0,y0,x1,y1
out vec2 v_mm;
out vec2 v_canvas;
void main() {
  vec2 p = mix(u_quad.xy, u_quad.zw, a_unit);
  v_mm = p;
  vec3 c = u_mat * vec3(p, 1.0);
  v_canvas = c.xy;
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;

/**
 * Overlap seam of two tape strips (tapeSeam.tapeOverlap): drawn with TAPE_VS over the TOP strip's rect after both strips are down.
 * Where the top strip lies over the under strip's rectangle (given in the top strip's frame) the doubled film passes less light:
 * output (0,0,0,a) with blend (ONE, ONE_MINUS_SRC_ALPHA) multiplies what is below by (1 - a). A thin darker line marks the under
 * strip's edge seen through the top film.
 */
export const SEAM_FS = /* glsl */ `${G_HEADER}
in vec2 v_mm;
uniform vec4 u_under;   // under strip centre (x, y) in the top frame, rotation (cos, sin)
uniform vec2 u_half;    // under strip half length, half width (mm)
uniform vec2 u_topHalf; // top strip half length, half width (mm)
uniform float u_dark;   // fraction of light lost in the overlap
uniform float u_tpmm;
out vec4 o;
void main() {
  float aa = 0.7 / u_tpmm;
  vec2 q = v_mm - u_under.xy;
  vec2 l = vec2(u_under.z * q.x + u_under.w * q.y, -u_under.w * q.x + u_under.z * q.y);
  vec2 d = u_half - abs(l);
  float inU = smoothstep(-aa, aa, min(d.x, d.y));
  vec2 t = u_topHalf - abs(v_mm);
  float inT = smoothstep(-aa, aa, min(t.x, t.y));
  float edge = exp(-pow(min(d.x, d.y) / max(0.05, aa), 2.0)) * inT;
  o = vec4(0.0, 0.0, 0.0, clamp(u_dark * (inU * inT + 0.8 * edge * step(0.0, min(d.x, d.y) + aa)), 0.0, 0.5));
}`;

/**
 * Clear tape where it leaves the card (TAP-006, strips with TapeLayer.edgeV): a second, small program over the strip, so the strip's own
 * program is the very one it was. It looks like tape there because the film's cut sides and saw-toothed end catch the light as thin lines,
 * the film bowing from the card down to the table throws back one soft band of the lamp, and the ground under the part that touches is a
 * little duller. Premultiplied over what is drawn; nothing on the card itself.
 */
export const TAPE_OFF_FS = /* glsl */ `${G_HEADER}
in vec2 v_mm;
in vec2 v_canvas;
uniform sampler2D u_prof;    // the strip's end profiles (tapeLook.tapeProfile): r, g = how far in the left and right ends are
uniform float u_len, u_wid, u_seed, u_profH, u_tpmm, u_pxPerMm, u_opacity;
uniform vec2 u_card;         // canvas px
uniform mat2 u_rot;          // tape frame -> canvas frame
uniform vec3 u_L;
uniform vec4 u_fold;
uniform vec3 u_part;
out vec4 o;
${G_COMMON}
vec2 ends(float y) {
  vec4 pr = textureLod(u_prof, vec2((y + u_profH) / (2.0 * u_profH), 0.5), 0.0);
  return vec2(-u_len * 0.5 + pr.r, u_len * 0.5 - pr.g);
}
void over(inout vec4 acc, vec3 c, float a) { a = clamp(a, 0.0, 1.0); acc = vec4(c * a, a) + acc * (1.0 - a); }
void main() {
  vec2 d = abs(v_canvas - u_card * 0.5) - u_card * 0.5;
  float dOff = max(d.x, d.y) / u_pxPerMm;             // mm past the card's edge
  if (dOff <= 0.0) discard;
  vec2 p = v_mm;
  float aa = 0.7 / u_tpmm, hw = u_wid * 0.5;
  vec2 e = ends(p.y);
  float cov = smoothstep(hw + aa, hw - aa, abs(p.y)) * smoothstep(e.x - aa, e.x + aa, p.x) * smoothstep(e.y + aa, e.y - aa, p.x);
  cov *= 1.0 - u_fold.w * smoothstep(-aa, aa, dot(u_fold.xy, p) - u_fold.z);
  if (u_part.y != 0.0) cov *= smoothstep(-aa, aa, (p.x - u_part.x) * u_part.y + (u_part.y < 0.0 ? 0.15 : 0.0));
  if (cov <= 0.0) discard;
  vec2 lt = transpose(u_rot) * u_L.xy;
  vec3 white = vec3(0.98, 0.99, 1.0), dark = vec3(0.04, 0.04, 0.05);
  vec4 acc = vec4(0.0);
  // the ground where the film has come down on it: a little duller
  over(acc, vec3(0.8, 0.8, 0.8), 0.05 * smoothstep(3.0, 6.0, dOff));
  // the surface of the film itself, faintly, and uneven
  over(acc, white, 0.03 + 0.04 * vn(vec2(p.x * 0.09 + u_seed, p.y * 0.22)));
  // the bow: one soft band across the strip a little way out from the edge, not ruled
  float at = dOff - 2.6 - 1.4 * (vn(vec2(p.y * 0.16 + u_seed, 3.0)) - 0.5) - 0.06 * p.y;
  over(acc, white, 0.26 * exp(-at * at / 1.4) * (0.35 + 0.65 * vn(vec2(p.y * 0.3 + u_seed * 3.0, 11.0))));
  over(acc, dark, 0.035 * exp(-pow(at - 2.0, 2.0) / 2.0));
  // the cut faces catch the light only where they happen to turn to it (by seed): long faint stretches, a short bright one here and
  // there, brighter on what faces the lamp; a dark line beside the bright one is the thickness of the film
  float w = max(0.1, aa);
  float inS = hw - abs(p.y), side = p.y < 0.0 ? -1.0 : 1.0;
  float lit = smoothstep(-0.25, 0.25, side * lt.y);
  float glim = smoothstep(0.52, 0.8, vn(vec2(p.x * 0.23 + u_seed * 1.7, side * 5.0 + 9.0)));
  float here = mix(0.25, 1.0, vn(vec2(p.x * 0.11 + u_seed, side * 3.0)));
  over(acc, dark, (0.08 + 0.2 * glim + 0.08 * (1.0 - lit)) * here * exp(-pow((inS - 0.3) / w, 2.0)));
  over(acc, white, (0.05 * here + mix(0.2, 0.5, lit) * glim) * exp(-pow((inS - 0.08) / w, 2.0)));
  // the ends: the teeth of the dispenser (or the snip of scissors), following the very outline; some teeth bright, most faint
  float left = p.x - e.x, right = e.y - p.x, atEnd = left < right ? -1.0 : 1.0;
  vec2 e2 = ends(p.y + 0.08);
  float slope = (left < right ? e2.x - e.x : e2.y - e.y) / 0.08;
  float inE = min(left, right) / sqrt(1.0 + min(slope * slope, 9.0));
  float tooth = smoothstep(0.56, 0.72, vn(vec2(p.y * 0.85 + u_seed * 2.3, atEnd * 4.0 + 13.0)));
  float facing = smoothstep(-0.3, 0.3, atEnd * lt.x);
  over(acc, dark, (0.04 + 0.2 * tooth) * exp(-pow((inE - 0.32) / w, 2.0)));
  over(acc, white, (0.04 + mix(0.35, 0.65, facing) * tooth) * exp(-pow((inE - 0.08) / w, 2.0)));
  // (a millimetre of film beside a bright tooth catches a little)
  over(acc, white, 0.08 * tooth * exp(-inE / 0.8));
  o = acc * (cov * smoothstep(0.0, 0.35, dOff) * clamp(u_opacity, 0.0, 1.0));
}`;

/**
 * Paper tape that burnt (burn/tape.ts), a program of its own so that every other strip has the very one it had: the brown and the char of its marks
 * (build/burnPiece.ts bakeStripSteps, sRGB) on its lit colour. Char is matt; right at the rim the glue under the tape came to the top and
 * dried there, a little darker and shinier.
 */
const TAPE_FIRE_IN = /* glsl */ `
uniform sampler2D u_fireMul, u_fireAdd;
uniform mat3 u_fireUv;       // canvas px -> the picture of the marks
uniform vec3 u_fireOwn;      // the colour it was reckoned with, sRGB
`;
const TAPE_FIRE = /* glsl */ `
  {
    vec2 q = (u_fireUv * vec3(v_canvas, 1.0)).xy;
    if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) {
      vec3 m = textureLod(u_fireMul, q, 0.0).rgb;
      vec4 a = textureLod(u_fireAdd, q, 0.0);
      col *= toLin(clamp(u_fireOwn * m + a.rgb, 0.0, 1.0)) / toLin(u_fireOwn);
      float charred = 1.0 - dot(m, vec3(0.3333)), rim = ss(0.35, 0.7, a.a) * (1.0 - ss(0.88, 0.97, a.a)) * (0.4 + 0.6 * vn(p * 1.3 + u_seed));
      // (the glue shines where it went brown; char is dull)
      rim *= 1.0 - ss(0.45, 0.72, charred);
      col *= 1.0 - 0.18 * rim;
      col += 0.05 * rim * envL(reflect(-V, N), 0.22, 1.2);
      gMuch = mix(gMuch, 0.12, charred) + 0.5 * rim;
      gA = mix(gA, 0.24, rim);
      through *= 1.0 - 0.8 * charred;
    }
  }`;

/** Tape fragment shader for one kind (0 clear 1 masking 2 washi 3 duct 4 electrical). `fire`: for a strip that burnt. */
function tapeText(kind: number, debug: number, fire: boolean): string {
  return /* glsl */ `${G_HEADER}
#define TK ${kind | 0}
#define TAPE_DEBUG ${debug | 0}
in vec2 v_mm;
in vec2 v_canvas;
uniform sampler2D u_backdrop;
uniform sampler2D u_height;
uniform sampler2D u_prof;    // end profiles + fibre lengths across the width (see tapeLook.tapeProfile)
uniform vec2 u_targetSize;
uniform mat2 u_m2t;          // tape mm offset -> target px offset
uniform mat2 u_rot;          // tape frame -> canvas frame
uniform float u_tpmm;        // target px per mm
uniform float u_pxPerMm;
uniform float u_len, u_wid, u_seed, u_profH;
#if TK == 1 || TK == 2 || TK == 3
uniform sampler2D u_long;    // duct lengthwise rip (tapeLook.tapeLongEdges) or masking/washi long-edge fray (tapeSeam.paperFrayEdges), see longAt
uniform float u_longOn;      // 1 = this strip has a lengthwise rip, 0 = none (the default)
uniform vec2 u_longSides;    // which long edge is torn: x = the one at y < 0, y = the one at y > 0
#endif
uniform vec3 u_col, u_col2;  // sRGB
uniform vec4 u_bare;         // the card's colour; a: there may be nothing round the card
uniform int u_pattern;
uniform vec4 u_lift;         // lift0 mm, len0 mm, lift1 mm, len1 mm
uniform float u_matte;
uniform float u_loose;     // clear tape never rubbed down: how much lies loose (0 = none)
uniform float u_real;      // 1 = laid since version 4 (tapeSkill.tapeReal): creases, flat air
uniform vec4 u_crease[8];    // x, y (tape mm), angle, strength: the wrinkles (tapeLook.wrinkles; skill, glue/tapeSkill.ts)
uniform vec4 u_fold;         // an end folded onto itself (tapeLook.endFold): line n.p = c (xy n, z c), w = on
uniform float u_press;       // slope of the uneven pressure: low-frequency stretch and bunching of the film (skill; 0 = pressed flat)
uniform vec4 u_bubble[3];
uniform float u_porosity, u_aging, u_hasHeight, u_opacity;
uniform float u_top;       // the paper under the strip is pressed down to this height (mm)
uniform sampler2D u_tent;    // tent field (see TENT_*): r = surface mm, g = tape mm
uniform float u_tentOn;      // 1 = use the tent field, 0 = small local ring (flat pieces)
uniform vec3 u_tentGrid;     // x0, y0 (mm), cell (mm)
uniform vec2 u_tentN;        // grid size (cells)
uniform vec2 u_tentTex;      // tent texture size (texels; powers of two)
uniform float u_eoK;         // Edge shadow strength (finish.edgeOcclusion x capture trim); 0 = no ring (docs/EDGE_FIBRES.md section 9)
uniform float u_eoSoft;      // the key's softness 0..1 (the shadow pass's eoSoft(par.x))
uniform vec3 u_eoAmb;        // the ambient share of the light per channel, 1 - sTint of the shadow slot
uniform vec3 u_eoClip;       // card w, h (canvas px), on: the ring stops at the card edge when the table shows (as a piece's)
out vec4 o;${fire ? TAPE_FIRE_IN : ''}
${G_COMMON}
${G_LIGHT}
${edgeOcclusionGlsl()}
${edgeOcclusionTintGlsl()}
${edgeOcclusionRampGlsl()}
// the long-edge hairs of this kind (render/edgeFibres.TAPE_EDGE_FIBRES / TAPE_EDGE_LOOK, docs/EDGE_FIBRES.md 14); u_efK = Edge fibres strength, 0 = off
${tapeEdgeDefinesGlsl(TAPE_RING_KINDS[kind | 0] ?? 'clear')}
#if TEF_ON
uniform float u_efK;
${edgeFibresCapsuleGlsl()}
#endif
// the step the strip makes over what it lies on: its thickness (render/edgeFibres.TAPE_THICKNESS_MM), mm
#define EO_TAPE_H ${tapeRingStepMm(kind).toFixed(3)}

// The profile has a box-filtered mip chain (tapeLook.profileMips): read at the pixel footprint, a torn
// end's sub-pixel wiggle is averaged out instead of point-sampled into a staircase (critic paper-J).
// (filtered over ~2 px: a box over exactly 1 px still lets wiggles at the pixel's own scale alias)
#if TK == 3
// (duct tape: its scrim tear is a clean staircase, not a wiggle, so a box over ~1.3 px keeps the risers crisp)
#define PROF_LOD_BIAS 0.4
#else
#define PROF_LOD_BIAS 1.0
#endif
float profLod() { return max(0.0, log2(float(textureSize(u_prof, 0).x) / (2.0 * u_profH * u_tpmm)) + PROF_LOD_BIAS); }
vec4 prof(float y) { return textureLod(u_prof, vec2((y + u_profH) / (2.0 * u_profH), 0.5), profLod()); }
// fibre length cap (tapeLook.tapeProfile) and width (mm): paper fibres ~25 um, duct scrim yarns ~0.3 mm
// (FIB_X0..1: the footprint LODs over which single fibres give way to their mean coverage)
#if TK == 1
#define FIB_MAX 0.65
#define FIB_W 0.025
#define FIB_X0 2.0
#define FIB_X1 4.0
#elif TK == 2
#define FIB_MAX 1.5
#define FIB_W 0.025
#define FIB_X0 2.0
#define FIB_X1 4.0
#elif TK == 3
#define FIB_MAX ${DUCT_FIB_MAX.toFixed(1)}
#define FIB_W ${DUCT_THREAD_MM.toFixed(2)}
#define DUCT_PW ${DUCT_WARP_MM.toFixed(3)}
#define DUCT_PF ${DUCT_WEFT_MM.toFixed(3)}
#define FIB_X0 3.0
#define FIB_X1 5.0
#else
#define FIB_MAX 1.3
#define FIB_W 0.1
#define FIB_X0 2.0
#define FIB_X1 4.0
#endif

/** Tent field at tape mm q: x = supporting surface height, y = tape height (>= surface). */
vec2 tentAt(vec2 q) {
  vec2 c = clamp((q - u_tentGrid.xy) / u_tentGrid.z, vec2(0.5), u_tentN - 0.5);
  vec2 t = texture(u_tent, c / u_tentTex).rg;
  return vec2(t.r, max(t.r, t.g));
}

// the roll's width, everywhere: tape does not stretch or neck (only a fold takes something off the outline)
float halfW(float x) { return u_wid * 0.5; }

#if TK == 1 || TK == 2 || TK == 3
// Lengthwise rip of a duct strip (GLU-118, tapeLook.tapeLongEdges): R,G = inward offset and loose-thread stub length (mm) of the edge at
// y < 0, B,A the same for y > 0, over x in [-len/2, len/2]. Returns (offset, stub) of the edge under p; 0 unless the strip has the flag
// and that side is torn (u_longOn = 0 by default: every other strip takes the old path untouched).
vec2 longAt(vec2 p) {
  if (u_longOn < 0.5) return vec2(0.0);
  float s = p.y < 0.0 ? 0.0 : 1.0;
  if ((s < 0.5 ? u_longSides.x : u_longSides.y) < 0.5) return vec2(0.0);
  float N = float(textureSize(u_long, 0).x);
  float lod = clamp(log2(N / (u_len * u_tpmm)) - 0.5, 0.0, 4.0);
  vec4 t = textureLod(u_long, vec2((p.x + u_len * 0.5) / u_len, 0.5), lod);
  return s < 0.5 ? t.rg : t.ba;
}
#endif

// the part of the strip beyond its end-fold line: it is not there any more (it lies turned over on the strip)
float foldCut(vec2 p, float aa) { return u_fold.w * ss(-aa, aa, dot(u_fold.xy, p) - u_fold.z); }

float covFlat(vec2 p, float aa) {
  vec4 pr = prof(p.y);
  float hw = halfW(p.x);
#if TK == 1 || TK == 2 || TK == 3
  hw -= longAt(p).x;
#endif
  float e0 = -u_len * 0.5 + pr.r, e1 = u_len * 0.5 - pr.g;
  return ss(hw + aa, hw - aa, abs(p.y)) * ss(e0 - aa, e0 + aa, p.x) * ss(e1 + aa, e1 - aa, p.x);
}
// one straight piece of a pinched strip (tapePose): x = where the pleat crosses it, y = which side of it is drawn here
// (-1 before, +1 beyond, 0 = the strip is in one piece), z = the long edge the pleat is widest at
uniform vec3 u_part;
float partCov(vec2 p, float aa) {
  if (u_part.y == 0.0) return 1.0;
  return ss(-aa, aa, (p.x - u_part.x) * u_part.y + (u_part.y < 0.0 ? 0.15 : 0.0));
}
float covAt(vec2 p, float aa) { return covFlat(p, aa) * (1.0 - foldCut(p, aa)) * partCov(p, aa); }

// The coverage of the strip inside a disc of radius R around q (mm): the exact half-plane disc profile (eoRamp) across the width
// and at each end, multiplied, so a long edge has the piece ring's profile and a corner the quarter-plane value. The slit edge (hw)
// and the torn-end lines (e0, e1) are the ones main() already fetched at the pixel (the disc centre is 0.1 to 0.4 mm away: the
// edge noise there is the same to a hair, and re-fetching them cost a texture tap and a noise evaluation per variant: compile time).
float tapeDiscCov(vec2 q, float R, float hw, float e0, float e1) {
  // one ramp for the two ends (the nearer one; the far end is more than R away on any strip longer than 2 R: its ramp is exactly 1)
  return eoRamp(abs(q.y) - hw, R) * eoRamp(max(e0 - q.x, q.x - e1), R);
}

float liftAt(float x) {
  float l0 = u_lift.x * ss(-u_len * 0.5 + u_lift.y, -u_len * 0.5, x);
  float l1 = u_lift.z * ss(u_len * 0.5 - u_lift.w, u_len * 0.5, x);
  return l0 * l0 / max(u_lift.x, 1e-4) + l1 * l1 / max(u_lift.z, 1e-4);
}

#if TK == 5
#define GT_MM 0.25
// Glitter tape (TAP-004): very fine flakes, one to a cell, in shades of the tape's own colour. They are fixed on the strip (tape mm), so
// they neither crawl nor change when the view does. Returns the light of the flake at q (linear); n: the strip's normal there (tape frame).
vec3 gtFlake(vec2 q, vec3 n, vec3 H, vec3 dye) {
  vec2 g = q / GT_MM + u_seed * 7.0;
  vec2 c = floor(g);
  float best = 9.0;
  vec2 id = c;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = c + vec2(float(i), float(j));
    vec2 v = g - o - 0.1 - 0.8 * h42(o).xy;
    float d = dot(v, v);
    if (d < best) { best = d; id = o; }
  }
  vec4 h = h42(id + 211.0), k = h42(id + 977.0);
  // the shades of one colour family: greener and bluer, deeper and paler, a few bare silver ones
  float turn = (h.x - 0.5) * 0.3;
  vec3 grey = vec3(0.57735);
  vec3 turned = max(dye * cos(turn) + cross(grey, dye) * sin(turn) + grey * dot(grey, dye) * (1.0 - cos(turn)), 0.0);
  float cool = smoothstep(0.1, 0.55, (min(dye.g, dye.b) - dye.r) / max(max(dye.g, dye.b), 1e-3));
  vec3 alb = mix(turned, dye * mix(vec3(0.75, 1.08, 0.86), vec3(0.7, 0.95, 1.3), h.x), cool) * (0.6 + 1.0 * h.y * h.y);
  alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.55, 0.15))), 0.12);
  alb = mix(alb, vec3(0.75), step(0.86, h.z));
  vec3 nf = normalize(n + vec3((k.xy - 0.5) * 0.75, 0.0));
  float glint = pow(max(dot(nf, H), 0.0), 60.0);
  return alb * diffuseL(normalize(mix(n, nf, 0.5))) * 0.95 + (0.25 + 0.75 * alb) * glint * u_Lcol * u_int * (0.35 + 1.3 * k.z * k.z) * 0.8;
}
#endif

#if TK == 2
/** Washi print: returns ink coverage. */
float washiInk(vec2 p, float aa) {
  int pat = u_pattern - (u_pattern / 5) * 5;
  if (pat == 0) {          // polka dots
    vec2 cell = vec2(4.6, 4.0);
    vec2 q = p / cell;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = (fract(q) - 0.5) * cell;
    return ss(1.05 + aa, 1.05 - aa, length(f));
  } else if (pat == 1) {   // diagonal stripes
    float t = abs(fract((p.x + p.y) / 3.4) - 0.5) * 3.4;
    return ss(0.85 + aa, 0.85 - aa, t);
  } else if (pat == 2) {   // little stars
    vec2 cell = vec2(6.0, 5.2);
    vec2 q = p / cell;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = (fract(q) - 0.5) * cell;
    float a = atan(f.y, f.x) + 1.5708;
    float r = length(f);
    float k = cos(5.0 * a) * 0.5 + 0.5;
    float rad = mix(0.55, 1.35, k);
    return ss(rad + aa, rad - aa, r);
  } else if (pat == 3) {   // plaid
    float bx = abs(fract(p.x / 6.0) - 0.5) * 6.0;
    float by = abs(p.y);
    float a1 = ss(1.0 + aa, 1.0 - aa, bx) * 0.55;
    float a2 = ss(1.2 + aa, 1.2 - aa, by) * 0.55;
    float thin = ss(0.18 + aa, 0.18 - aa, abs(fract(p.x / 6.0 + 0.5) - 0.5) * 6.0) * 0.7;
    return clamp(a1 + a2 + thin, 0.0, 0.95);
  }
  // snowflake-ish crosses
  vec2 cell = vec2(5.5, 5.5);
  vec2 f = (fract(p / cell) - 0.5) * cell;
  float a = min(abs(f.x), abs(f.y));
  float b = min(abs(f.x - f.y), abs(f.x + f.y)) * 0.7071;
  float arm = min(a, b);
  return ss(0.18 + aa, 0.18 - aa, arm) * ss(1.5 + aa, 1.5 - aa, length(f));
}
#endif

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return length(p - a - ab * t);
}

void main() {
  vec2 p = v_mm;
  float aa = 0.6 / u_tpmm;
  vec3 Lt = normalize(vec3(transpose(u_rot) * u_L.xy, u_L.z));
  vec4 pr = prof(p.y);
  float hw = halfW(p.x);
#if TK == 1 || TK == 2 || TK == 3
  vec2 lg = longAt(p);
  hw -= lg.x;
#endif
  float e0 = -u_len * 0.5 + pr.r, e1 = u_len * 0.5 - pr.g;
  // ends: pixel-footprint coverage. Each end's distance over its screen gradient is the distance in px
  // across the (pre-filtered) end line, so a slanted or wavy torn end is anti-aliased across itself,
  // not only along the tape (a square end: the same +-0.6 px ramp as before)
  float d0 = p.x - e0, d1 = e1 - p.x;
  float g0 = clamp(length(vec2(dFdx(d0), dFdy(d0))) * u_tpmm, 0.5, 4.0);
  float g1 = clamp(length(vec2(dFdx(d1), dFdy(d1))) * u_tpmm, 0.5, 4.0);
  float c0 = ss(-0.6, 0.6, d0 * u_tpmm / g0), c1 = ss(-0.6, 0.6, d1 * u_tpmm / g1);
  float cov = ss(hw + aa, hw - aa, abs(p.y)) * c0 * c1;
  float fib = 0.0;
#if TK == 1 || TK == 2 || TK == 3
  // fibres / scrim threads beyond torn ends. Each profile sample is one fibre (lengths FIB_P * u^2 *
  // FIB_MAX, tapeLook.tapeProfile). Up to a few per px they are drawn one by one; once a pixel spans
  // many, it sees their mean coverage at its distance b beyond the end, P(L > b) = 3 Lm / FIB_MAX *
  // (1 - sqrt(b / FIB_MAX)) from the footprint's mean length Lm (the mip): a soft fuzz that thins
  // outwards, like the paper tears' fibres, instead of stray single pixels.
  {
    float b0 = e0 - p.x, b1 = p.x - e1;
    bool left = b0 > b1;
    float b = max(b0, b1);
    if (b > -aa && abs(p.y) < hw + aa) {
      float lod = profLod();
      float Lm = left ? pr.b : pr.a;
#if TK == 3
      // duct scrim yarns: straight, one width, crisp. Each is a run of profile samples of the same length;
      // read the two samples around p.y without filtering (lengths) and ramp the yarn's coverage across the
      // sample boundary (anti-aliasing: a ramp over one sample is a px or so at export scale)
      float pn = float(textureSize(u_prof, 0).x);
      // (the yarn is limp: it wanders and hooks as it leaves the cloth)
      float curl = (vn(vec2(b * 2.2, p.y * 0.7 + (left ? 0.0 : 13.0) + u_seed)) - 0.5) * 1.0 * ss(0.05, 0.5, b);
      float fy = (p.y + curl + u_profH) / (2.0 * u_profH) * pn - 0.5;
      int j0 = int(floor(fy));
      float jt = fy - float(j0);
      int jm = int(pn) - 1;
      vec4 a0 = texelFetch(u_prof, ivec2(clamp(j0, 0, jm), 0), 0);
      vec4 a1 = texelFetch(u_prof, ivec2(clamp(j0 + 1, 0, jm), 0), 0);
      float l0 = left ? a0.b : a0.a, l1 = left ? a1.b : a1.a;
      float lmin = min(l0, l1), lmax = max(l0, l1);
      float L1 = lmin > 0.0 ? mix(l0, l1, jt) : lmax;
      float ypres = lmin > 0.0 ? 1.0 : mix(l0, l1, jt) / max(lmax, 1e-4);
      // (since version 4: a thread stays nearly straight, only leaning a little)
      if (u_real > 0.5) {
        float slant = (h12(vec2(floor(p.y * 0.55 + 0.5) + floor(u_seed * 7.0), left ? 3.0 : 9.0)) - 0.5) * 1.0;
        fy = (p.y + slant * max(b, 0.0) + 0.08 * slant * max(b, 0.0) * max(b, 0.0) + u_profH) / (2.0 * u_profH) * pn - 0.5;
        j0 = int(floor(fy)); jt = fy - float(j0);
        a0 = texelFetch(u_prof, ivec2(clamp(j0, 0, jm), 0), 0); a1 = texelFetch(u_prof, ivec2(clamp(j0 + 1, 0, jm), 0), 0);
        l0 = left ? a0.b : a0.a; l1 = left ? a1.b : a1.a;
        lmin = min(l0, l1); lmax = max(l0, l1);
        L1 = lmin > 0.0 ? mix(l0, l1, jt) : lmax;
        ypres = lmin > 0.0 ? 1.0 : mix(l0, l1, jt) / max(lmax, 1e-4);
      }
      // the yarn unravels over its last ~0.4 mm: filaments of slightly different length
      float bt = b + (vn(vec2(p.y * 22.0 + (left ? 0.0 : 31.0), u_seed + 17.0)) - 0.5) * 0.5 * ss(0.5, 1.5, L1);
#else
      vec4 pr0 = textureLod(u_prof, vec2((p.y + u_profH) / (2.0 * u_profH), 0.5), 0.0);
      float L1 = left ? pr0.b : pr0.a;
      float bt = b;
      float ypres = 1.0;
#endif
      // (a fibre thinner than a px is a faint line, not a full stray pixel; the mean only stands for the
      // lengths once a pixel spans several fibres)
      float fw = min(1.0, FIB_W * u_tpmm);
#if TK == 3
      if (u_real > 0.5) fw = min(1.0, 0.16 * u_tpmm);
#endif
      float one = ss(L1 + aa, max(L1 - aa, 0.0), bt) * ss(0.0, 2.0 * aa, L1) * fw * ypres;
      float many = clamp(3.0 * Lm / FIB_MAX, 0.0, 1.0) * max(0.0, 1.0 - sqrt(max(b, 0.0) / FIB_MAX));
      fib = mix(one, many, ss(FIB_X0, FIB_X1, lod)) * (1.0 - (left ? c0 : c1)) * ss(hw + aa, hw - aa, abs(p.y));
#if TK == 3
      // the film tears (or is cut) a hair short of the cloth: a thin pale lip of bare scrim beyond the end
      float lw = 0.1 + 0.17 * vn(vec2(p.y * 3.1, u_seed + 41.0));
      fib = max(fib, 0.85 * ss(lw + aa, lw - aa, b) * (1.0 - (left ? c0 : c1)) * ss(hw + aa, hw - aa, abs(p.y)));
#endif
    }
  }
#endif
#if TK == 3
  // the loose weft threads of a lengthwise rip: cloth colour beyond the film edge, no film gloss (drawn through fib)
  if (lg.y > 0.0) {
    float dd = hw - abs(p.y);
    fib = max(fib, ss(aa, -aa, dd) * ss(-lg.y - aa, -lg.y + aa, dd) * ss(0.0, 2.0 * aa, lg.y));
  }
#endif
  // ---- fuzzy long edges (owner answer fibres-tape-edges): short hairs along both long sides, the shared hair law (render/edgeFibres
  // efCapsule: the same capsule, bend and visibility floor as a paper edge). Roots are hashed per cell along the tape (mm), so a hair is
  // the same at every zoom; none past the torn ends (those keep their own fibres above)
  float hA = 0.0;
#if TEF_ON
  {
    // (branch-free: a nested if here costs compile time per variant on ANGLE/D3D11; the gate is a product)
    float dE = abs(p.y) - hw;
    float pixMm = 1.0 / u_tpmm;
    float side = p.y < 0.0 ? 1.0 : 0.0;
    float sk = floor(mod(u_seed, 997.0)) * 211.0;
    float pres = min(1.0, u_efK);
    float hcov = 0.0;
    // one hair per cell of 1 / TEF_PERMM mm along the edge; a share TEF_PL of them are the long class (washi's kozo hairs)
    float C = 1.0 / TEF_PERMM;
    float cx0 = floor(p.x / C);
    for (int k = 0; k < 3; k++) {
      float cx = cx0 + float(k - 1);
      vec4 h = h42(vec2(cx + sk, 600.0 + side));
      vec4 h2 = fract(h.wxyz * 37.31 + h.yzwx * 11.77 + 0.5);
      float rootx = (cx + h.x) * C;
      float len = mix(TEF_S_LMIN, TEF_S_LMAX, h2.x * h2.y);
      float lw = TEF_W, lb = TEF_BEND_S, lm = TEF_S_LMAX;
#if TEF_HASL
      float lg = step(1.0 - TEF_PL, fract(h.y * 5.13 + h2.z));
      len = mix(len, min(TEF_L_LMAX, TEF_L_LMED * exp(h2.x + h2.y + h2.z - 1.5)), lg);
      lw *= mix(1.0, EF_LONGW, lg);
      lb = mix(lb, TEF_BEND_L, lg);
      lm = mix(lm, TEF_L_LMAX, lg);
#endif
      float hc = efCapsule(p.x - rootx, dE, len, (2.0 * h.z - 1.0) * TEF_ANG, h2.w, lw, pixMm, lb, lm);
      hc *= step(h.w, pres) * step(e0, rootx) * step(rootx, e1);
      hcov = hcov + hc - hcov * hc;
    }
    hA = min(1.0, hcov * TEF_OP * min(1.4, 0.6 + 0.4 * u_efK)) * (1.0 - cov) * step(0.0001, u_efK) * step(-aa, dE);
  }
#endif
  float pk = partCov(p, aa);
  cov *= pk;
  fib *= pk;
  hA *= pk;
  // ---- the folded end: cut off beyond the line and folded under, sticky side to sticky side. Over the strip that is a
  // doubled band (flapD); where the skewed fold lets the under layer peek past a long side, its sticky face shows (flap)
  float fd = dot(u_fold.xy, p) - u_fold.z;
  float flap = 0.0, flapD = 0.0;
  if (u_fold.w > 0.5) {
    float kept = 1.0 - foldCut(p, aa);
    cov *= kept;
    fib *= kept;
    hA *= kept;
    if (fd < 0.5) {
      float inW = ss(hw + aa, hw - aa, abs(p.y));
      float under = covFlat(p - 2.0 * min(fd, 0.0) * u_fold.xy, aa) * kept * pk;
      flapD = under * inW;
      flap = under * (1.0 - inW) * ss(hw + 1.6, hw + 1.2, abs(p.y));
    }
  }
  float lift = liftAt(p.x);
  vec2 uvT = gl_FragCoord.xy / u_targetSize;

  // ---- surface below (height buffer): the tape bridges steps instead of hugging them
  float hU = 0.0, gap = 0.0;
  float keyLeft = 1.0;                                   // how much of the main lamp reaches the surface below (render/shaders/shadow.ts)
  vec2 grad = vec2(0.0);
  bool tent = u_hasHeight > 0.5 && u_tentOn > 0.5;
  if (u_hasHeight > 0.5) {
    vec4 hb0 = texture(u_height, uvT);
    hU = min(hb0.r, u_top);
    keyLeft = hb0.g;
    if (tent) {
      // tape height from the tent field (smooth, drapes over big steps at a limited slope)
      float T = max(tentAt(p).y, hU);
      gap = T - hU;
      // tape has some bending stiffness: the bend over a step edge is rounded (~0.4 mm), which also
      // keeps glossy tapes from showing a jagged pixel-thin highlight along the crest
      float e = max(1.5 * u_tentGrid.z, 0.4);
      grad = vec2(tentAt(p + vec2(e, 0.0)).y - tentAt(p - vec2(e, 0.0)).y, tentAt(p + vec2(0.0, e)).y - tentAt(p - vec2(0.0, e)).y) / (2.0 * e);
    } else {
      float r = 1.3;
      float hs = hU, hmax = hU;
      vec2 gs = vec2(0.0);
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982;
        vec2 d = vec2(cos(a), sin(a));
        float h = texture(u_height, uvT + (u_m2t * (d * r)) / u_targetSize).r;
        hs += h;
        hmax = max(hmax, h);
        gs += d * h;
      }
      float hb = hs / 9.0;
      float hT = max(hU, mix(hb, hmax, 0.5));
      gap = hT - hU;
      grad = gs / (4.0 * r);
    }
  }
  float gapAll = gap + lift;

  // ---- shadow of the tape (thin, but lifted ends and tented bits cast a real shadow)
  float lxy = length(Lt.xy);
  float tanE = Lt.z / max(lxy, 1e-3);
  vec2 ldir = Lt.xy / max(lxy, 1e-4);
#if TK == 0
  float shOp = 0.2;
#elif TK == 2
  float shOp = 0.4;
#elif TK == 5
  float shOp = 0.25;
#else
  float shOp = 0.6;
#endif
  float shadow;
  if (tent) {
    // march towards the light: is there tape in the air (above its own support) between us and the lamp?
    float occ = 0.0;
    float t = 0.12;
    for (int k = 0; k < 7; k++) {
      vec2 q = p + ldir * t;
      vec2 tq = tentAt(q);
      float Tq = tq.y + liftAt(q.x) + 0.05;
      float air = Tq - tq.x;
      float ray = hU + t * tanE;
      float pen = 0.04 + t * (0.1 + 0.3 * u_soft);
      float oc = clamp((Tq - ray) / pen, 0.0, 1.0) * ss(0.04, 0.2, air);
      // penumbra: the lamp's angular size blurs the tent's shadow edge by ~t * lamp radius
      if (oc > 0.0) oc *= covAt(q, aa + t * (0.05 + 0.3 * u_soft));
      occ = max(occ, oc);
      t = t * 1.75 + 0.1;
    }
    shadow = occ * shOp * (1.0 - 0.4 * u_soft);
  } else {
    // tape is glued down along its whole underside: lying flat it casts (almost) nothing; only a real gap or a lifted end does
    float hc = 0.012 + gapAll;
    float soft = hc * (0.25 + 0.6 * u_soft) + aa;
    vec2 ps = p + ldir * hc / max(tanE, 0.2);
    float sc = covAt(ps, soft);
    shadow = sc * shOp * (1.0 - 0.4 * u_soft) * ss(0.0, 0.12, hc);
  }
  shadow *= keyLeft;                                     // where a piece already blocks the lamp the strip takes nothing more
#if TAPE_DEBUG == 5
  shadow = 0.0;
#endif
  // ---- edge shadow of the strip on what it lies on (docs/EDGE_FIBRES.md section 9, owner request U069): the piece ring's laws
  // (render/edgeOcclusion.ts) with the strip's thickness as the step (+ the gap the tent bridges and a lifted end), one disc
  // coverage whose centre leans toward the key, only on the ambient share, only outside the strip (the strip's own colour wins)
  // and not past the card edge when the table shows
  float ringAo = 0.0;
  if (u_eoK > 0.0 && cov < 0.999) {
    float eoH = EO_TAPE_H + gapAll;
    vec2 eoTau = Lt.xy / max(Lt.z, 0.12);                  // the key's horizontal reach per mm of height (0 overhead)
    float eoSh = eoShiftMm(eoH, u_eoSoft, length(eoTau));
    float eoC = tapeDiscCov(p + eoDir(eoTau) * eoSh, eoR(eoH), hw, e0, e1);
    ringAo = eoAo(eoC, eoH, u_eoK) * (1.0 - cov);
    // (branch-free: a nested if here costs +75 ms of compile per variant on ANGLE/D3D11)
    vec2 bd = abs(v_canvas - u_eoClip.xy * 0.5) - u_eoClip.xy * 0.5;
    ringAo *= 1.0 - u_eoClip.z * step(0.0, max(bd.x, bd.y));
  }
  ringAo *= (1.0 - foldCut(p, aa)) * pk;
  // the pinch's ridge stands up over the first part of the strip and shades it on the side away from the light
  if (u_part.y > 0.5) shadow = max(shadow, 0.4 * (0.5 + clamp(Lt.x, 0.0, 0.5)) * exp(-pow((u_part.x - p.x) / 0.7, 2.0)) * step(p.x, u_part.x) * ss(hw + aa, hw - aa, abs(p.y)));
  float tot = clamp(max(cov + fib + hA, flap), 0.0, 1.0);
  if (tot < 0.002 && shadow < 0.002 && ringAo < 0.002) discard;

  // beside a card that pieces stick out of there is nothing under the strip (the picture's alpha says so, and u_bare.a that
  // such a card is drawn): the film is worked out as over the card's own paper and laid there as a layer of its own, or its thin
  // fibres would be mixed with black
  vec4 B = texture(u_backdrop, uvT);
  float bare = u_bare.a * clamp(1.0 - B.a, 0.0, 1.0), through = 0.0;    // through: how much of what is behind shows
  vec3 C = toLin(bare > 0.0 ? B.rgb + bare * u_bare.rgb : B.rgb);
  vec3 Cs = C * (1.0 - shadow);
  // the receiver (the backdrop) tints the ring a little: eoTint is exactly 1 on neutral paper
  if (ringAo > 0.0) Cs = C * clamp(vec3(1.0 - shadow) - u_eoAmb * ringAo * eoTint(bare > 0.0 ? toSrgb(C) : B.rgb), 0.0, 1.0);

  // ---- tape surface normal (tape frame)
  vec3 n = vec3(-grad * 0.85, 1.0);
  float dl = (liftAt(p.x + 0.15) - liftAt(p.x - 0.15)) / 0.3;
  n.x -= dl;
  float mv = ss(3.0, 9.0, u_tpmm);
  // a few irregular wrinkles where the tape tents over a step
  // (a long ramp over a big step is pulled taut: wrinkles only near the contact lines)
  float wr = ss(0.03, 0.3, gap) * ss(3.0, 0.9, gap);
  if (wr > 0.0 && dot(grad, grad) > 1e-6) {
    vec2 gd = normalize(grad);
    vec2 tg = vec2(-gd.y, gd.x);
    float along = dot(p, tg);
    float present = ss(0.5, 0.8, vn(vec2(along * 0.45, u_seed * 3.0)));
    float ph = along * 6.2831 / 1.4 + 3.0 * vn(p * 0.5 + u_seed);
#if TK == 3
    float wamp = 0.12;
#elif TK == 4
    // stretchy vinyl conforms over a step instead of wrinkling (and its gloss turned wrinkles into
    // a dotted highlight)
    float wamp = 0.04;
#else
    float wamp = 0.22;
#endif
    n.xy += tg * sin(ph) * wamp * (u_real > 0.5 ? 0.35 : 1.0) * wr * present;
  }
  float creaseLine = 0.0;
  float crHi = 0.0, crSh = 0.0;                          // since version 4: the two sides of a thin crease
  for (int k = 0; k < 8; k++) {
    vec4 c = u_crease[k];
    if (c.w <= 0.0) continue;
    vec2 cd = vec2(cos(c.z), sin(c.z));
    vec2 nd = vec2(-cd.y, cd.x);
    float along = dot(p - c.xy, cd);
    // a wrinkle is not a ruled line: it bows, wanders, has its own length and dies out in the sheet
    float ch = fract(c.x * 7.31 + c.y * 3.17);
    float d = dot(p - c.xy, nd) + (ch - 0.5) * 0.16 * along * along / max(u_wid * 0.2, 1.0)
      + (vn(vec2(along * 0.32, c.x * 3.1)) - 0.5) * 1.5 + (vn(vec2(along * 1.4, c.y * 5.3 + 7.0)) - 0.5) * 0.3;
    float reach = u_wid * (0.2 + 0.45 * fract(ch * 5.7));
    float fade = ss(reach, reach * 0.15, abs(along + (fract(ch * 13.0) - 0.5) * u_wid * 0.5)) * (0.3 + 0.7 * vn(vec2(along * 0.6, c.x)));
    float w = (0.16 + 0.12 * clamp(c.w, 0.0, 1.6)) * (0.6 + 0.8 * vn(vec2(along * 0.45, c.y + 3.0)));
#if TK == 4
    // soft vinyl dimples rather than creases (a sharp one drew a white scratch in its gloss)
    w *= 2.6;
    float ck = 0.2;
#elif TK == 3
    float ck = 0.6;
#else
    float ck = 0.75;
#endif
#if TK != 4
    if (u_real > 0.5) {
      // a crease in a film, not a rod: one thin line with a bright side and a dark side, gone to nothing at both ends
      float dr = dot(p - c.xy, nd) + (ch - 0.5) * 0.1 * along * along / max(u_wid * 0.2, 1.0)
        + (vn(vec2(along * 0.32, c.x * 3.1)) - 0.5) * 1.1 + (vn(vec2(along * 1.4, c.y * 5.3 + 7.0)) - 0.5) * 0.22;
      float tp = 1.0 - ss(0.2, 1.0, abs(along + (fract(ch * 13.0) - 0.5) * u_wid * 0.4) / (u_wid * (0.22 + 0.26 * fract(ch * 5.7))));
      float wc = max((0.08 + 0.07 * min(c.w, 1.6)) * (0.35 + 0.65 * tp) * (0.7 + 0.6 * vn(vec2(along * 0.7, c.y + 3.0))), aa * 0.8);
      float q = dot(nd, Lt.xy) >= -0.05 ? dr : -dr;      // > 0: the lamp's side
      float str = min(c.w, 1.4) * tp;
      crHi = max(crHi, str * exp(-pow((q - 0.8 * wc) / (0.8 * wc), 2.0)) * (0.3 + 0.7 * ss(0.25, 0.7, vn(vec2(along * 0.9, c.x + 11.0)))));
      crSh = max(crSh, str * exp(-pow((q + 0.9 * wc) / (0.95 * wc), 2.0)));
      n.xy += nd * clamp(dr / aa, -1.0, 1.0) * exp(-abs(dr) / (1.6 * wc)) * 0.09 * str * ck;
      continue;
    }
#endif
    n.xy += nd * (d / w) * exp(-(d / w) * (d / w)) * c.w * ck * fade;
#if TK != 4
    creaseLine = max(creaseLine, exp(-pow(d / max(0.05, aa), 2.0)) * c.w * fade * ss(0.3, 0.65, vn(vec2(along * 0.9, c.x + 11.0))));
#endif
  }
  // uneven pressure: the film is stretched and bunched in broad low patches (skill; none when pressed flat)
  if (u_press > 0.0) {
    // (ripples running across the pull, in places only: round soft noise here read as grey cloud blotches)
    float px = p.x + 0.35 * p.y + 1.2 * vn(p * 0.21 + u_seed);
    float where = ss(0.45, 0.75, vn(p * vec2(0.11, 0.17) + u_seed * 5.0));
    n.x += (vn(vec2(px * 0.8, p.y * 0.13 + u_seed * 2.3)) - 0.5) * 0.9 * u_press * where;
    n.y += (vn(vec2(p.x * 0.07 + u_seed, p.y * 0.45)) - 0.5) * 0.25 * u_press;
  }
  // bubbles (raised, air underneath)
  float bubble = 0.0, bubbleRim = 0.0, bubHi = 0.0, bubSh = 0.0;
  for (int k = 0; k < 3; k++) {
    vec4 b = u_bubble[k];
    if (b.z <= 0.0) continue;
    vec2 q = (p - b.xy) / b.zw;
    float r = length(q);
    if (r > 1.7) continue;
    if (u_real > 0.5) {
      // air under a film is a flat pale patch with a crooked outline where the film does not touch, not a dome
      float rr = r + (vn(p * 1.2 + u_seed * 3.0 + float(k) * 7.1) - 0.5) * 0.6 + (vn(p * 2.9 + u_seed) - 0.5) * 0.14;
      float soft = aa / min(b.z, b.w);
      bubble = max(bubble, ss(1.0 + soft, 1.0 - soft, rr));
      float edge = exp(-pow((rr - 1.0) * min(b.z, b.w) / max(0.09, aa), 2.0)) * ss(0.35, 0.7, vn(p * 2.3 + float(k) * 3.0 + u_seed));
      float toL = dot(q / max(r, 1e-3), Lt.xy);
      bubHi = max(bubHi, edge * ss(0.0, 0.5, toL));
      bubSh = max(bubSh, edge * ss(0.0, 0.5, -toL));
      continue;
    }
    if (r > 1.3) continue;
    float inside = ss(1.0, 0.8, r);
    bubble = max(bubble, inside);
    bubbleRim = max(bubbleRim, exp(-pow((r - 1.0) * b.w / max(0.06, aa), 2.0)));
    n.xy += q * inside * (TK == 4 ? 0.04 : 0.12);   // (glossy black vinyl mirrored the lamp in the bulge as a pale hole)
  }
  // ---- pleats: the strongest wrinkles of a clumsy hand are folds, the tape doubled over on itself in a narrow band
  float pleat = 0.0, pleatSh = 0.0, pleatHi = 0.0;
  int pleats = 0;                                      // (two at most: more read as a net)
  for (int k = 0; k < 8; k++) {
    vec4 c = u_crease[k];
    float ch = fract(c.x * 7.31 + c.y * 3.17);
    float pk = ss(0.85, 1.2, c.w) * step(fract(ch * 9.7), 0.45);
    if (pk <= 0.0 || pleats >= 2) continue;
    pleats++;
    vec2 cd = vec2(cos(c.z), sin(c.z));
    vec2 nd = vec2(-cd.y, cd.x);
    float along = dot(p - c.xy, cd);
    float d = dot(p - c.xy, nd) + (vn(vec2(along * 0.28, c.x * 3.1)) - 0.5) * 1.0 + (vn(vec2(along * 1.3, c.y)) - 0.5) * 0.2;
    // (a pleat opens towards one side of the tape: wider there, pinched to nothing at the other)
    float bw = max(0.0, 0.3 + 1.0 * fract(ch * 3.3) + (ch - 0.5) * 3.0 * along / u_wid);
    if (u_real > 0.5) bw *= 0.6;
    float inB = ss(-aa, aa, d) * ss(bw + aa, bw - aa, d) * step(0.05, bw);
    float side = dot(nd, Lt.xy);                       // > 0: the light comes from the +d side
    float spread = u_real > 0.5 ? 0.18 : 0.4;           // (since version 4: a narrow shade along one side)
    float e0d = exp(-pow(max(-d, 0.0) / spread, 2.0)) * step(d, 0.0), e1d = exp(-pow(max(d - bw, 0.0) / spread, 2.0)) * step(bw, d);
    float both = u_real > 0.5 ? 0.12 : 0.45;
    pleat = max(pleat, inB * pk);
    pleatSh = max(pleatSh, pk * (e0d * (both + (1.0 - both) * max(side, 0.0)) + e1d * (both + (1.0 - both) * max(-side, 0.0))) * step(0.05, bw));
    pleatHi = max(pleatHi, pk * inB * (exp(-pow(d / 0.3, 2.0)) * max(-side, 0.0) + exp(-pow((d - bw) / 0.3, 2.0)) * max(side, 0.0)));
  }
  n = normalize(n);
  vec3 N =normalize(vec3(u_rot * n.xy, n.z));
  vec3 P = vec3(v_canvas / u_pxPerMm, hU + gapAll + 0.05);
  vec3 V = normalize(u_cam - P);
  vec3 R = reflect(-V, N);
  vec3 col;
  float de = hw - abs(p.y);
  vec3 Ng = N; float gMuch = 0.0, gA = 0.3;   // for mirrorMap

#if TK == 0
  // ---------------- clear (cellophane) tape: nearly invisible where stuck; edges, sheen, air gaps
  vec3 under = Cs;
  through = 0.85;
  float stuck = 1.0 - ss(0.0, 0.08, gapAll);
  float wetK = 0.05 * u_porosity * stuck;
  under = satur(under, 1.0 + 0.6 * wetK) * (1.0 - wetK);
  under *= mix(vec3(1.0), vec3(0.985, 0.975, 0.92), 0.4 + 0.8 * u_aging);
  // unwetted adhesive over an air gap scatters: silvery-grey
  // (only a faint haze: a tape bridging a foam-pad step is still clear, it is not frosted)
  float gapF = max(ss(0.03, 0.5, gapAll) * (0.55 + 0.45 * vn(p * 0.6 + u_seed)), bubble * 0.6 * (1.0 - u_real));
  vec3 silver = toLin(vec3(0.84, 0.86, 0.88)) * diffuseL(vec3(0.0, 0.0, 1.0));
  under = mix(under, silver, 0.12 * gapF);
  under = mix(under, silver, 0.06 * bubble * u_real * (0.7 + 0.6 * vn(p * 0.9 + u_seed)));
  under = under * (1.0 - 0.09 * bubSh) + 0.08 * bubHi;
  under = mix(under, toLin(vec3(0.9)) * diffuseL(vec3(0.0, 0.0, 1.0)), 0.14 * u_matte);
  // a hand that did not rub it down: a faint silvery veil where the film never met the paper, drawn out along the strip
  // and soft edged. The ends, which a thumb always presses to stick the strip on, are clear of it.
  if (u_loose > 0.0) {
    float n = vn(vec2(p.x * 0.07 + u_seed * 3.7, p.y * 0.3 + u_seed)) + 0.2 * vn(vec2(p.x * 0.3, p.y * 0.9) + u_seed);
    float veil = ss(-0.14, 0.34, n - (0.95 - 0.27 * u_loose)) * ss(5.0, 18.0, min(abs(p.x - e0), abs(p.x - e1)));
    under = mix(under, silver, 0.1 * veil * (0.85 + 0.3 * vn(vec2(p.x * 0.35, p.y * 1.4))));
  }
  // cut edges of the film: thin line (refraction)
  float edgeLine = exp(-pow(de / max(0.04, aa * 1.1), 2.0));
  float endD = min(abs(p.x - e0), abs(p.x - e1));
  float endLine = exp(-pow(endD / max(0.04, aa * 1.1), 2.0)) * step(abs(p.y), hw);
  under *= 1.0 - 0.14 * max(edgeLine, endLine) - 0.22 * bubbleRim;
  // dust and lint trapped under the tape
  vec2 dc = floor(p / 1.1);
  vec4 dh = h42(dc + u_seed * 13.0);
  float dust = 0.0;
  if (dh.x < 0.05) {
    vec2 c = (dc + 0.15 + 0.7 * dh.yz) * 1.1;
    float r = 0.03 + 0.05 * dh.w;
    dust = clamp((r - length(p - c)) * u_tpmm + 0.5, 0.0, 1.0) * min(1.0, r * u_tpmm * 1.5);
  }
  // sometimes a hair / fibre
  vec4 fh = h42(vec2(u_seed * 7.0, 3.0));
  if (fh.x < 0.4) {
    vec2 a = vec2((fh.y - 0.5) * u_len * 0.7, (fh.z - 0.5) * u_wid * 0.6);
    vec2 dir = vec2(cos(fh.w * 6.28), sin(fh.w * 6.28));
    float L = 3.0 + 6.0 * fh.y;
    vec2 b = a + dir * L * 0.5 + vec2(-dir.y, dir.x) * (fh.z - 0.5) * 1.5;
    vec2 c2 = a + dir * L;
    float md = min(segDist(p, a, b), segDist(p, b, c2));
    float w = 0.018;
    dust = max(dust, clamp((w - md) * u_tpmm + 0.5, 0.0, 1.0) * min(1.0, w * u_tpmm * 2.5) * 0.7);
  }
  under = mix(under, toLin(fh.x < 0.2 ? vec3(0.2, 0.18, 0.16) : vec3(0.5, 0.48, 0.46)), dust * 0.8);
  // surface: smooth film with gentle waviness and stretch streaks along the length
  vec3 nw = n + vec3((vn(p * vec2(0.09, 0.55) + u_seed) - 0.5) * 0.06, (vn(p * vec2(0.09, 0.55) + u_seed + 5.0) - 0.5) * 0.1, 0.0);
  vec3 Nw = normalize(vec3(u_rot * nw.xy, nw.z));
  float streak = 0.82 + 0.36 * vn(vec2(p.y * 0.9, p.x * 0.05 + u_seed));
  float F = fres(dot(Nw, V), 0.04) * 0.75;
  vec3 refl = envL(reflect(-V, Nw), mix(0.04, 0.4, u_matte), 1.6) * streak;
  col = under * (1.0 - F) + F * refl;
  Ng = Nw; gMuch = 0.75 * streak; gA = 0.03 + 0.3 * u_matte;
  // edges catch the light a little
  col += u_Lcol * u_int * max(edgeLine, endLine) * 0.035;
  col += F * envL(R, 0.05, 3.0) * creaseLine * 0.8;
  col = col * (1.0 - 0.2 * crSh) + max(vec3(0.0), 1.0 - col) * 0.24 * crHi * diffuseL(vec3(0.0, 0.0, 1.0));
#elif TK == 1
  // ---------------- masking tape: cream crepe paper, matte, translucent
  // crepe (references 07 masking-tape__crepe-roll-texture): short, wavy, broken crinkles running
  // ACROSS the tape, 0.3-0.6 mm apart, not a regular corduroy. Ridges are indexed along the tape;
  // each ridge wanders in x, has its own spacing, and is present only in short runs across.
  float crepeVis = ss(1.5, 4.0, u_tpmm * 0.36);
  float xw = p.x + 0.22 * (vn(vec2(p.y * 1.7, p.x * 0.9) + u_seed) - 0.5) + 0.5 * (vn(vec2(p.y * 0.35, p.x * 0.2) + u_seed + 4.0) - 0.5);
  float ph = xw / 0.42;
  float ri = floor(ph);
  float fr = fract(ph) - 0.5;
  float run = ss(0.3, 0.62, vn(vec2(ri * 0.61 + u_seed, p.y * 0.85 + ri * 3.7)));
  float camp = run * (0.55 + 0.45 * h12(vec2(ri, u_seed)));
  // ridge profile: sharp crest, wider trough (crepe is pleated, not sinusoidal)
  float slope = fr * exp(-fr * fr * 18.0) * 6.0;
  vec3 nm = n;
  nm.x += slope * 0.32 * camp * crepeVis;
  nm.xy += (vec2(vn(p * 3.0 + 9.0), vn(p * 3.0 + 21.0)) - 0.5) * 0.12 * mv;
  vec3 Nm = normalize(vec3(u_rot * nm.xy, nm.z));
  float fibN = mix(0.5, fbm3(p * vec2(2.5, 5.0) + u_seed), mv);
  float blotch = vn(p * 0.35 + u_seed * 2.0);
  vec3 alb = toLin(u_col) * (0.95 + 0.1 * fibN) * (0.97 + 0.06 * blotch) * (1.0 - 0.05 * exp(-fr * fr * 30.0) * camp * crepeVis);
  col = alb * diffuseL(Nm);
  // translucent crepe: 15-30 % of what is below shows through, multiplicatively (newspaper text
  // stays readable through it); relative to white paper, so the colour picked is the colour on white
  vec3 Wp = vec3(0.86) * diffuseL(vec3(0.0, 0.0, 1.0));
  // (over an air gap the card below is further away and dimmer: a bit less of it reads through;
  // a tape tented several mm over a raised piece only passes a dim, very diffuse glow, so the
  // shadowed card under the tent must not print through as a sharp dark "window")
  float trans = (0.23 + 0.08 * (blotch - 0.5)) * (1.0 - 0.35 * ss(0.1, 1.0, gapAll)) * (1.0 - 0.6 * ss(0.8, 6.0, gapAll)) + 0.35 * fib * (1.0 - cov);
#if TAPE_DEBUG == 6
  trans = 0.0;
#endif
  trans *= 1.0 - 0.5 * bubble * u_real;
  through = clamp(trans, 0.0, 0.8);
  col *= mix(vec3(1.0), clamp(Cs / max(Wp, vec3(1e-3)), 0.0, 1.1), clamp(trans, 0.0, 0.8));
  col *= (1.0 + 0.035 * bubble * u_real) * (1.0 - 0.09 * crSh - 0.05 * bubSh);
  col += max(vec3(0.0), 1.0 - col) * (0.13 * crHi + 0.04 * bubHi) * diffuseL(vec3(0.0, 0.0, 1.0));
  col += fres(dot(Nm, V), 0.03) * envL(reflect(-V, Nm), 0.8, 0.4) * 0.3;
  Ng = Nm; gMuch = 0.25; gA = 0.4;
  col *= 1.0 - 0.06 * creaseLine;
#elif TK == 2
  // ---------------- washi: thin translucent printed paper
  // print: screen-printed on soft paper, so not vector-crisp: a slight wobble/misregistration,
  // softer ragged ink edges and uneven ink density
  vec2 mis = (vec2(vn(p * 0.31 + u_seed), vn(p * 0.31 + u_seed + 11.0)) - 0.5) * 0.14;
  float ink = washiInk(p + mis, aa + 0.06 * vn(p * 4.0 + u_seed)) * (0.8 + 0.2 * fbm3(p * 1.7 + u_seed));
  // kozo fibres: long, wavy, low contrast (not a crosshatch)
  float fibA = 0.0;
  if (mv > 0.0) {
    for (int k = 0; k < 3; k++) {
      float a = float(k) * 2.1 + u_seed;
      vec2 rp = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
      rp.y += 1.1 * vn(rp * 0.55 + float(k) * 5.0);
      fibA = max(fibA, ss(0.8, 0.94, vn(rp * vec2(0.5, 4.2) + float(k) * 7.0)) * vn(rp * 0.7 + float(k) * 3.0));
    }
    fibA *= mv;
  }
  vec3 alb = mix(toLin(u_col), toLin(u_col2), ink) * (1.0 + 0.035 * fibA) * (0.97 + 0.06 * fbm3(p * 0.6 + u_seed * 3.0));
  vec3 Nm = normalize(vec3(u_rot * (n.xy + (vec2(vn(p * 2.5), vn(p * 2.5 + 7.0)) - 0.5) * 0.08 * mv), n.z));
  vec3 lit = alb * diffuseL(Nm);
  // translucent: ~45-50 % of what is below reads through the plain paper, less through the ink
  // (references 07 washi-tape__translucent-teal-strip-overlap: wood grain shows through)
  vec3 Wp = vec3(0.86) * diffuseL(vec3(0.0, 0.0, 1.0));
  float trans = mix(0.47, 0.24, ink) * (1.0 - 0.3 * ss(0.1, 1.0, gapAll)) * (1.0 - 0.5 * ss(0.8, 6.0, gapAll)) * (1.0 - 0.07 * fibA) + 0.3 * fib * (1.0 - cov);
  trans *= 1.0 - 0.35 * bubble * u_real;
  through = clamp(trans, 0.0, 0.85);
  col = lit * mix(vec3(1.0), clamp(Cs / max(Wp, vec3(1e-3)), 0.0, 1.1), clamp(trans, 0.0, 0.85));
  col *= (1.0 + 0.025 * bubble * u_real) * (1.0 - 0.08 * crSh - 0.05 * bubSh);
  col += max(vec3(0.0), 1.0 - col) * (0.11 * crHi + 0.04 * bubHi) * diffuseL(vec3(0.0, 0.0, 1.0));
  col += fres(dot(Nm, V), 0.035) * envL(reflect(-V, Nm), 0.6, 0.5) * 0.4;
  Ng = Nm; gMuch = 0.35; gA = 0.3;
#elif TK == 3
  // ---------------- duct tape: glossy plastic over a woven scrim
  // The cloth scrim shows through the film (references/28-duct-tape-tears, photos of silver duct tape):
  // fine warp yarns run along the tape (pitch DUCT_PW across the width), seen as thin lines (the grooves
  // between neighbouring yarns, with a tiny lit and shaded wall each); the weft yarns cross them far apart
  // (pitch DUCT_PF along the tape) as thin raised dashes, present in short runs only. Both wander a little
  // and every yarn has its own brightness. Each direction fades to its mean once its pitch is under ~2 px
  // (no moire).
  float visW = ss(1.8, 4.5, DUCT_PW * u_tpmm);
  float visF = ss(1.8, 4.5, DUCT_PF * u_tpmm);
  vec2 q = p;
  q.y += (vn(vec2(p.x * 0.30, u_seed * 1.7)) - 0.5) * 0.10;
  q.x += (vn(vec2(p.y * 0.55, u_seed * 2.3 + 4.0)) - 0.5) * 0.50;
  float cw = q.y / DUCT_PW, cf = q.x / DUCT_PF;
  float kw = floor(cw + 0.5), kf = floor(cf + 0.5);
  float fyw = cw - kw, fxf = cf - kf;              // offset from the yarn centre, in pitches
  vec4 yh = h42(vec2(kw, u_seed));
  float uW = 0.5 - abs(fyw);                       // distance to the groove between yarns
  float gW = exp(-uW * uW / 0.0081);               // groove profile (0 on the yarn, 1 in the gap)
  float dgW = gW * 2.0 * uW * sign(fyw) / 0.0081;  // d gW / d fyw
  float run = ss(0.3, 0.6, h12(vec2(kf + 31.0, floor(cw / 2.0) + u_seed * 3.0)));  // a weft yarn shows in runs of 2 rows
  float colF = exp(-fxf * fxf / 0.0049) * run;     // thin raised weft dash
  vec2 scr = visW * vec2(0.0, 0.014 * dgW / DUCT_PW) + visF * vec2(0.012 * colF * 2.0 * fxf / (0.0049 * DUCT_PF), 0.0);
  vec3 nm = n;
  nm.xy += scr;
  // a few soft lengthwise undulations from unrolling
  float und = (vn(vec2(p.y * 0.35, p.x * 0.03 + u_seed)) - 0.5) * 0.12;
  nm.y += und;
  vec3 Nm = normalize(vec3(u_rot * nm.xy, nm.z));
  // the sheen follows the macro shape and a part of the yarn relief (all of it with the box lamp gave a
  // dotted moire on tents)
  vec3 Ns = normalize(vec3(u_rot * (n.xy + vec2(0.0, und) + 0.4 * scr), n.z));
  // yarn brightness (some are whiter) and the dim gaps (both keep the mean brightness)
  float lum = 1.0 + 0.05 * (yh.x - 0.5) * 2.0 * visW + 0.07 * visF * (colF - 0.07);
  float ao = 1.0 - 0.115 * visW * (0.5 + 1.0 * yh.z) * (gW - 0.16);
  vec3 alb = toLin(u_col) * lum * ao;
  float aniso = 0.9 + 0.2 * vn(vec2(p.y * 0.8, p.x * 0.05 + u_seed));
  col = alb * diffuseL(Nm) * 0.7;
  vec3 F0 = mix(vec3(0.05), alb, 0.45);
  vec3 Fv = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(Ns, V), 0.0, 1.0), 5.0);
  vec3 Rs = reflect(-V, Ns);
  col += Fv * (specL(Rs, 0.34, 1.3) + roomL(Rs)) * aniso;
  // the scrim threads at a torn end are greyish cotton (some whiter than others)
  float cotN = 0.8 + 0.25 * vn(vec2(p.y * 17.0, u_seed + 31.0)) + 0.15 * vn(vec2(p.y * 5.0, u_seed + 7.0));
  vec3 cot = toLin(vec3(0.68, 0.68, 0.66)) * cotN * diffuseL(vec3(0.0, 0.0, 1.0));
  col = mix(col, cot, fib * (1.0 - cov));
  col *= 1.0 - 0.12 * creaseLine;
  col += 0.25 * envL(R, 0.1, 2.0) * creaseLine * Fv;
  col *= (1.0 + 0.04 * bubble * u_real) * (1.0 - 0.14 * crSh - 0.07 * bubSh);
  col += (0.1 * crHi + 0.05 * bubHi) * Fv * diffuseL(vec3(0.0, 0.0, 1.0));
  Ng = Ns; gMuch = 1.25 * cov; gA = 0.24;
#elif TK == 5
  // ---------------- glitter tape: thin paper with very fine flakes glued all over it (TAP-004)
  vec3 nm = n;
  vec3 Vt = vec3(transpose(u_rot) * V.xy, V.z);
  vec3 H = normalize(Lt + Vt);
  vec3 dye = toLin(u_col);
  // (four looks within the dot: flakes finer than a dot are averaged, not picked one by one, so nothing flickers as the view changes)
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 off = vec2(float(i & 1), float(i >> 1)) * 0.5 - 0.25;
    sum += gtFlake(p + off / u_tpmm, nm, H, dye);
  }
  col = sum * 0.25;
  col *= (1.0 - 0.1 * crSh - 0.06 * bubSh) * (1.0 - 0.05 * creaseLine);
  col += max(vec3(0.0), 1.0 - col) * 0.07 * crHi * diffuseL(vec3(0.0, 0.0, 1.0));
  Ng = normalize(vec3(u_rot * nm.xy, nm.z)); gMuch = 0.6; gA = 0.25;
#else
  // ---------------- electrical tape: glossy vinyl
  vec3 nm = n + vec3(0.0, (vn(vec2(p.y * 1.5, p.x * 0.05 + u_seed)) - 0.5) * 0.06, 0.0);
  // the slit edges are slightly rounded: they catch the light
  nm.y += sign(p.y) * ss(0.25, 0.0, de) * 0.6;
  vec3 Nm = normalize(vec3(u_rot * nm.xy, nm.z));
  vec3 alb = toLin(u_col);
  col = alb * diffuseL(Nm);
  float F = fres(dot(Nm, V), 0.05);
  col = col * (1.0 - F) + F * envL(reflect(-V, Nm), 0.08, 2.5);
  Ng = Nm; gMuch = 1.25; gA = 0.05;
#endif
  // the doubled band: less shows through, a touch darker, a step with its shadow and lit edge
  if (pleat + pleatSh > 0.0) {
#if TK == 0
    col = mix(col, toLin(vec3(0.82, 0.83, 0.82)) * diffuseL(vec3(0.0, 0.0, 1.0)), 0.08 * pleat);
#else
    col = mix(col, toLin(u_col) * diffuseL(n), (TK == 2 ? 0.25 : TK == 4 ? 0.0 : 0.45) * pleat);
#endif
    col *= (1.0 - 0.07 * pleat) * (1.0 - 0.28 * pleatSh);
    col += vec3(TK == 0 ? 0.04 : 0.09) * pleatHi * diffuseL(vec3(0.0, 0.0, 1.0));
  }
  // ---- the pinch: a small pleat across the strip, standing up where the tape stuck to itself (the far piece draws it)
  if (u_part.y > 0.5) {
    float t = clamp((p.y * u_part.z + u_wid * 0.5) / u_wid, 0.0, 1.0);   // 0 at the narrow end of the pleat, 1 at the wide end
    float rw = mix(0.8, 2.0, t);
    float s = (p.x - u_part.x + (vn(vec2(p.y * 0.6, u_seed)) - 0.5) * 0.35) / rw;
    if (s < 1.6) {
      float band = ss(1.05, 0.85, s);
      float amb = diffuseL(vec3(0.0, 0.0, 1.0)).g;
#if TK != 0 && TK != 4
      col = mix(col, toLin(u_col) * diffuseL(n), 0.35 * band);             // two layers: less shows through
#endif
      col *= 1.0 - 0.55 * cos(3.14159 * clamp(s, 0.0, 1.0)) * Lt.x * band;  // the two slopes of the ridge
      col += (TK == 4 ? 0.035 : 0.11) * amb * exp(-pow((s - 0.45) / 0.17, 2.0));   // crest
      col *= 1.0 - 0.22 * exp(-pow((s - 1.12) / 0.22, 2.0));                // the groove behind it
    }
  }
  // ---- the folded end, sticky side against sticky side: a doubled band of the tape's own back, edges not quite lined up
  if (u_fold.w > 0.5) {
    float lit = diffuseL(vec3(0.0, 0.0, 1.0)).g;
    vec2 ps = p - 2.0 * min(fd, 0.0) * u_fold.xy;
    vec4 prF = prof(ps.y);
    float edgeD = u_fold.x > 0.0 ? u_len * 0.5 - prF.g - ps.x : ps.x + u_len * 0.5 - prF.r;  // from the under layer's end edge
#if TK == 0
    col = mix(col, toLin(vec3(0.8, 0.81, 0.8)) * lit, 0.12 * flapD);
#elif TK != 4
    col = mix(col, toLin(u_col) * diffuseL(n), (TK == 2 ? 0.4 : 0.6) * flapD);
#endif
    col *= 1.0 - flapD * (0.05 + 0.2 * exp(-pow(edgeD / 0.28, 2.0)) + 0.1 * exp(-pow((abs(ps.y) - halfW(ps.x)) / 0.22, 2.0)));
    col += flapD * (TK == 4 ? 0.02 : 0.06) * lit * exp(-pow((edgeD - 0.5) / 0.25, 2.0));
    // the fold itself is round: it catches the light on one side of the line
    float ridge = exp(-pow((fd + 0.35) / 0.35, 2.0)) * (1.0 - step(0.0, fd));
    col *= 1.0 + 0.3 * ridge * dot(u_fold.xy, Lt.xy) - 0.04 * ridge;
    col += (TK == 4 ? 0.02 : 0.05) * lit * ridge;
    // the sliver of sticky side where the fold is skewed: a little darker and shinier than the face, a fibre or two
    vec3 gloss = envL(reflect(-V, N), 0.2, 1.3);
#if TK == 0
    vec3 back = mix(col, toLin(vec3(0.74, 0.75, 0.73)) * lit, 0.3) + 0.1 * gloss;
#elif TK == 1
    vec3 back = toLin(u_col * vec3(0.9, 0.85, 0.71)) * lit + 0.08 * gloss;
#elif TK == 2
    vec3 back = mix(toLin(mix(u_col, vec3(0.84, 0.82, 0.74), 0.45)) * lit, Cs, 0.2) + 0.07 * gloss;
#elif TK == 3
    vec3 back = toLin(vec3(0.63, 0.61, 0.55)) * lit + 0.1 * gloss;
#elif TK == 5
    vec3 back = toLin(vec3(0.82, 0.8, 0.73)) * lit + 0.05 * gloss;
#else
    vec3 back = toLin(vec3(0.11, 0.105, 0.1)) * lit + 0.12 * gloss;
#endif
    float lint = ss(0.90, 0.97, vn(p * vec2(3.7, 3.1) + u_seed * 7.0)) * 0.35 * exp(-max(edgeD, 0.0) / 1.5);
    back = mix(back, toLin(vec3(0.34, 0.31, 0.27)) * lit, lint * mv);
    col = mix(col, back, flap);
  }
#if TEF_ON
  {
    // the hair colour: the tape's own paper (masking, washi), or WHITE (duct scrim yarn, a faint glint on clear film), lit like the surface
#if TEF_WHITE
    vec3 hcol = vec3(0.92) * diffuseL(vec3(0.0, 0.0, 1.0));
#else
    vec3 hcol = toLin(u_col) * diffuseL(vec3(0.0, 0.0, 1.0));
#endif
    col = mix(col, hcol, hA / max(cov + fib + hA, 1e-3));
  }
#endif
#if TK != 0
  // lifted, unstuck parts are a touch lighter (no contact shadowing)
  col = mix(col, col * 1.04 + 0.01, ss(0.05, 0.4, lift));
#endif${fire ? TAPE_FIRE : ''}
  vec3 outc = mix(Cs, col, tot);
  outc = mix(C, outc, clamp(u_opacity, 0.0, 1.0));
  o = vec4(toSrgb(outc), 1.0);
  if (bare > 0.0) {
    float a = tot * clamp(u_opacity, 0.0, 1.0) * (1.0 - through);
    o = mix(o, vec4(toSrgb(col) * a, a), bare);
  }
  if (u_mirror > 1.5) o = mirrorMap(texture(u_backdrop, gl_FragCoord.xy / u_targetSize), Ng, gMuch, gA, tot * u_opacity);
#if TAPE_DEBUG == 1
  o = vec4(gap / 3.0, fract(hU), shadow, 1.0);
#elif TAPE_DEBUG == 2
  o = vec4(0.5 + grad * 0.5, tot, 1.0);
#elif TAPE_DEBUG == 3
  o = vec4(fract(tentAt(p).y * 2.0), fract(hU * 2.0), tentAt(p).x / 10.0, 1.0);
#elif TAPE_DEBUG == 4
  o = vec4(tentAt(p).y / 10.0, hU / 10.0, texture(u_tent, clamp((p - u_tentGrid.xy) / u_tentGrid.z, vec2(0.5), u_tentN - 0.5) / u_tentTex).g / 10.0, 1.0);
#elif TAPE_DEBUG == 10
  // grey views (the style's output grade shifts saturated debug colours; read these as numbers):
  // 10 gap / 4 mm, 11 shadow, 12 (tent - surface) / 4 mm. 5: normal look without the tape's own
  // shadow, 6 (masking): without the card showing through
  o = vec4(vec3(clamp(gapAll / 4.0, 0.0, 1.0)), 1.0);
#elif TAPE_DEBUG == 11
  o = vec4(vec3(shadow), 1.0);
#elif TAPE_DEBUG == 12
  o = vec4(vec3(clamp((tentAt(p).y - hU) / 4.0, 0.0, 1.0)), 1.0);
#endif
}`;
}

/** The soft rise of paper over the glue under it, as a lighting factor around 0.5 (blended 2 * source * destination). */
const DOME_FS = `#version 300 es
precision highp float;
in vec2 v_tex;
uniform sampler2D u_map;
uniform vec2 u_size;
uniform float u_mmPerTexel, u_opacity;
uniform mat2 u_rot;
uniform vec3 u_L;
out vec4 o;
void main() {
  vec2 t = 2.0 / u_size;
  float gx = texture(u_map, v_tex / u_size + vec2(t.x, 0.0)).r - texture(u_map, v_tex / u_size - vec2(t.x, 0.0)).r;
  float gy = texture(u_map, v_tex / u_size + vec2(0.0, t.y)).r - texture(u_map, v_tex / u_size - vec2(0.0, t.y)).r;
  vec2 g = u_rot * (vec2(gx, gy) * 2.4 / (4.0 * u_mmPerTexel));
  float k = clamp(-dot(g, u_L.xy) / max(u_L.z, 0.35) * 0.32, -0.12, 0.11) * u_opacity;
  o = vec4(vec3(0.5 * (1.0 + k)), 0.5);
}`;
/** Only some cards need them: render/rarePrograms.ts. */
export const TAPE_OFF = ['glue-tape-off', TAPE_VS, TAPE_OFF_FS] as const, GLUE_DOME = ['glue-dome', GLUE_VS, DOME_FS] as const;

/** The texts as they were put together once: each draw asks for its own, and comparing two strings that are one costs nothing. */
const texts = new Map<string, string>();
function once(key: string, make: () => string): string {
  let t = texts.get(key);
  if (t === undefined) texts.set(key, (t = make()));
  return t;
}
export const glueFS = (type: number): string => once(`glue ${type | 0}`, () => glueText(type));
export const tapeFS = (kind: number, debug = 0, fire = false): string => once(`tape ${kind | 0} ${debug | 0} ${fire}`, () => tapeText(kind, debug, fire));
