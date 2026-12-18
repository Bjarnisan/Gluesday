/**
 * Room environments ("skybox"): sampling chunks for the paper shaders, the procedural bake and its
 * pre-filter. OWNER: ENVIRONMENT. Data: render/environmentDefs.ts; bake / SH: render/environment.ts.
 *
 * The map is a 256^2 hemi-octahedral picture of the upper hemisphere (straight up at the texture
 * centre, the horizon on the border), 9 mips, each a Gaussian pre-blur of sigma 0.008 rad x 2^level.
 * Texels store sqrt(L / ENV_MAX) (RGBA16F, or RGBA8 when float targets are missing: one decode path).
 * Radiance is in "env units": lit white paper on the table = 1.
 */
import { HEADER } from './common';

/** Included at the top of the RIG chunk (PIECE_FS and TABLE_FS). Classic / 'plain': u_envOn = 0. */
export const ENV_UNIFORMS = /* glsl */ `
uniform sampler2D u_envTex;   // 256^2 hemi-octahedral upper hemisphere, 9 mips, stores sqrt(L/ENV_MAX); 1x1 dummy when off
uniform vec3 u_envFloor;      // radiance below the horizon, env units
uniform float u_envTap;       // 1: this draw samples u_envTex (gloss >= 0.3, metallic, sparkle)
uniform float u_envOn;        // 0 classic / 'plain', 1 baked room
uniform mat3 u_envM;          // env-unit radiance -> output (camera WB x exposure) = RigGpu.envM
uniform float u_shRefl;       // matte reflections: shIrr(R) * u_shRefl = room radiance around R (RigGpu.shRefl)
`;

export const ENV_SAMPLE = /* glsl */ `
const float ENV_MAX = 64.0;
const float ENV_S0 = 0.008;   // Gaussian sigma (rad) of mip 0; mip i = ENV_S0 * 2^i
vec2 envUV(vec3 d) {
  d.z = max(d.z, 0.0) + 1e-5;
  vec2 p = d.xy / (abs(d.x) + abs(d.y) + d.z);
  return vec2(p.x + p.y, p.x - p.y) * 0.5 + 0.5;
}
/** Radiance around R, Gaussian-blurred by sigma (rad). Env units: lit white paper = 1. */
vec3 envSample(vec3 R, float sigma) {
  float lod = clamp(log2(max(sigma, ENV_S0) / ENV_S0), 0.0, 8.0);
  vec3 e = textureLod(u_envTex, envUV(R), lod).rgb;
  e *= e * ENV_MAX;
  // below the horizon: the card / table (curls, flaps and steep facets get there)
  return mix(u_envFloor, e, smoothstep(-0.15, 0.02, R.z));
}
`;

/**
 * Procedural room bake (one fragment per texel of the hemi-oct map). Constant trip-count loops only
 * (8 shapes, 9 bulb cells, 4 lamps); integer pcg4d hash, so every GPU bakes the same map.
 * Everything in the WORLD frame (canvas axes: x right, y down, z up) except room(), which turns the
 * direction into the room frame by u_yaw (room shapes are yaw-rotated on the CPU).
 */
