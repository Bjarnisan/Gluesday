/**
 * noiseH: the infinite-zoom core library (design docs/ZOOM_TEXTURES.md 3.4, amendments Z3 and Z7).
 * OWNER: renderer agent. Used by render-desk, render-detail and the later zoom lanes; NOT registered anywhere yet.
 *
 * GLSL chunks (strings) for programs that must look right at every zoom. Rules of every function in here:
 *   1. A function of ABSOLUTE mm and of the pixel size `pixMm` (mm per device pixel) only. A lattice is never divided
 *      by pixMm, so the pattern does not re-arrange when the zoom changes (the viewport equals the export).
 *   2. Integer hashes only (period 2^32); no float-sine hashes, no lattice texture (the 256-cell wrap repeats every
 *      256 cells: ~29 mm along a torn edge). The sampler uniform of common.ts is NOT used here.
 *   3. Octave k has an absolute wavelength lam0 * 2^-k and amplitude gain^k; it fades with vis() (wavelength between
 *      2 and 4 px) and a faded octave returns its MEAN (value noise is centred: value - 0.5, so the mean is 0).
 *   4. Thin features keep their area: effective width max(W, 0.8 pixMm), coverage x W / wE.
 *   5. Periodic features fade to their mean when the period is under about 3 px.
 *   6. Gradients are analytic (no finite-difference taps).
 *   7. Constant-bound loops only; every heavy helper is meant to have ONE call site per program (compile cost: FXC
 *      inlines every call site and unrolls the loops). The heavy helpers are bandFbm4, bandFbm8, bandFbmL, fibres,
 *      fibres2, specks, edgeFibres, sdDigit, vnH4 (see HEAVY_NOISE_H_HELPERS). Pack instead of repeating:
 *        - bandFbm4 evaluates four octaves at once in vec4 lanes (loop-free, one hash/interpolation body for four
 *          octaves); bandFbm8 is two such packs behind ONE call (8 octaves, the second pack is skipped when faded);
 *        - bandFbmL is the same 8 octaves as one constant-bound loop of the scalar vnH: cheaper to compile than
 *          bandFbm8 (about 55 %), equal result, equal draw cost. Use ONE of bandFbm8 / bandFbmL per program;
 *        - fibres2 runs two fibre layers through ONE 3x3 loop.
 *
 * HASH NAMES. The hash chunk (`NH_HASH`: uhash2, cellU, hash12, hash22, hash42) is a verbatim copy of the integer hash
 * in common.ts NOISE, without its sampler uniform; the unit test proves the text and the values equal. A program that
 * ALSO includes common.ts NOISE (the card variant of render-detail needs its card SDF and displacement) must omit the
 * duplicate: `noiseH(names, { hash: false })`, otherwise GLSL reports a redefinition.
 *
 * Precision: lattice coordinates are `p / lam` with p in mm local to the piece or mat (small numbers), seeds added to
 * the lattice coordinate stay below about 130, so the phase error at zoom 32 is well under 0.1 px (gate G17, see
 * noiseHRef.ts latticeCoord32 / phaseErrorPx for the double-precision reference).
 */

/** Cell hash and the four hash flavours; identical text to the hash part of common.ts NOISE. */
export const NH_HASH = /* glsl */ `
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
`;

/** vis(lam, pix): 1 when the wavelength is over 4 px, 0 when it is under 2 px. */
export const NH_VIS = /* glsl */ `
float vis(float lam, float pix) { return 1.0 - smoothstep(0.25, 0.5, pix / lam); }
`;

/** Quintic value noise with analytic gradient: x = value 0..1 (mean 0.5), yz = d/dp. Needs NH_HASH. */
export const NH_VNH = /* glsl */ `
vec3 vnH(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0), du = 30.0*f*f*(f*(f-2.0)+1.0);
  float a = hash12(i), b = hash12(i+vec2(1,0)), c = hash12(i+vec2(0,1)), d = hash12(i+vec2(1,1));
  float k1 = b-a, k2 = c-a, k4 = a-b-c+d;
  return vec3(a + k1*u.x + k2*u.y + k4*u.x*u.y, du * (vec2(k1,k2) + k4*u.yx));
}
`;

