/**
 * Shared GLSL chunks: header, colour, noise, voronoi. OWNER: renderer agent.
 * All shaders work in canvas px / mm (resolution independent) and fade sub-pixel detail.
 */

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
float fbm5(vec2 p) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); n += a; p = ROT_OCT * p * 2.02 + vec2(13.7, 7.3); a *= 0.5; }
  return s / n;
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
/** x in cell units. Returns (F1, distance to nearest border, cell id hash, neighbour-edge hash). Also outputs cell & neighbour ids. */
vec4 voronoiB(vec2 x, out vec2 cellA, out vec2 cellB) {
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g) * 0.85 + 0.075;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  float med = 8.0;
  vec2 nb = mg;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g) * 0.85 + 0.075;
      vec2 r = g + o - f;
      vec2 dd = r - mr;
      if (dot(dd, dd) > 1e-5) {
        float ed = dot(0.5 * (mr + r), normalize(dd));
        if (ed < med) { med = ed; nb = g; }
      }
    }
  cellA = n + mg;
  cellB = n + nb;
  return vec4(sqrt(md), med, hash12(cellA + 0.5), hash12(cellA + cellB + 0.37));
}
`;
