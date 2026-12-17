/**
 * Shared GLSL chunks: header, colour, noise, voronoi. OWNER: renderer agent.
 * All shaders work in canvas px / mm (resolution independent) and fade sub-pixel detail.
 *
 * COMPILE COST (ANGLE -> D3D11/FXC): every function call is inlined and constant loops are unrolled,
 * and FXC's time grows much faster than linearly with the size of main(). Keep the number of call
 * sites of the heavier helpers (voronoiB, fbm*, vnoise4) low; share call sites between modes by
 * selecting parameters instead of calling twice; never use loops with a non-constant trip count
 * (FXC spends tens of seconds on those).
 */

/** Cells per tile of the baked crumple texture (shaders/finish.ts CRUMPLE_BAKE_FS, paper.ts crumple()). */
export const CRUMPLE_CELLS = 8;

export const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export const COLOR = /* glsl */ `
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 satur(vec3 c, float s) { float l = luma(c); return max(mix(vec3(l), c, s), vec3(0.0)); }
`;

/** Requires `uniform sampler2D u_noise;` (256x256 RGBA white noise). */
export const NOISE = /* glsl */ `
uniform sampler2D u_noise;
uint uhash2(uvec2 v) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
uvec2 cellU(vec2 p) { return uvec2(ivec2(floor(p)) + ivec2(1048576)); }
float hash12(vec2 p) { return float(uhash2(cellU(p))) * 2.3283064e-10; }
vec2 hash22(vec2 p) { uint h = uhash2(cellU(p)); return vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0); }
vec4 hash42(vec2 p) {
  uint h = uhash2(cellU(p));
  uint g = h * 0x9e3779b9u + 0x7f4a7c15u; g ^= g >> 15; g *= 0x2c1b3c6du; g ^= g >> 12; g *= 0x297a2d39u; g ^= g >> 15;
  return vec4(float(h & 0xffffu), float(h >> 16), float(g & 0xffffu), float(g >> 16)) * (1.0 / 65535.0);
}
/** Smooth value noise, 4 independent channels in [0,1] (exact 4-tap, no filtering precision issues). */
vec4 vnoise4(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec4 a = texelFetch(u_noise, i & 255, 0);
  vec4 b = texelFetch(u_noise, (i + ivec2(1, 0)) & 255, 0);
  vec4 c = texelFetch(u_noise, (i + ivec2(0, 1)) & 255, 0);
  vec4 d = texelFetch(u_noise, (i + ivec2(1, 1)) & 255, 0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float vnoise(vec2 p) { return vnoise4(p).r; }
/** Value noise with analytic derivatives: (v, dv/dx, dv/dy). */
vec3 vnoised(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = texelFetch(u_noise, i & 255, 0).g;
  float b = texelFetch(u_noise, (i + ivec2(1, 0)) & 255, 0).g;
  float c = texelFetch(u_noise, (i + ivec2(0, 1)) & 255, 0).g;
  float d = texelFetch(u_noise, (i + ivec2(1, 1)) & 255, 0).g;
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * (vec2(k1, k2) + k4 * u.yx));
}
const mat2 ROT_OCT = mat2(0.8, 0.6, -0.6, 0.8);
float fbm3(vec2 p) {
  float s = 0.5 * vnoise(p);
  p = ROT_OCT * p * 2.03 + vec2(13.7, 7.3);
  s += 0.25 * vnoise(p);
  p = ROT_OCT * p * 2.01 + vec2(3.1, 17.9);
  s += 0.125 * vnoise(p);
  return s / 0.875;
}
/** fbm whose octaves fade out when their wavelength gets below ~2 target px. pix = pixel size in p units. */
float fbmLod(vec2 p, float pix, int oct) {
  float s = 0.0, a = 0.5, n = 0.0, w = 1.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    float vis = 1.0 - smoothstep(0.25, 0.5, pix / w);
    s += a * mix(0.5, vnoise(p), vis);
    n += a;
    p = ROT_OCT * p * 2.02 + vec2(13.7, 7.3);
    a *= 0.5;
    w *= 0.5;
  }
  return s / n;
}
`;

/** Voronoi helpers (need NOISE). */
export const VORONOI = /* glsl */ `
/**
 * x in cell units. Single 3x3 pass tracking the two nearest sites. Returns (F1, distance to the
 * bisector with the second nearest site ~ distance to the nearest border, cell id hash, edge hash).
 * cellA = nearest cell, cellB = the neighbour across that border.
 */
vec4 voronoiB(vec2 x, out vec2 cellA, out vec2 cellB) {
  vec2 n = floor(x), f = fract(x);
  float d1 = 8.0, d2 = 8.0;
  vec2 r1 = vec2(0.0), r2 = vec2(1.0), g1 = vec2(0.0), g2 = vec2(1.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + hash22(n + g) * 0.85 + 0.075 - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; r2 = r1; g2 = g1; d1 = d; r1 = r; g1 = g; }
      else if (d < d2) { d2 = d; r2 = r; g2 = g; }
    }
  vec2 dd = r2 - r1;
  float ed = dot(0.5 * (r1 + r2), dd) / max(length(dd), 1e-5);
  cellA = n + g1;
  cellB = n + g2;
  return vec4(sqrt(d1), max(ed, 0.0), hash12(cellA + 0.5), hash12(cellA + cellB + 0.37));
}
`;