/**
 * Four vnH at once (lane k at (px[k], py[k])): the values, and the gradients in dx / dy. Bit-compatible with vnH per
 * lane (same hash, same cell, same quintic). Self-contained: carries its own packed hash.
 */
export const NH_VNH4 = /* glsl */ `
uvec4 uhash2x4(uvec4 x, uvec4 y) {
  uvec4 h = x * 0x8da6b343u ^ y * 0xd8163841u;
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return h;
}
vec4 vnH4(vec4 px, vec4 py, out vec4 dx, out vec4 dy) {
  vec4 fx = floor(px), fy = floor(py);
  vec4 x = px - fx, y = py - fy;
  vec4 ux = x*x*x*(x*(x*6.0-15.0)+10.0), uy = y*y*y*(y*(y*6.0-15.0)+10.0);
  vec4 dux = 30.0*x*x*(x*(x-2.0)+1.0), duy = 30.0*y*y*(y*(y-2.0)+1.0);
  uvec4 cx = uvec4(ivec4(fx) + ivec4(1048576)), cy = uvec4(ivec4(fy) + ivec4(1048576));
  vec4 a = vec4(uhash2x4(cx, cy)) * 2.3283064e-10;
  vec4 b = vec4(uhash2x4(cx + 1u, cy)) * 2.3283064e-10;
  vec4 c = vec4(uhash2x4(cx, cy + 1u)) * 2.3283064e-10;
  vec4 d = vec4(uhash2x4(cx + 1u, cy + 1u)) * 2.3283064e-10;
  vec4 k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  dx = dux * (k1 + k4 * uy);
  dy = duy * (k2 + k4 * ux);
  return a + k1 * ux + k2 * uy + k4 * ux * uy;
}
`;

/** Decimal text of a float, never in exponent form (GLSL float literal). */
function nhNum(x: number): string {
  const t = x.toFixed(9).replace(/0+$/, '');
  return t.endsWith('.') ? `${t}0` : t;
}

/**
 * Cos and sin of octave k's rotation: R^k with R = mat2(0.8, 0.6, -0.6, 0.8), computed exactly in integers
 * ((4 + 3i)^k / 5^k), so the table is exact to the decimal (k <= 7 needs at most seven decimals).
 */
export function noiseHRot(k: number): [number, number] {
  let a = 1n;
  let b = 0n;
  for (let i = 0; i < k; i++) [a, b] = [4n * a - 3n * b, 3n * a + 4n * b];
  const d = 5 ** k;
  return [Number(a) / d, Number(b) / d];
}
const nhVec4 = (xs: number[]): string => `vec4(${xs.map(nhNum).join(', ')})`;
const ROT_C0 = nhVec4([0, 1, 2, 3].map((k) => noiseHRot(k)[0]));
const ROT_S0 = nhVec4([0, 1, 2, 3].map((k) => noiseHRot(k)[1]));
const ROT_C1 = nhVec4([4, 5, 6, 7].map((k) => noiseHRot(k)[0]));
const ROT_S1 = nhVec4([4, 5, 6, 7].map((k) => noiseHRot(k)[1]));
/** The per-octave seed offset k * 17.3 (as in the design core), for octaves 0-3 and 4-7. */
const SD0 = nhVec4([0, 1, 2, 3].map((k) => k * 17.3));
const SD1 = nhVec4([4, 5, 6, 7].map((k) => k * 17.3));

/** The per-octave rotation (cos, sin) and seed offset of octaves 0-3 (0) and 4-7 (1); shared by the packed and the loop band fbm. */
export const NH_BAND_CONST = /* glsl */ `
const vec4 NH_C0 = ${ROT_C0};
const vec4 NH_S0 = ${ROT_S0};
const vec4 NH_C1 = ${ROT_C1};
const vec4 NH_S1 = ${ROT_S1};
const vec4 NH_SD0 = ${SD0};
const vec4 NH_SD1 = ${SD1};
`;

/**
 * One pack of four octaves. lam / amp per lane, cs / sn the rotation of each octave, sd the seed offsets.
 * x = height (sum of weight * (noise - 0.5)), yz = gradient in mm/mm (rotated back to p space).
 */