export const ENV_BAKE_FS = /* glsl */ `${HEADER}
out vec4 o;
#define MAX_EL 8
#define MAX_LAMP 4
// shape i = u_el[5i .. 5i+4], everything in WORLD frame (room shapes are yaw-rotated on the CPU):
//  e0 = (kind 1 rect / 2 disc / 3 band, centre dir c.xyz)
//  e1 = (t1.xyz = unit horizontal "right" of the shape plane [band: normal of its great circle], a)
//  RECT: a = tan half-width; e2 = (tan half-height, corner 0..1, bar width rad, 0);
//        e3 = (top rgb, pane columns); e4 = (bottom rgb, pane rows)
//  DISC: a = tan radius;     e2 = (aspect h/w, halo amount, tan halo radius, 0); e3 = (core rgb, 0)
//  BAND: a = half width rad; e2 = (halo amount, halo width rad, 0, 0);          e3 = (core rgb, 0)
uniform vec4 u_el[MAX_EL * 5];
uniform int u_nEl;
// fairy lights (one element): [0] = (c.xyz, enabled) [1] = (t1.xyz, tan cell)
// [2] = (tan half-width at the base, tan half-height, tree 0/1, tan bulb radius)
// [3] = (backing rgb, bulb luminance) [4] = (density 0..1, seed, branch glow, 0)
uniform vec4 u_dots[5];
uniform vec3 u_pal[6];                 // bulb colours (linear, unit luminance)
// rig lamps: [3i] = (dir.xyz, disc radius rad; 0 = linked, no disc) [3i+1] = (disc radiance rgb, glow k)
// [3i+2] = (glow rgb = walls lit around the lamp, 0)
uniform vec4 u_lamp[MAX_LAMP * 3];
uniform int u_nLamp;
uniform vec3 u_ceil, u_wallHi, u_wallLo;
uniform vec3 u_bounce;                 // (amount, horizontal unit dir of the bright side, room frame)
uniform float u_clutter, u_yaw, u_photo, u_res;
const float ENV_MAX = 64.0;

uvec4 pcg4(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
vec4 h4(vec2 p, float seed) {
  uvec4 v = uvec4(ivec4(ivec2(floor(p)), int(seed), 7) + ivec4(1048576));
  return vec4(pcg4(v) >> 8u) * (1.0 / 16777216.0);
}
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h4(i, 0.0).x, h4(i + vec2(1.0, 0.0), 0.0).x, f.x),
             mix(h4(i + vec2(0.0, 1.0), 0.0).x, h4(i + vec2(1.0), 0.0).x, f.x), f.y);
}
vec3 room(vec3 d) {                                     // d in the room frame
  float el = asin(clamp(d.z, 0.0, 1.0));
  vec3 c = mix(mix(u_wallLo, u_wallHi, smoothstep(0.0, 0.7, el)), u_ceil, smoothstep(0.6, 1.25, el));
  vec2 hv = d.xy / max(length(d.xy), 1e-4);
  c *= 1.0 + u_bounce.x * dot(hv, u_bounce.yz) * (1.0 - smoothstep(0.5, 1.3, el));
  // furniture / shelves / frames at low elevation (seamless in azimuth: noise on a circle)
  float n = vn(hv * (4.0 + el * 9.0)) * 0.65 + vn(hv * (13.0 + el * 30.0) + 7.0) * 0.35;
  return c * mix(1.0, 0.45 + 0.9 * n, u_clutter * (1.0 - smoothstep(0.15, 0.5, el)));
}
vec2 plane(vec3 d, vec3 c, vec3 t1, out float front) {   // gnomonic coordinates (right, up)
  front = dot(d, c);
  return vec2(dot(d, t1), dot(d, cross(c, t1))) / max(front, 1e-3);
}
vec3 shapes(vec3 d, float aa, vec3 base) {
  vec3 col = base;
  for (int i = 0; i < MAX_EL; i++) {
    if (i >= u_nEl) break;
    vec4 e0 = u_el[i * 5], e1 = u_el[i * 5 + 1], e2 = u_el[i * 5 + 2], e3 = u_el[i * 5 + 3], e4 = u_el[i * 5 + 4];
    if (e0.x > 2.5) {                                   // BAND: lamp tube along canvas x
      float dist = asin(min(abs(dot(d, e1.xyz)), 1.0));
      float cov = 1.0 - smoothstep(e1.w - aa, e1.w + aa, dist);
      col = mix(col + e3.rgb * e2.x * exp(-dist * dist / (e2.y * e2.y)), e3.rgb, cov);
      continue;
    }
    float front;
    vec2 q = plane(d, e0.yzw, e1.xyz, front);
    if (front < 0.05) continue;
    if (e0.x < 1.5) {                                   // RECT: window, softbox, fire opening
      vec2 hs = vec2(e1.w, e2.x);
      float rr = e2.y * min(hs.x, hs.y);
      vec2 b = abs(q) - hs + rr;
      float sd = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - rr;
      float cov = 1.0 - smoothstep(-aa, aa, sd);
      vec3 c = mix(e4.rgb, e3.rgb, clamp(q.y / (2.0 * hs.y) + 0.5, 0.0, 1.0));
      vec2 np = vec2(e3.a, e4.a);
      vec2 dd = abs(fract((q / (2.0 * hs) + 0.5) * np + 0.5) - 0.5) * 2.0 * hs / np;
      float bar = (1.0 - smoothstep(0.5 * e2.z - aa, 0.5 * e2.z + aa, min(dd.x, dd.y))) * step(1e-5, e2.z);
      col = mix(col, mix(c, base * 0.6, bar), cov);     // mullions/frame: lit wall colour
    } else {                                            // DISC: shade, bulb, flame, fire
      float sd = length(vec2(q.x, q.y / e2.x)) - e1.w;
      float cov = 1.0 - smoothstep(-aa, aa, sd);
      float hd = max(sd, 0.0) / e2.z;
      col = mix(col + e3.rgb * e2.y * exp(-hd * hd), e3.rgb, cov);
    }
  }
  return col;
}
vec3 fairy(vec3 d, float aa, vec3 col) {
  if (u_dots[0].w < 0.5) return col;
  float front;
  vec2 q = plane(d, u_dots[0].xyz, u_dots[1].xyz, front);
  if (front < 0.05) return col;
  vec4 g = u_dots[2], bk = u_dots[3], pr = u_dots[4];
  float cell = u_dots[1].w;
  float halfW = g.x * mix(1.0, 1.0 - clamp((q.y + g.y) / (2.0 * g.y), 0.0, 1.0), g.z);
  float inside = (1.0 - smoothstep(-aa, aa, abs(q.x) - halfW)) * (1.0 - smoothstep(-aa, aa, abs(q.y) - g.y));
  col = mix(col, bk.rgb, inside * g.z);                 // dark fir behind the bulbs (tree only)
  float sig = max(g.w, 0.8 * aa);
  float k = g.w * g.w / (2.0 * sig * sig);              // splat integral = L * pi r^2 (energy kept)
  vec2 gi = floor(q / cell);
  for (int j = 0; j < 9; j++) {
    vec2 id = gi + vec2(float(j % 3) - 1.0, float(j / 3) - 1.0);
    vec4 h = h4(id, pr.y);
    vec2 bp = (id + 0.15 + 0.7 * h.xy) * cell;
    float bw = g.x * mix(1.0, 1.0 - clamp((bp.y + g.y) / (2.0 * g.y), 0.0, 1.0), g.z);
    float on = step(h.z, pr.x) * step(abs(bp.x), bw) * step(abs(bp.y), g.y);
    vec3 pc = u_pal[int(h.w * 5.999)] * bk.a * (0.7 + 0.6 * fract(h.w * 13.7));
    vec2 dv = q - bp;
    float r2 = dot(dv, dv);
    col += on * pc * (k * exp(-0.5 * r2 / (sig * sig)) + pr.z * inside * exp(-r2 / (8.0 * cell * cell)));
  }
  return col;
}
float photographer(vec3 d) {
  // world frame: standing at the bottom edge of the card (+y, az -90); phone at the camera
  float m = 1.0 - smoothstep(0.06, 0.09, acos(clamp(d.z, -1.0, 1.0)));                       // phone
  m = max(m, (1.0 - smoothstep(0.07, 0.11, abs(d.x))) * smoothstep(-0.02, 0.03, d.y) * smoothstep(0.62, 0.72, d.z)); // arms
  m = max(m, 1.0 - smoothstep(0.15, 0.2, acos(clamp(dot(d, vec3(0.0, 0.616, 0.788)), -1.0, 1.0))));  // head, el 52
  float front;
  vec2 q = plane(d, vec3(0.0, 0.809, 0.588), vec3(1.0, 0.0, 0.0), front);                     // torso, el 36
  vec2 b = abs(q) - vec2(0.45, 0.17);
  return max(m, (1.0 - smoothstep(0.0, 0.05, length(max(b, 0.0)) + min(max(b.x, b.y), 0.0))) * step(0.05, front));
}
vec3 lamps(vec3 d, float aa, vec3 col) {
  for (int i = 0; i < MAX_LAMP; i++) {
    if (i >= u_nLamp) break;
    vec4 a = u_lamp[i * 3], b = u_lamp[i * 3 + 1], g = u_lamp[i * 3 + 2];
    float cs = dot(d, a.xyz);
    float cov = a.w > 0.0 ? 1.0 - smoothstep(a.w - aa, a.w + aa, acos(clamp(cs, -1.0, 1.0))) : 0.0;
    col = mix(col + g.rgb * exp(-(1.0 - cs) * b.w), b.rgb, cov);
  }
  return col;
}
void main() {
  vec2 s = gl_FragCoord.xy / u_res * 2.0 - 1.0;
  vec2 p = vec2(s.x + s.y, s.x - s.y) * 0.5;
  vec3 v = vec3(p, 1.0 - abs(p.x) - abs(p.y));
  float vl = length(v);
  vec3 d = v / vl;
  float aa = 0.75 * sqrt(2.0 / (u_res * u_res * vl * vl * vl));    // ~0.75 texel (rad)
  float cy = cos(u_yaw), sy = sin(u_yaw);
  vec3 dR = vec3(cy * d.x - sy * d.y, sy * d.x + cy * d.y, d.z);   // world -> room frame
  vec3 col = room(dR);
  col = shapes(d, aa, col);
  col = fairy(d, aa, col);
  col = mix(col, col * 0.2, photographer(d) * u_photo);
  col = lamps(d, aa, col);
  o = vec4(sqrt(clamp(col / ENV_MAX, 0.0, 1.0)), 1.0);
}`;

