/**
 * The capture stage's programs (CAPTURE design 2.1, contract PART 7). OWNER: render agent.
 *
 *   render-capture       the optical final pass: ONE fixed chain at output resolution; every heavy helper has ONE
 *                        call site behind a uniform strength guard [RV11] (uniform branches hold no implicit
 *                        derivatives: FXC keeps them as real branches, a zero-strength stage costs nothing).
 *   render-capture-util  u_op 0 'lin' (acc -> half-res LINEAR rgb + CoC px in a), 1 'down13', 2 'up9'.
 *
 * Rules [R7]: textureLod / texelFetch only, ONE fragment output, constant loop bounds, u_seed is a float.
 * Colour domains [RV12]: acc is sRGB-ENCODED (pure 2.2, shaders/common.ts COLOR) and decoded per tap; everything up
 * to the tone LUT is linear; the LUT outputs display LINEAR; ONE encode; post-tone noise in the encoded domain.
 * Coordinates: g = u_tileOrigin + gl_FragCoord.xy = frame px (y down from the frame's top row; tile-safe), the frame
 * is u_fullSize target px; c = aspect-correct centred position (long side -1..1), r = |c|.
 */
import { COLOR, HEADER } from './common';
import { LOG2_MAX, LOG2_MIN, LUT_SIZE } from '../capture/toneLut';
import { GRAIN_CELL, GRAIN_N } from '../capture/grain';
import { ATLAS_H, ATLAS_W, BASE_Y, CELL_PAD, CELL_W, GLYPH_H } from '../capture/glyphs';
import { MARKS_TEX_W } from '../capture/marks';
import { copyTonerFilter } from '../capture/plan';

const tonerFilter = (i: number): string => `vec3(${copyTonerFilter(i).map((v) => v.toFixed(6)).join(', ')})`;

/** Uniforms + CoC of a surface (shared by both programs: the util 'lin' pass stores the CoC the gather reads). */
const COC = /* glsl */ `
uniform vec2 u_tileOrigin;  // target px of this tile's origin in the frame
uniform vec2 u_fullSize;    // frame size, target px
uniform vec4 u_imgRect;     // [A5] the picture in frame px (x0, y0, x1, y1): the whole frame unless bordered (instant)
uniform vec4 u_coc;         // scanner k (mm blur per mm depth), scanner cap (mm), DOF radius px at full defocus, DOF ref mm
uniform vec4 u_coc2;        // focus height mm, highest surface mm, lens corner radius px, target px per mm
uniform float u_cocBase;    // [A7] blur radius px of every surface (photocopy generations; 0 otherwise)
/** Picture position of a target px: centred, aspect-correct (long side -1..1); xy = c, z = r. */
vec3 framePos(vec2 g) {
  vec2 sz = u_imgRect.zw - u_imgRect.xy;
  vec2 asp = sz / max(sz.x, sz.y);
  vec2 c = ((g - u_imgRect.xy) / sz * 2.0 - 1.0) * asp;
  return vec3(c, length(c));
}
/** Height (mm above the table) from acc attachment 1 (height premultiplied by coverage). */
float heightOf(vec4 hb) { return hb.r / max(hb.a, 1e-3); }
/** Blur radius (target px) of a surface at height h at frame radius r: scanner depth, camera DOF, lens corners. */
float cocAt(float h, float r) {
  float scan = min(u_coc.y, max(0.0, u_coc2.y - h - 0.25) * u_coc.x) * u_coc2.w;
  float dof = u_coc.z * min(1.0, abs(h - u_coc2.x) / u_coc.w);
  float corner = smoothstep(0.85, 1.5, r) * u_coc2.z;
  return sqrt(scan * scan + dof * dof + corner * corner + u_cocBase * u_cocBase);
}
`;