export const NH_BAND_PACK = /* glsl */ `
vec3 nhPack(vec2 p, vec4 lam, vec4 amp, vec4 cs, vec4 sn, vec4 sd, float pixMm) {
  vec4 w = amp * (1.0 - smoothstep(0.25, 0.5, pixMm / lam));
  vec4 px = (cs * p.x - sn * p.y) / lam + sd;
  vec4 py = (sn * p.x + cs * p.y) / lam + sd;
  vec4 dx, dy;
  vec4 n = vnH4(px, py, dx, dy);
  vec4 gx = (cs * dx + sn * dy) / lam, gy = (cs * dy - sn * dx) / lam;
  return vec3(dot(w, n - 0.5), dot(w, gx), dot(w, gy));
}
`;

/**
 * 4 absolute octaves lam0 * 0.5^k, amplitude ratio gain (= 2^-Hurst, 0.64 for H = 0.65), loop-free, packed in vec4.
 * x = height, yz = gradient (mm/mm). Returns 0 when even lam0 is under 2 px (all octaves faded to their mean).
 */
export const NH_BAND_FBM4 = /* glsl */ `
vec3 bandFbm4(vec2 p, float lam0, float pixMm, float gain, float seed) {
  if (pixMm >= 0.5 * lam0) return vec3(0.0);
  vec4 lam = lam0 * vec4(1.0, 0.5, 0.25, 0.125);
  vec4 amp = vec4(1.0, gain, gain * gain, gain * gain * gain);
  return nhPack(p, lam, amp, NH_C0, NH_S0, seed + NH_SD0, pixMm);
}
`;

/** 8 absolute octaves (lam0 down to lam0 / 128) behind ONE call: two packs, the second one skipped when faded. */
export const NH_BAND_FBM8 = /* glsl */ `
vec3 bandFbm8(vec2 p, float lam0, float pixMm, float gain, float seed) {
  if (pixMm >= 0.5 * lam0) return vec3(0.0);
  vec4 lam = lam0 * vec4(1.0, 0.5, 0.25, 0.125);
  vec4 amp = vec4(1.0, gain, gain * gain, gain * gain * gain);
  vec3 s = nhPack(p, lam, amp, NH_C0, NH_S0, seed + NH_SD0, pixMm);
  if (pixMm < 0.03125 * lam0) s += nhPack(p, lam * 0.0625, amp * (amp.w * gain), NH_C1, NH_S1, seed + NH_SD1, pixMm);
  return s;
}
`;

/**
 * The same 8 octaves as bandFbm8 (same lattice, same rotation table, same weights) as a constant-bound loop of the
 * scalar vnH, octaves that are faded skipped. MEASURED (ANGLE / D3D11, cold, tests/zoom/compilebench.mjs): FXC keeps the
 * loop body once, so this compiles in about 55 % of the time of the packed bandFbm8 (43 vs 77 ms as a standalone
 * snippet, HLSL 8111 vs 8859 chars) and draws just as fast (0.295 vs 0.29 ms per 4 Mpx with every octave visible).
 * The result equals bandFbm8 to float rounding. Pick ONE of the two per program.
 */
export const NH_BAND_FBM_L = /* glsl */ `
vec3 bandFbmL(vec2 p, float lam0, float pixMm, float gain, float seed) {
  vec3 s = vec3(0.0);
  float amp = 1.0, lam = lam0;
  for (int k = 0; k < 8; k++) {
    float v = 1.0 - smoothstep(0.25, 0.5, pixMm / lam);
    if (v > 0.0) {
      int kk = k & 3;
      float cs = k < 4 ? NH_C0[kk] : NH_C1[kk], sn = k < 4 ? NH_S0[kk] : NH_S1[kk];
      vec3 n = vnH(vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) / lam + (seed + float(k) * 17.3));
      s += amp * v * vec3(n.x - 0.5, vec2(cs * n.y + sn * n.z, cs * n.z - sn * n.y) / lam);
    }
    lam *= 0.5;
    amp *= gain;
  }
  return s;
}
`;