/**
 * Pre-filter: level i = level i-1 blurred by a Gaussian of sigma_extra = 0.866 * ENV_S0 * 2^i (rad),
 * 24 golden-angle taps on DECODED radiance (energy kept: small bulbs keep their power).
 * The source is the env texture with BASE_LEVEL = MAX_LEVEL = i-1 (no feedback loop).
 */
export const ENV_FILTER_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_src;      // the env texture with BASE_LEVEL = MAX_LEVEL = level - 1
uniform float u_res;          // destination level size
uniform float u_sigma;        // extra Gaussian sigma (rad) = 0.866 * ENV_S0 * 2^level
vec2 envUV(vec3 d) { d.z = max(d.z, 0.0) + 1e-5; vec2 p = d.xy / (abs(d.x) + abs(d.y) + d.z); return vec2(p.x + p.y, p.x - p.y) * 0.5 + 0.5; }
vec3 envDir(vec2 uv) { vec2 s = uv * 2.0 - 1.0; vec2 p = vec2(s.x + s.y, s.x - s.y) * 0.5; return normalize(vec3(p, 1.0 - abs(p.x) - abs(p.y))); }
void main() {
  vec3 c = envDir(gl_FragCoord.xy / u_res);
  vec3 t1 = normalize(cross(c, abs(c.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(c, t1);
  vec3 acc = vec3(0.0);
  float ws = 0.0;
  for (int k = 0; k < 24; k++) {                       // golden-angle disc, Gaussian weights
    float fk = float(k) + 0.5;
    float r = sqrt(fk / 24.0) * 2.5 * u_sigma;
    float a = fk * 2.39996323;
    vec3 d = normalize(c + (cos(a) * t1 + sin(a) * t2) * tan(min(r, 1.4)));
    float w = exp(-0.5 * r * r / (u_sigma * u_sigma));
    vec3 e = textureLod(u_src, envUV(d), 0.0).rgb;     // lod 0 = BASE_LEVEL
    acc += e * e * w;                                   // average radiance, not sqrt-encoded values
    ws += w;
  }
  o = vec4(sqrt(acc / ws), 1.0);                        // stays sqrt(L/ENV_MAX): ENV_MAX cancels
}`;