export const CAPTURE_UTIL_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform int u_op;            // 0 lin, 1 down13, 2 up9
uniform sampler2D u_src;     // op0: acc colour; op1: the finer level; op2: the coarser level
uniform sampler2D u_src2;    // op0: acc height; op2: this level's pyramid image
uniform vec2 u_srcSize;      // u_src size (texels)
uniform vec2 u_w;            // op2: weight of this level's image, weight of the coarser chain
uniform float u_linH;        // op0: 1 = alpha holds the height (mm, edge-aware smoothing) instead of the CoC
${COLOR}
${COC}
void main() {
  vec2 fc = gl_FragCoord.xy;
  if (u_op == 0) {
    // half resolution: the 2x2 acc block, decoded per tap (linear average), bright sources clamped [R2];
    // alpha = the block's mean CoC (target px), or its mean height (mm)
    ivec2 p = ivec2(fc) * 2;
    vec3 s = vec3(0.0);
    float coc = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 q = p + ivec2(i & 1, i >> 1);
      s += toLin(texelFetch(u_src, q, 0).rgb);
      float hq = heightOf(texelFetch(u_src2, q, 0));
      coc += u_linH > 0.5 ? hq : cocAt(hq, framePos(u_tileOrigin + vec2(q) + 0.5).z);
    }
    o = vec4(min(s * 0.25, vec3(16.0)), coc * 0.25);
  } else if (u_op == 1) {
    // 13-tap downsample (no Karis weighting, no threshold [R14]); output texel centre = source texel corner
    vec2 t = 1.0 / u_srcSize;
    vec2 uv = fc * 2.0 * t;
    vec4 a = textureLod(u_src, uv + t * vec2(-2.0, -2.0), 0.0);
    vec4 b = textureLod(u_src, uv + t * vec2(0.0, -2.0), 0.0);
    vec4 c = textureLod(u_src, uv + t * vec2(2.0, -2.0), 0.0);
    vec4 d = textureLod(u_src, uv + t * vec2(-2.0, 0.0), 0.0);
    vec4 e = textureLod(u_src, uv, 0.0);
    vec4 f = textureLod(u_src, uv + t * vec2(2.0, 0.0), 0.0);
    vec4 g = textureLod(u_src, uv + t * vec2(-2.0, 2.0), 0.0);
    vec4 h = textureLod(u_src, uv + t * vec2(0.0, 2.0), 0.0);
    vec4 i = textureLod(u_src, uv + t * vec2(2.0, 2.0), 0.0);
    vec4 j = textureLod(u_src, uv + t * vec2(-1.0, -1.0), 0.0);
    vec4 k = textureLod(u_src, uv + t * vec2(1.0, -1.0), 0.0);
    vec4 l = textureLod(u_src, uv + t * vec2(-1.0, 1.0), 0.0);
    vec4 m = textureLod(u_src, uv + t * vec2(1.0, 1.0), 0.0);
    o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  } else {
    // 9-tap tent upsample of the coarser chain + this level's image, weighted
    vec2 t = 1.0 / u_srcSize;
    vec2 uv = fc * 0.5 * t;
    vec4 s = vec4(0.0);
    for (int i = 0; i < 9; i++) {
      vec2 d = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
      float w = (2.0 - abs(d.x)) * (2.0 - abs(d.y));
      s += textureLod(u_src, uv + d * t, 0.0) * w;
    }
    o = texelFetch(u_src2, ivec2(fc), 0) * u_w.x + s * (u_w.y / 16.0);
  }
}`;

/**
 * Gate P masks (harness `capmask=1` only; never warmed, not a RENDER_PROGRAM): r = a highlight above paper white in
 * acc (encoded > 1.0: today's photo bloom source), g = deeper than 0.25 mm below the highest paper (scanner
 * defocus), b = frame radius > 0.85 (photo lens corners).
 */
export const CAPTURE_MASK_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_acc;
uniform sampler2D u_height;
${COC}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 a = texelFetch(u_acc, p, 0).rgb;
  float h = heightOf(texelFetch(u_height, p, 0));
  float r = framePos(u_tileOrigin + gl_FragCoord.xy).z;
  o = vec4(max(max(a.r, a.g), a.b) > 1.0 ? 1.0 : 0.0, u_coc2.y - h > 0.25 ? 1.0 : 0.0, r > 0.85 ? 1.0 : 0.0, 1.0);
}`;

/**
 * [A7] render-capture-marks: instanced quads blended over the captured image (capture/marks.ts: dust, hairs, toner
 * specks, drum streaks). Instance data: 2 RGBA32F texels per mark in u_marks (MARKS_TEX_W per row). Positions are
 * CANVAS px mapped to this tile's target px (u_map), so every tile and zoom draws the same marks. A mark thinner than
 * 1.5 target px is drawn 1.5 px wide with its alpha scaled by the area ratio (coverage kept, no shimmer).
 */