/**
 * Capsule fibres, 3x3 cells, one slot per cell. q = grain space mm. C = cell (mm), Lm = median length, W = width,
 * sig = angle spread about the grain (triangular on [-2 sig, 2 sig] rad), seed = integer-valued seed.
 * x = coverage, yz = height gradient. The length is capped at 1.9 C so the 3x3 neighbourhood is exact.
 * Fade both to the layer mean when the cell C is under about 3 px, e.g. mix(vec3(mean, 0, 0), f, vis(C, pixMm)).
 * fibres2: two layers (A, B = vec4(C, Lm, W, sig)) through ONE loop and ONE call site.
 */
export const NH_FIBRES = /* glsl */ `
void nhCapsule(vec2 q, vec2 c, float C, float Lm, float wE, float amp, float sig, float seed, inout float cov, inout vec2 g) {
  vec4 h = hash42(c * 2.0 + vec2(0.0, seed)), h2 = hash42(c * 2.0 + vec2(0.5, seed + 31.0));
  float ang = (h.z + h2.x - 1.0) * 2.0 * sig;
  float len = min(Lm * exp(1.5 * (h2.y + h2.z + h.w - 1.5)), 1.9 * C);
  vec2 u = vec2(cos(ang), sin(ang)), n = vec2(-u.y, u.x), d = q - (c + h.xy) * C;
  float t = clamp(dot(d, u), -0.5 * len, 0.5 * len), tn = 2.0 * t / len;
  vec2 r = d - u * t - n * (h2.w - 0.5) * 0.2 * len * (1.0 - tn * tn);
  float dist = length(r), s = clamp((dist - 0.4 * wE) / (0.9 * wE), 0.0, 1.0);
  float endF = 1.0 - smoothstep(0.75, 1.0, abs(tn));
  cov = max(cov, (1.0 - s * s * (3.0 - 2.0 * s)) * amp * endF);
  g += -(6.0 * s * (1.0 - s) / (0.9 * wE)) * (r / max(dist, 1e-5)) * amp * endF;
}
vec3 fibres(vec2 q, float C, float Lm, float W, float sig, float pixMm, float seed) {
  vec2 cid = floor(q / C);
  float wE = max(W, 0.8 * pixMm), amp = W / wE;
  float cov = 0.0; vec2 g = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    nhCapsule(q, cid + vec2(float(i), float(j)), C, Lm, wE, amp, sig, seed, cov, g);
  }
  return vec3(cov, g);
}
void fibres2(vec2 q, vec4 A, vec4 B, vec2 seed, float pixMm, out vec3 fa, out vec3 fb) {
  vec2 cidA = floor(q / A.x), cidB = floor(q / B.x);
  float wA = max(A.z, 0.8 * pixMm), wB = max(B.z, 0.8 * pixMm);
  float aA = A.z / wA, aB = B.z / wB;
  float covA = 0.0, covB = 0.0; vec2 gA = vec2(0.0), gB = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    nhCapsule(q, cidA + o, A.x, A.y, wA, aA, A.w, seed.x, covA, gA);
    nhCapsule(q, cidB + o, B.x, B.y, wB, aB, B.w, seed.y, covB, gB);
  }
  fa = vec3(covA, gA);
  fb = vec3(covB, gB);
}
`;

/**
 * Specks (flecks, pinholes): at most one disc per cell of size C, existing with probability min(1, dens C^2)
 * (dens = specks per mm^2), radius rMm * (0.35 .. 1.0), centre kept inside its own cell. Coverage 0..1, area
 * preserving below a pixel, faded to the mean coverage (dens pi E[r^2]) when the cell is under about 3 px.
 */
export const NH_SPECKS = /* glsl */ `
float specks(vec2 q, float C, float dens, float rMm, float pixMm, float seed) {
  vec2 cid = floor(q / C);
  vec4 h = hash42(cid * 2.0 + vec2(0.0, seed + 63.0));
  float P = min(1.0, dens * C * C);
  float r = rMm * (0.35 + 0.65 * h.z);
  float m = min(rMm, 0.5 * C) / C;
  vec2 ctr = (cid + vec2(m) + (1.0 - 2.0 * m) * h.xy) * C;
  float rE = max(r, 0.8 * pixMm);
  float k = r / rE;
  float cov = step(h.w, P) * k * k * clamp((rE - length(q - ctr)) / pixMm + 0.5, 0.0, 1.0);
  float mean = P * 1.5419 * rMm * rMm / (C * C);
  return mix(mean, cov, vis(C, pixMm));
}
`;

/** Printed line of width w every `period` along x, box-filtered over one pixel; fades to the mean w / period. */
export const NH_LINE_COV = /* glsl */ `
float lineCov(float x, float period, float w, float pixMm) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period, we = max(w, pixMm);
  float cov = clamp((0.5 * we - d) / pixMm + 0.5, 0.0, 1.0) * (w / we);
  return mix(cov, w / period, smoothstep(0.2, 0.4, pixMm / period));
}
`;

/** Signed distance to a rounded box (half size hb, corner radius r), negative inside. */
export const NH_SD_RBOX = /* glsl */ `
float sdRBox(vec2 p, vec2 hb, float r) { vec2 q = abs(p) - hb + r; return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - r; }
`;

/**
 * Seven-segment digit 0..9: signed distance (mm, negative inside the strokes). p = mm from the digit centre (y up),
 * halfSize = half of the digit height (the width is half of the height), strokeW = stroke width. Coverage:
 * clamp(0.5 - d / pixMm, 0, 1). One call site, evaluate only inside the ruler strip and when the digit is over 3 px.
 */
export const NH_SD_DIGIT = /* glsl */ `
const int NH_SEG[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
float nhSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float sdDigit(vec2 p, int n, float halfSize, float strokeW) {
  int m = NH_SEG[clamp(n, 0, 9)];
  float hh = halfSize, hw = 0.5 * halfSize, d = 1e4;
  d = min(d, (m & 1) != 0 ? nhSeg(p, vec2(-hw, hh), vec2(hw, hh)) : 1e4);
  d = min(d, (m & 2) != 0 ? nhSeg(p, vec2(hw, 0.0), vec2(hw, hh)) : 1e4);
  d = min(d, (m & 4) != 0 ? nhSeg(p, vec2(hw, -hh), vec2(hw, 0.0)) : 1e4);
  d = min(d, (m & 8) != 0 ? nhSeg(p, vec2(-hw, -hh), vec2(hw, -hh)) : 1e4);
  d = min(d, (m & 16) != 0 ? nhSeg(p, vec2(-hw, -hh), vec2(-hw, 0.0)) : 1e4);
  d = min(d, (m & 32) != 0 ? nhSeg(p, vec2(-hw, 0.0), vec2(-hw, hh)) : 1e4);
  d = min(d, (m & 64) != 0 ? nhSeg(p, vec2(-hw, 0.0), vec2(hw, 0.0)) : 1e4);
  return d - 0.5 * strokeW;
}
`;

/**
 * Loose hairs along a cut edge. sd = (s, d): s = coordinate along the edge (mm, any origin), d = distance outside the
 * paper (mm, > 0 outside). C = cell along the edge, shed = probability of a hair per cell, Lmed = median length,
 * Lcap = length cap, W = width, maxAng = largest lean from the edge normal (rad). Returns the hair coverage 0..1
 * (a curved capsule rooted at the edge, tapering to its tip). The length is capped so the 3 cells exactly cover
 * the lateral reach. Fades to 0 when the cell is under about 3 px (sub-pixel hairs are the haze term).
 */
export const NH_EDGE_FIBRES = /* glsl */ `
float edgeFibres(vec2 sd, float C, float shed, float Lmed, float Lcap, float W, float maxAng, float pixMm, float seed) {
  float wE = max(W, 0.8 * pixMm);
  float cap = min(Lcap, 0.95 * C / (sin(maxAng) + 0.25));
  float i0 = floor(sd.x / C), cov = 0.0;
  for (int k = -1; k <= 1; k++) {
    float ci = i0 + float(k);
    vec4 h = hash42(vec2(ci, seed + 91.0)), h2 = hash42(vec2(ci, seed + 127.0));
    float a = (h.y * 2.0 - 1.0) * maxAng;
    float len = min(Lmed * exp(1.5 * (h2.x + h2.y + h2.z - 1.5)), cap);
    float lenE = max(len, wE), amp = (W / wE) * (len / lenE);
    vec2 u = vec2(sin(a), cos(a)), n = vec2(cos(a), -sin(a));
    vec2 rel = sd - vec2((ci + h.x) * C, 0.0);
    float t = clamp(dot(rel, u), 0.0, lenE), tn = t / lenE;
    vec2 r = rel - u * t - n * ((h2.w - 0.5) * 0.5 * lenE * tn * tn);
    float wT = wE * (1.0 - 0.5 * tn);
    float s = clamp((length(r) - 0.4 * wT) / (0.9 * wT), 0.0, 1.0);
    cov = max(cov, step(h.w, shed) * amp * (1.0 - s * s * (3.0 - 2.0 * s)) * (1.0 - smoothstep(0.7, 1.0, tn)));
  }
  return cov * vis(C, pixMm);
}
`;