export const MARKS_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform sampler2D u_marks;
uniform vec4 u_map;          // target px = canvas px * xy + zw
uniform vec2 u_targetSize;
out vec2 v_q;                // px from the mark's centre: along, across
flat out vec4 v_a;           // kind, alpha (coverage kept), 0, tone (encoded)
flat out vec4 v_b;           // half length px, half width px (drawn), 0, instance
void main() {
  int idx = gl_InstanceID * 2;
  vec4 a = texelFetch(u_marks, ivec2(idx % ${MARKS_TEX_W}, idx / ${MARKS_TEX_W}), 0);
  vec4 b = texelFetch(u_marks, ivec2((idx + 1) % ${MARKS_TEX_W}, (idx + 1) / ${MARKS_TEX_W}), 0);
  float len = a.z * u_map.x;
  float wid = len * b.z;
  float L = max(len, 1.5);
  float W = max(wid, 1.5);
  float keep = (len * wid) / (L * W);
  vec2 hs = vec2(L, W) * 0.5 + 1.0;
  vec2 q = a_unit * 2.0 - 1.0;
  vec2 d = vec2(cos(a.w), sin(a.w));
  vec2 p = a.xy * u_map.xy + u_map.zw + d * (q.x * hs.x) + vec2(-d.y, d.x) * (q.y * hs.y);
  v_q = q * hs;
  v_a = vec4(b.x, b.y * keep, 0.0, b.w);
  v_b = vec4(L * 0.5, W * 0.5, 0.0, float(gl_InstanceID));
  gl_Position = vec4(p / u_targetSize * 2.0 - 1.0, 0.0, 1.0);
}`;

export const MARKS_FS = /* glsl */ `${HEADER}
in vec2 v_q;
flat in vec4 v_a;
flat in vec4 v_b;
out vec4 o;
void main() {
  float id = v_b.w;
  float cov;
  if (v_a.x < 1.5) {
    // toner speck / dust: an irregular blob
    vec2 n = v_q / v_b.xy;
    float ang = atan(n.y, n.x);
    float r = length(n) * (1.0 + 0.18 * sin(3.0 * ang + id) + 0.1 * sin(5.0 * ang + 2.3 * id));
    float aa = 1.0 / max(min(v_b.x, v_b.y), 0.75);
    cov = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  } else if (v_a.x < 2.5) {
    // hair / fibre: thin, bent, tapered ends
    float u = v_q.x / v_b.x;
    float bend = (fract(id * 0.618034) - 0.5) * 0.25 * v_b.x;
    float dist = abs(v_q.y - bend * (u * u - 0.33));
    cov = (1.0 - smoothstep(v_b.y - 0.5, v_b.y + 0.5, dist)) * (1.0 - smoothstep(0.8, 1.0, abs(u)));
  } else {
    // drum streak: soft across, its density wandering along the paper feed
    float u = v_q.x / v_b.x;
    float a = v_q.y / v_b.y;
    cov = exp(-2.0 * a * a) * (0.65 + 0.35 * sin(u * 9.0 + id * 1.7)) * (1.0 - smoothstep(0.97, 1.0, abs(u)));
  }
  o = vec4(vec3(v_a.w), clamp(v_a.y * cov, 0.0, 1.0));
}`;

/** [A5] One-off bake of the grain texture (capture/grain.ts; first-frame program [RV11]). */
export { GRAIN_BAKE_FS } from '../capture/grain';

export const CAPTURE_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_acc;      // scene colour (sRGB-encoded, premultiplied, RGBA16F)
uniform sampler2D u_height;   // scene height (acc attachment 1)
uniform sampler2D u_lin;      // util 'lin': half-res linear rgb + CoC, mipmapped (dummy when unused)
uniform sampler2D u_glow;     // the up-chain U1 (this frame's, or the export's whole-frame prepass)
uniform sampler2D u_lut;      // tone LUT (LUT_SIZE x 1, linear in -> linear out per channel)
uniform vec2 u_targetSize;    // this tile / frame target, px
uniform vec2 u_linSize;       // u_lin level 0 size
uniform float u_seed;
// 1 optics
uniform sampler2D u_grain;    // [A5] grain texture (capture/grain.ts: REPEAT, mipmapped, zero mean, unit sd)
uniform sampler2D u_glyphs;   // [A5] stamp glyph atlas (capture/glyphs.ts: r core, g glow)
uniform float u_gather;       // 1: CoC gather (linear, lin mips); 2: an old scan's disc blur (encoded, full-res acc)
uniform float u_ca;           // lateral CA, px at r = 1
// 2-3 edge-aware smoothing, unsharp
uniform vec4 u_edge;          // strength, height step (mm) that blocks it, tap spacing (px), lin lod
uniform float u_edgeR;        // range sigma (encoded)
uniform float u_sharp;        // unsharp amount
uniform float u_sharpLod;     // lin lod of the unsharp blur
uniform float u_sharpEnc;     // 1: phone ISP sharpening (encoded luma, limited undershoot); 0: linear per channel
// 4 glow
uniform float u_glowAmt;      // linear fraction of all light moved into the glare (0: off)
uniform vec4 u_glowMap;       // glow uv = g * xy + zw
uniform vec3 u_glowTint;      // linear tint of the glare (film halation: red-orange)
// 6 film date stamp
uniform vec4 u_stamp;         // anchor xy (frame px; bottom-right of the text box, rotated: its top-right), glyph height px, rotated 90 deg
uniform vec4 u_stampB;        // chars, advance (x height), intensity (0: off)
uniform float u_stampC[12];   // atlas cell per char
// 7 falloff
uniform vec4 u_vig;           // amount, r0, r1, exponent: v = 1 - amount * smoothstep(r0, r1, r)^exponent
uniform float u_vigG;         // v^u_vigG is the LINEAR factor (2.2: legacy encoded-domain vignette)
uniform vec4 u_lamp;          // lamp hot spot xy, falloff k, mix (classic photo lamp; 0 = off)
uniform float u_depthDark;    // scanner: light lost with depth below the glass (0 = off)
// 8 colour
uniform vec3 u_wb;
uniform mat3 u_mat;
// 9-10 noise, tone
uniform vec3 u_toneZero;      // T(0), graded, ENCODED
uniform float u_satEnc;       // saturation on the encoded result (legacy scan 0.96; 1 = off)
uniform vec4 u_noise;         // luma uniform amp, luma triangular amp, chroma uniform amp, column streak
uniform vec4 u_nShape;        // noise gain vs encoded luma L: x + y * max(0, 1 - z * |L - w|)
uniform vec3 u_nOff;          // chroma hash offsets
uniform vec4 u_pg;            // camera noise (RND-120): red gain, blue gain, read / shot ratio (0 = off), norm
uniform vec4 u_fg;            // [A5] texture grain: sd at mid-grey (encoded), texels per px, lod, shadow clump weight
uniform vec4 u_fgC;           // chroma R-G, chroma B-G (x luma sd), luma shape (1: 4 L (1 - L)), shadow toe exposure (0 off)
// 11-12 leaks, border
uniform vec4 u_leakA[3];      // centre xy (picture c units), sigma across, sigma along
uniform vec4 u_leakB[3];      // inward normal xy, amount
uniform vec4 u_border;        // encoded rgb, on (instant print frame outside u_imgRect)
uniform vec2 u_mottle;        // R7: instant development mottle amplitude (encoded), cell (target px); 0 = off
uniform float u_dither;       // triangular dither amplitude (encoded)
// [A7] photocopy
uniform vec4 u_copy;          // 0 off / 1 B&W / 2 colour, threshold t, half-width, solid-area density loss
uniform vec4 u_copyB;         // pre-threshold noise sd, toner coverage noise sd, solid-area lin lod, colour saturation
${COLOR}
${COC}
// [A7] toner #151515 and paper white 254, as linear reflectances (pure 2.2, as COLOR)
const float TONER_LIN = ${Math.pow(0x15 / 255, 2.2).toFixed(7)};
const float COPY_WHITE_LIN = ${Math.pow(254 / 255, 2.2).toFixed(7)};
// R4: the colour copier's cyan, magenta and yellow toners as linear filters on paper white (capture/uniforms.ts COPY_TONERS)
const vec3 TONER_C = ${tonerFilter(0)};
const vec3 TONER_M = ${tonerFilter(1)};
const vec3 TONER_Y = ${tonerFilter(2)};
const float LUT_N = ${LUT_SIZE.toFixed(1)};
const float LOG2_MIN = ${LOG2_MIN.toFixed(1)};
const float LOG2_SPAN = ${(LOG2_MAX - LOG2_MIN).toFixed(1)};
const float GN = ${GRAIN_N.toFixed(1)};
const float GRAIN_CELL = ${GRAIN_CELL.toFixed(1)};
const float PHONE_HALO_MAX = 0.12;
const vec2 ATLAS = vec2(${ATLAS_W.toFixed(1)}, ${ATLAS_H.toFixed(1)});
const float CELL_W = ${CELL_W.toFixed(1)};
const float CELL_PAD = ${CELL_PAD.toFixed(1)};
const float GLYPH_H = ${GLYPH_H.toFixed(1)};
const float BASE_Y = ${BASE_Y.toFixed(1)};

float h21(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 65536);
  uint h = q.x * 0x8da6b343u ^ q.y * 0xd8163841u ^ uint(u_seed);
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return float(h) * 2.3283064e-10;
}

/** 1. CoC-weighted 12-tap golden-spiral gather from the linear mips + radial CA (centre from full-res acc). */
vec3 optics(vec2 fc, vec3 cr, float R) {
  vec2 uv = fc / u_targetSize;
  vec3 col = toLin(texelFetch(u_acc, ivec2(fc), 0).rgb);
  if (u_ca > 0.0) {
    vec2 d = normalize(cr.xy + 1e-5) * (u_ca * cr.z * cr.z) / u_targetSize;
    col.r = toLin(textureLod(u_acc, uv + d, 0.0).rgb).r;
    col.b = toLin(textureLod(u_acc, uv - d, 0.0).rgb).b;
  }
  if (u_gather > 1.5 && R > 0.6) {
    // CP-03: a capture-less (old) scan keeps the retired FINISH_FS depth blur: 12 golden-angle taps of the full-res
    // ENCODED scene, (12 * disc + centre) / 13, mixed in the encoded domain (gate P parity)
    vec3 s = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float fi = float(i);
      float a = fi * 2.39996323 + 0.7;
      s += textureLod(u_acc, uv + R * sqrt((fi + 0.5) / 12.0) * vec2(cos(a), sin(a)) / u_targetSize, 0.0).rgb;
    }
    vec3 ce = texelFetch(u_acc, ivec2(fc), 0).rgb;
    return toLin(mix(ce, (s + ce) / 13.0, smoothstep(0.6, 1.6, R)));
  }
  if (u_gather > 0.0 && R > 0.6) {
    float lod = clamp(log2(R * 0.25), 0.0, 5.0);
    vec3 s = vec3(0.0);
    float ws = 0.0;
    for (int i = 0; i < 12; i++) {
      float fi = float(i);
      float rr = R * sqrt((fi + 0.5) / 12.0);
      float a = fi * 2.39996323 + 0.7;
      vec4 t = textureLod(u_lin, (fc + rr * vec2(cos(a), sin(a))) * 0.5 / u_linSize, lod);
      // a tap counts when its own blur reaches this pixel (a sharp surface does not bleed into a blurred one)
      float w = clamp(t.a - rr + 1.0, 0.0, 1.0);
      s += t.rgb * w;
      ws += w;
    }
    if (ws > 0.0) col = mix(col, s / ws, smoothstep(0.6, 1.6, R));
  }
  return col;
}

/**
 * 2. [A6] Edge-aware smoothing: a 9-tap bilateral over the lin mips (spacing u_edge.z px at lod u_edge.w), range
 * weight on the ENCODED difference (sigma u_edgeR), blocked at height steps (lin alpha = height). Phone noise
 * reduction (the watercolour smear of paper texture), render cleanliness.
 */
vec3 smoothEdgeAware(vec2 fc, vec3 col, float h) {
  vec3 ce = toSrgb(col);
  vec3 s = col;
  float ws = 1.0;
  float inv = 0.5 / max(u_edgeR * u_edgeR, 1e-6);
  for (int i = 0; i < 9; i++) {
    vec2 d = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    vec4 t = textureLod(u_lin, (fc + d * u_edge.z) * 0.5 / u_linSize, u_edge.w);
    vec3 de = toSrgb(t.rgb) - ce;
    float w = exp(-0.5 * dot(d, d) - dot(de, de) * inv) * (1.0 - smoothstep(0.0, u_edge.y, abs(t.a - h)));
    s += t.rgb * w;
    ws += w;
  }
  return mix(col, s / ws, u_edge.x);
}

/**
 * 3. Unsharp mask against the half-res linear image (scanner / photocopy sharpening: linear, per channel).
 * [A6] Phone (u_sharpEnc 1): a phone ISP sharpens LUMA in the ENCODED domain with its undershoot limited (as built:
 * the linear mask drove the dark side of a light-on-dark edge to black, a 2 px black outline): the bright halo on
 * the light side (critic P2) stays, the dark halo is 0.35 of it, the change at most +-PHONE_HALO_MAX encoded.
 */
vec3 unsharp(vec2 fc, vec3 col) {
  vec3 blur = textureLod(u_lin, fc * 0.5 / u_linSize, u_sharpLod).rgb;
  if (u_sharpEnc > 0.5) {
    // (a smooth blur of the halo's radius: 4 more taps at +-0.7 texel of that lod, so the halo does not depend on
    // where the edge falls on the mip grid)
    float r = 0.7 * exp2(u_sharpLod + 1.0);
    for (int i = 0; i < 4; i++) {
      vec2 d = vec2(i < 2 ? -r : r, i % 2 == 0 ? -r : r);
      blur += textureLod(u_lin, (fc + d) * 0.5 / u_linSize, u_sharpLod).rgb;
    }
    blur *= 0.2;
    float le = pow(max(luma(col), 1e-6), 1.0 / 2.2);
    float d = (le - pow(max(luma(blur), 0.0), 1.0 / 2.2)) * u_sharp;
    d = clamp(d < 0.0 ? 0.35 * d : d, -PHONE_HALO_MAX, PHONE_HALO_MAX);
    return col * pow(max(le + d, 0.0) / le, 2.2);
  }
  return max(col + (col - blur) * u_sharp, vec3(0.0));
}

/** One glyph of the stamp at text position sv (px: along the text, up from the baseline): (core, glow). */
vec2 glyphTap(float j, vec2 sv) {
  if (j < 0.0 || j >= u_stampB.x) return vec2(0.0);
  float hp = u_stamp.z;
  float ax = (sv.x - j * u_stampB.y * hp) / hp * GLYPH_H + CELL_PAD;
  if (ax < 0.0 || ax > CELL_W) return vec2(0.0);
  float ay = BASE_Y - sv.y / hp * GLYPH_H;
  return textureLod(u_glyphs, vec2(u_stampC[int(j)] * CELL_W + ax, ay) / ATLAS, 0.0).rg;
}

/**
 * 6. [A5] Film date stamp: the LED digits as LINEAR emission (core #FF7A1A, a red-orange glow around it) added before
 * the tone and the grain, so they bloom and get grain like the burned-in date. Portrait: rotated 90 deg, top-right,
 * reading upward (a landscape date back turned a quarter counter-clockwise).
 */
vec3 stampEmission(vec2 g) {
  float hp = u_stamp.z;
  float adv = u_stampB.y * hp;
  vec2 d = g - u_stamp.xy;
  // (rotated, R8: the text reads upward and ENDS at the anchor, the top-right corner; glyph tops point left)
  vec2 sv = u_stamp.w > 0.5 ? vec2(u_stampB.x * adv - d.y, -d.x) : vec2(d.x + u_stampB.x * adv, -d.y);
  if (sv.x < -0.6 * hp || sv.x > u_stampB.x * adv + 0.6 * hp || sv.y < -0.6 * hp || sv.y > 1.6 * hp) return vec3(0.0);
  float j = floor(sv.x / adv);
  float j2 = sv.x - j * adv < 0.5 * adv ? j - 1.0 : j + 1.0;
  vec2 a = glyphTap(j, sv) + glyphTap(j2, sv);
  return u_stampB.z * (a.x * vec3(1.0, 0.197, 0.0066) + 0.45 * a.y * vec3(1.0, 0.12, 0.004));
}

/**
 * 9. [A5] Texture grain in FRAME coordinates (film grain; phone sensor blotches): two taps at incommensurate scale and
 * rotation [RV12] (no visible repeat), Selwyn averaging from the mips (u_fg.z), clumps in the shadows, colour grain.
 * Encoded sd = u_fg.x * mix(1, 4 L (1 - L), u_fgC.z) on the encoded luma L.
 */
vec2 h22(vec2 v) {
  uvec2 q = uvec2(ivec2(v) + 65536);
  uint h = q.x * 0x8da6b343u ^ q.y * 0xd8163841u ^ uint(u_seed) * 0x9e3779b9u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0);
}
/**
 * The grain texture without its 1024-texel period [RV12] (as built: stochastic tiling, not the design's 2 scaled
 * taps, which still left the tile's line spectrum at fit zoom): 3 taps at random offsets per vertex of a triangle grid
 * (GRAIN_CELL texels), blended with barycentric weights and renormalised by 1 / sqrt(sum w^2) (variance-preserving
 * blending of a zero-mean Gaussian-like field, Heitz & Neyret 2018). Same lod per tap: the mips' Selwyn averaging holds.
 */
vec4 grainTex(vec2 p, float lod) {
  vec2 sk = vec2(p.x - 0.57735027 * p.y, 1.15470054 * p.y) / GRAIN_CELL;
  vec2 b = floor(sk);
  vec2 f = sk - b;
  vec2 v1, v2, v3;
  vec3 w;
  if (f.x + f.y < 1.0) { v1 = b; v2 = b + vec2(1.0, 0.0); v3 = b + vec2(0.0, 1.0); w = vec3(1.0 - f.x - f.y, f.x, f.y); }
  else { v1 = b + 1.0; v2 = b + vec2(1.0, 0.0); v3 = b + vec2(0.0, 1.0); w = vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x); }
  vec4 t = w.x * textureLod(u_grain, (p + h22(v1) * GN) / GN, lod)
         + w.y * textureLod(u_grain, (p + h22(v2) * GN) / GN, lod)
         + w.z * textureLod(u_grain, (p + h22(v3) * GN) / GN, lod);
  return t * inversesqrt(dot(w, w));
}

vec3 filmGrain(vec4 t, vec3 e, float yl) {
  float L = clamp(luma(e), 0.0, 1.0);
  float w = u_fg.w * (1.0 - smoothstep(0.1, 0.55, L));
  float n = mix(t.r, t.a, w) * inversesqrt((1.0 - w) * (1.0 - w) + w * w);
  vec2 ch = t.gb;
  float amp = u_fg.x * mix(1.0, 4.0 * L * (1.0 - L), u_fgC.z);
  // R5: film's shadow toe. Below the exposure u_fgC.w (pre-tone linear luminance) the thin negative has few developed
  // grains: the grain fades as q (2 - q), so a navy sky or a night scene is not 'snow on navy'
  if (u_fgC.w > 0.0) {
    float q = clamp(yl / u_fgC.w, 0.0, 1.0);
    amp *= q * (2.0 - q);
  }
  return amp * (vec3(n) + vec3(ch.x * u_fgC.x, 0.0, ch.y * u_fgC.y));
}

/**
 * 10b. [A7] Photocopy (capture/uniforms.ts photocopyUniforms): the ENCODED scan e thresholded (B&W: its luma; colour
 * copier: each channel after saturation) with the grain tap as the pre-threshold perturbation, toner coverage noise,
 * and the development edge effect: the middle of a solid wider than ~3 mm (the solid-area box: 4 taps of a lin mip)
 * gets less toner. Toner #151515 on paper white 254; the colour copier lays cyan, magenta, yellow and black (R4).
 */
vec3 photocopy(vec2 fc, vec3 e, vec4 gt) {
  bool colour = u_copy.x > 1.5;
  vec3 x = colour ? satur(e, u_copyB.w) : vec3(luma(e));
  float t = u_copy.y;
  float w = u_copy.z;
  vec3 cov = 1.0 - smoothstep(t - w, t + w, x + gt.r * u_copyB.x);
  // toner density (log reflectance) mottle; covered area mixes LINEARLY with the paper
  vec3 k = vec3(1.0 + gt.g * u_copyB.y);
  if (u_copy.w > 0.0) {
    float lod = u_copyB.z;
    vec2 o = 0.5 * exp2(lod) / u_linSize;
    vec2 uv = fc * 0.5 / u_linSize;
    vec3 lb = 0.25 * (textureLod(u_lin, uv + vec2(-o.x, -o.y), lod).rgb + textureLod(u_lin, uv + vec2(o.x, -o.y), lod).rgb
                    + textureLod(u_lin, uv + vec2(-o.x, o.y), lod).rgb + textureLod(u_lin, uv + vec2(o.x, o.y), lod).rgb) * u_wb;
    vec3 xb = colour ? toSrgb(satur(lb, u_copyB.w)) : vec3(pow(max(luma(lb), 0.0), 1.0 / 2.2));
    vec3 solid = smoothstep(0.6, 1.0, 1.0 - smoothstep(t - w, t + w, xb));
    k *= 1.0 - u_copy.w * solid;
  }
  k = max(k, vec3(0.2));
  cov = clamp(cov, 0.0, 1.0);
  if (colour) {
    // R4: CMY(K) toner, not RGB primaries. A low red is cyan toner, a low green magenta, a low blue yellow; where all
    // three cover, black toner replaces them (under-colour removal). The layers filter the paper subtractively, each
    // mixed by its area coverage: a 'green' is cyan over yellow, a 'blue' cyan over magenta, never an sRGB primary.
    float ak = min(min(cov.r, cov.g), cov.b);
    vec3 a = cov - ak;
    vec3 r = vec3(COPY_WHITE_LIN) * mix(vec3(1.0), pow(TONER_C, vec3(k.r)), a.r)
           * mix(vec3(1.0), pow(TONER_M, vec3(k.g)), a.g) * mix(vec3(1.0), pow(TONER_Y, vec3(k.b)), a.b);
    return toSrgb(mix(r, vec3(pow(TONER_LIN, min(min(k.r, k.g), k.b))), ak));
  }
  return toSrgb(mix(vec3(COPY_WHITE_LIN), pow(vec3(TONER_LIN), k), cov));
}

/** Smooth value noise in [0, 1] (cell = 1). */
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}

/**
 * 11b. R7: instant development mottle: the reagent spreads unevenly, so even a flat dark area of the print blotches.
 * Two octaves of value noise in frame px (tile-safe), mostly luminance with a faint cool / warm drift, x (1 - L)^2.
 */
vec3 mottle(vec2 g, vec3 e) {
  vec2 p = g / u_mottle.y;
  float m = (vnoise(p) - 0.5) + 0.5 * (vnoise(p * 2.03 + 17.1) - 0.5);
  float c = vnoise(p * 0.71 + 41.3) - 0.5;
  float d = 1.0 - clamp(luma(e), 0.0, 1.0);
  return e + u_mottle.x * d * d * (vec3(m) + vec3(-0.25, 0.0, 0.35) * c);
}

/** 11. [A5] Light leaks: seeded blobs entering from the frame edges, red -> orange -> yellow, screen blend. */
vec3 leaks(vec3 cr, vec3 e) {
  float v = 0.0;
  for (int k = 0; k < 3; k++) {
    vec4 A = u_leakA[k];
    vec4 B = u_leakB[k];
    if (B.z <= 0.0) continue;
    vec2 d = cr.xy - A.xy;
    float across = max(dot(d, B.xy), 0.0);
    float along = dot(d, vec2(-B.y, B.x));
    v += B.z * exp(-0.5 * (across * across / (A.z * A.z) + along * along / (A.w * A.w)));
  }
  v = clamp(v, 0.0, 1.0);
  vec3 lc = v < 0.5 ? mix(vec3(1.0, 0.165, 0.0), vec3(1.0, 0.549, 0.0), v * 2.0) : mix(vec3(1.0, 0.549, 0.0), vec3(1.0, 0.878, 0.439), v * 2.0 - 1.0);
  return 1.0 - (1.0 - e) * (1.0 - lc * v);
}

/** 7. Vignette, the classic photo lamp and the scanner's depth falloff: ONE linear factor. */
float falloff(vec3 cr, float h) {
  float f = pow(max(1.0 - u_vig.x * pow(smoothstep(u_vig.y, u_vig.z, cr.z), u_vig.w), 0.0), u_vigG);
  if (u_lamp.w > 0.0) {
    vec2 d = cr.xy - u_lamp.xy;
    f *= max(mix(1.0, 1.06 - u_lamp.z * dot(d, d), u_lamp.w), 0.4);
  }
  if (u_depthDark > 0.0) {
    float q = max(0.0, u_coc2.y - h - 0.25) / 10.0;
    f *= pow(1.0 - u_depthDark * (1.0 - 1.0 / (1.0 + q * q)), 2.2);
  }
  return f;
}

/**
 * 10. Tone LUT, per channel, log2 domain, + the ONE sRGB encode: returns ENCODED display values. Below 2^LOG2_MIN
 * the encoded value blends linearly in the encoded input from T(0) (u_toneZero, encoded) to texel 0.
 */
vec3 toneEncode(vec3 x) {
  vec3 u = clamp((log2(max(x, vec3(1e-12))) - LOG2_MIN) / LOG2_SPAN, 0.0, 1.0);
  vec3 tc = (0.5 + (LUT_N - 1.0) * u) / LUT_N;
  vec3 e = toSrgb(vec3(textureLod(u_lut, vec2(tc.r, 0.5), 0.0).r, textureLod(u_lut, vec2(tc.g, 0.5), 0.0).g, textureLod(u_lut, vec2(tc.b, 0.5), 0.0).b));
  vec3 lo = exp2(vec3(LOG2_MIN));
  return mix(mix(u_toneZero, e, clamp(toSrgb(x) / toSrgb(lo), 0.0, 1.0)), e, step(lo, x));
}

/** 9. Post-tone sensor / scanner noise on encoded values (sd shaped by the encoded luma). */
vec3 grain(vec2 g, vec3 e) {
  float L = luma(e);
  float k = u_nShape.x + u_nShape.y * max(0.0, 1.0 - u_nShape.z * abs(L - u_nShape.w));
  vec3 cg = vec3(1.0);
  if (u_pg.z > 0.0) {
    float y = max(pow(max(L, 0.0), 2.2), 0.004);
    k = sqrt(y + u_pg.z) * pow(y, -0.5455) * u_pg.w;
    cg = vec3(u_pg.x, 1.0, u_pg.y);
  }
  float h1 = h21(g);
  float lum = (h1 - 0.5) * u_noise.x + (h1 + h21(g + 17.3) - 1.0) * u_noise.y;
  vec3 ch = (vec3(h21(g + u_nOff.x), h21(g + u_nOff.y), h21(g + u_nOff.z)) - 0.5) * u_noise.z;
  return (lum * mix(vec3(1.0), cg, 0.5) + ch * cg) * k;
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 g = u_tileOrigin + fc;
  vec3 cr = framePos(g);
  float h = heightOf(texelFetch(u_height, ivec2(fc), 0));
  float R = u_gather > 0.0 ? cocAt(h, cr.z) : 0.0;
  vec3 col = optics(fc, cr, R);
  if (u_edge.x > 0.0) col = smoothEdgeAware(fc, col, h);
  if (u_sharp > 0.0) col = unsharp(fc, col);
  // glare / halation: u_glowAmt of the light (tinted per channel) moves into the pyramid's skirt
  if (u_glowAmt > 0.0) col -= u_glowTint * (u_glowAmt * col - textureLod(u_glow, g * u_glowMap.xy + u_glowMap.zw, 0.0).rgb);
  col *= falloff(cr, h);
  // (as built: the LED stamp after the lens falloff: it is exposed from behind the film, not through the lens)
  if (u_stampB.z > 0.0) col += stampEmission(g);
  col = u_mat * (col * u_wb);
  // the grain texture is sampled ONCE: pre-threshold perturbation of the photocopy, post-tone film / sensor grain
  vec4 gt = vec4(0.0);
  if (u_fg.x > 0.0 || u_copy.x > 0.0) gt = grainTex(g * u_fg.y, u_fg.z);
  float yl = luma(col);
  vec3 e = toneEncode(col);
  if (u_copy.x > 0.0) e = photocopy(fc, e, gt);
  if (u_satEnc != 1.0) e = satur(e, u_satEnc);
  if (u_noise.x + u_noise.y + u_noise.z > 0.0) e += grain(g, e);
  if (u_fg.x > 0.0) e += filmGrain(gt, e, yl);
  if (u_noise.w > 0.0) e *= 1.0 + (h21(vec2(g.x * 0.37, 1.0)) - 0.5) * u_noise.w;
  if (u_leakB[0].z > 0.0) e = leaks(cr, e);
  if (u_mottle.x > 0.0) e = mottle(g, e);
  if (u_border.w > 0.0) {
    // 12. the print's paper frame outside the picture (ref 21 instant-film: #F6F5F3, luma SD 1.6)
    vec2 lo = g - u_imgRect.xy;
    vec2 hi = u_imgRect.zw - g;
    float inside = clamp(min(min(lo.x, lo.y), min(hi.x, hi.y)) + 0.5, 0.0, 1.0);
    e = mix(u_border.rgb + (h21(floor(g * 0.5) + 91.7) - 0.5) * 0.0217, e, inside);
  }
  e += (h21(g + 41.3) + h21(g + 53.9) - 1.0) * u_dither;
  o = vec4(clamp(e, 0.0, 1.0), 1.0);
}`;