export type NoiseHName =
  | 'hash' | 'vis' | 'vnH' | 'vnH4' | 'bandConst' | 'bandFbm4' | 'bandFbm8' | 'bandFbmL' | 'fibres' | 'specks' | 'lineCov' | 'sdRBox' | 'sdDigit' | 'edgeFibres';

/** Every chunk by name (fibres carries fibres2 too; bandFbm4 carries the shared pack, bandConst the rotation table). */
export const NOISE_H_CHUNKS: Readonly<Record<NoiseHName, string>> = {
  hash: NH_HASH,
  vis: NH_VIS,
  vnH: NH_VNH,
  vnH4: NH_VNH4,
  bandConst: NH_BAND_CONST,
  bandFbm4: NH_BAND_PACK + NH_BAND_FBM4,
  bandFbm8: NH_BAND_FBM8,
  bandFbmL: NH_BAND_FBM_L,
  fibres: NH_FIBRES,
  specks: NH_SPECKS,
  lineCov: NH_LINE_COV,
  sdRBox: NH_SD_RBOX,
  sdDigit: NH_SD_DIGIT,
  edgeFibres: NH_EDGE_FIBRES,
};

/** Chunks a chunk needs (direct). bandFbm8 needs the pack that comes with bandFbm4's chunk. */
export const NOISE_H_DEPS: Readonly<Record<NoiseHName, readonly NoiseHName[]>> = {
  hash: [],
  vis: [],
  vnH: ['hash'],
  vnH4: [],
  bandConst: [],
  bandFbm4: ['vnH4', 'bandConst'],
  bandFbm8: ['bandFbm4'],
  bandFbmL: ['vnH', 'bandConst'],
  fibres: ['hash'],
  specks: ['hash', 'vis'],
  lineCov: [],
  sdRBox: [],
  sdDigit: [],
  edgeFibres: ['hash', 'vis'],
};

/** Canonical order of the chunks in a composed source (dependencies first). */
export const NOISE_H_ORDER: readonly NoiseHName[] = ['hash', 'vis', 'vnH', 'vnH4', 'bandConst', 'bandFbm4', 'bandFbm8', 'bandFbmL', 'fibres', 'specks', 'lineCov', 'sdRBox', 'sdDigit', 'edgeFibres'];

/** The GLSL helpers whose call sites cost compile time: a program should call each at most once. */
export const HEAVY_NOISE_H_HELPERS: readonly string[] = ['bandFbm4', 'bandFbm8', 'bandFbmL', 'fibres', 'fibres2', 'specks', 'edgeFibres', 'sdDigit', 'vnH4'];

/**
 * The requested chunks and everything they need, dependencies first. `hash: false` leaves the hash chunk out (a program
 * that already has common.ts NOISE, whose hash text is identical).
 */
export function noiseH(names: readonly NoiseHName[], opts: { hash?: boolean } = {}): string {
  const want = new Set<NoiseHName>();
  const add = (n: NoiseHName): void => {
    if (want.has(n)) return;
    want.add(n);
    NOISE_H_DEPS[n].forEach(add);
  };
  names.forEach(add);
  if (opts.hash === false) want.delete('hash');
  return NOISE_H_ORDER.filter((n) => want.has(n)).map((n) => NOISE_H_CHUNKS[n]).join('');
}

/** Everything (own hash included): for programs without common.ts NOISE. */
export const NOISE_H: string = noiseH(NOISE_H_ORDER);
