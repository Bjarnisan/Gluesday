/**
 * [A8] The native raster programs (CAPTURE design 2.2, contract PART 7). OWNER: render agent. All 'idle' programs:
 * they compile after the first frame, when the current capture needs them (export waits for them).
 *
 *   render-raster          u_op 0 'downsample' (scene acc at native x supersample -> native LINEAR rgb + height a, area
 *                          average), 1 'sensor' (white balance, optics sigma 0.5 px, CA, purple fringe, unsharp,
 *                          Poisson-Gaussian noise, blue-biased chroma blotches, per-channel clip, saturation 1.15,
 *                          vignette; -> sRGB-ENCODED 8 bit, as the camera's JPEG encoder sees it)
 *   render-video           u_op 3 'dctRow', 4 'dctColQ', 5 'idctCol', 6 'idctRow' [RV12]: JPEG on sRGB-encoded
 *                          Y'CbCr (BT.601 full range), 8 x 8 blocks on the native grid, 4:2:0 (the chroma plane is
 *                          the 2 x 2 average: 16 x 16 px chroma blocks), quantisation tables as uniforms
 *   render-capture-native  u_op 0 'smooth': native -> frame px (Catmull-Rom), reads the WHOLE native texture in
 *                          global frame coordinates (tiles cannot seam)
 *
 * Native textures: row 0 is the frame's top row (as acc); native px (i, j) covers canvas
 * rect.x0 + i * pixelW .. (i + 1) * pixelW. Rules [R7]: texelFetch / textureLod only, constant loop bounds.
 */
import { COLOR, HEADER } from './common';

const HASH = /* glsl */ `
uniform float u_seed;
float hn(vec2 p, float salt) {
  uvec2 q = uvec2(ivec2(floor(p)) + 65536);
  uint h = q.x * 0x8da6b343u ^ q.y * 0xd8163841u ^ uint(u_seed) * 0x9e3779b9u ^ uint(salt) * 0x85ebca6bu;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return float(h) * 2.3283064e-10;
}
/** Approximately Gaussian, unit sd (sum of 4 uniforms). */
float gn(vec2 p, float salt) {
  return (hn(p, salt) + hn(p, salt + 1.0) + hn(p, salt + 2.0) + hn(p, salt + 3.0) - 2.0) * 1.7320508;
}
`;

export const RASTER_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform int u_op;            // 0 downsample, 1 sensor
uniform sampler2D u_src;     // op0: scene acc colour (encoded, premultiplied); op1: the native linear image
uniform sampler2D u_src2;    // op0: scene acc height
uniform int u_ss;            // op0: supersample (1 or 2)
uniform ivec2 u_srcOff;      // op0: scene px of native px (0, 0) in this band (band render: its apron)
uniform vec2 u_size;         // native size (px)
uniform vec3 u_wb;           // op1: finishWb (white balance x mood grade, linear) [RV4]
uniform vec4 u_sens;         // op1: noise a, noise b, chroma R sd, chroma B sd (x the luma sd)
uniform vec4 u_sens2;        // op1: CA px at r = 1, fringe amount, unsharp amount, saturation
uniform vec4 u_sens3;        // op1: clip (linear, per channel), vignette amount, 0, 0
${COLOR}
${HASH}
vec3 at(ivec2 p) { return texelFetch(u_src, clamp(p, ivec2(0), ivec2(u_size) - 1), 0).rgb; }
vec3 atUv(vec2 p) { return textureLod(u_src, p / u_size, 0.0).rgb; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (u_op == 0) {
    // area average of the ss x ss scene block, decoded per tap (linear); height (mm) in alpha
    vec3 s = vec3(0.0);
    float h = 0.0;
    float n = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= u_ss * u_ss) break;
      ivec2 q = u_srcOff + p * u_ss + ivec2(i % u_ss, i / u_ss);
      s += toLin(texelFetch(u_src, q, 0).rgb);
      vec4 hb = texelFetch(u_src2, q, 0);
      h += hb.r / max(hb.a, 1e-3);
      n += 1.0;
    }
    o = vec4(s / n, h / n);
    return;
  }
  // ---- sensor (linear) ----
  vec2 fc = gl_FragCoord.xy;
  vec2 asp = u_size / max(u_size.x, u_size.y);
  vec2 c = (fc / u_size * 2.0 - 1.0) * asp;
  float r = length(c);
  // optics sigma 0.5 px and the unsharp mask (r 1 px) as ONE 3 x 3 kernel: (1 + a) G(0.5) - a G(1); lateral CA moves
  // red out and blue in (bilinear taps)
  vec2 ca = normalize(c + 1e-5) * (u_sens2.x * r * r);
  float a = u_sens2.z;
  vec3 acc = vec3(0.0);
  float mx = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 d = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    float d2 = dot(d, d);
    float w = (1.0 + a) * exp(-2.0 * d2) / 1.614603 - a * exp(-0.5 * d2) / 4.897641;
    vec3 t = vec3(atUv(fc + d + ca).r, at(p + ivec2(d)).g, atUv(fc + d - ca).b);
    acc += w * t;
    mx = max(mx, luma(at(p + ivec2(d * 2.0))));
  }
  vec3 col = max(acc, vec3(0.0)) * u_wb;
  float L = luma(col);
  // purple fringe on the dark side of hard bright edges (1-2 native px)
  float f = smoothstep(0.55, 0.95, mx * luma(u_wb)) * smoothstep(0.15, 0.6, mx * luma(u_wb) - L);
  col += vec3(0.5, 0.1, 0.9) * u_sens2.y * f;
  // vignette (the compact's small lens)
  col *= 1.0 - u_sens3.y * pow(smoothstep(0.3, 1.55, r), 1.4);
  // Poisson-Gaussian sensor noise sigma^2 = a y + b PER CHANNEL (R6: each colour's photosites count their own photons,
  // so the dark channels of a saturated colour get the small noise of their own signal, not the luma's) + chroma
  // blotches at quarter resolution (2 x 2 px cells, bilinear), blue-dominant (B-G / R-G sd ~ 3.6)
  vec3 sd = sqrt(max(u_sens.x * max(col, vec3(0.0)) + u_sens.y, vec3(0.0)));
  vec3 nz = vec3(gn(fc, 0.0));
  vec2 cq = fc * 0.5 - 0.5;
  vec2 cb = floor(cq);
  vec2 cf = cq - cb;
  vec2 ch = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o2 = vec2(float(i & 1), float(i >> 1));
    float w = (o2.x > 0.5 ? cf.x : 1.0 - cf.x) * (o2.y > 0.5 ? cf.y : 1.0 - cf.y);
    ch += w * vec2(gn(cb + o2, 11.0), gn(cb + o2, 17.0));
  }
  nz.r += ch.x * u_sens.z * 1.6;
  nz.b += ch.y * u_sens.w * 1.6;
  col += sd * nz;
  col = satur(col, u_sens2.w);
  // highlights clip per channel (a channel clipping alone shifts the colour)
  col = clamp(col, 0.0, u_sens3.x);
  o = vec4(toSrgb(col), 1.0);
}`;

export const VIDEO_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform int u_op;            // 3 dctRow, 4 dctColQ, 5 idctCol, 6 idctRow
uniform sampler2D u_src;     // op3: the encoded native image; op4-6: the previous op's plane
uniform sampler2D u_src2;    // op6, luma plane: the decoded chroma plane (Cb, Cr)
uniform ivec2 u_srcSize;     // op3: native size; op4-6: plane size
uniform int u_chroma;        // 0: luma plane (r = Y), 1: chroma plane (rg = Cb, Cr; the 2 x 2 average)
uniform float u_qY[64];      // quantisation tables, index v * 8 + u
uniform float u_qC[64];
const float PI16 = 0.19634954;  // pi / 16
float cu(int u) { return u == 0 ? 0.70710678 : 1.0; }
vec3 ycc(vec3 rgb) {
  vec3 c = rgb * 255.0;
  return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(-0.168736, -0.331264, 0.5)) + 128.0, dot(c, vec3(0.5, -0.418688, -0.081312)) + 128.0);
}
/** Level-shifted plane value at plane px q (edge-replicated): r = Y, or rg = Cb, Cr of the 2 x 2 average. */
vec2 plane(ivec2 q) {
  ivec2 m = u_srcSize - 1;
  if (u_chroma == 0) return vec2(ycc(texelFetch(u_src, clamp(q, ivec2(0), m), 0).rgb).x - 128.0, 0.0);
  vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) s += texelFetch(u_src, clamp(q * 2 + ivec2(i & 1, i >> 1), ivec2(0), m), 0).rgb;
  return ycc(s * 0.25).yz - 128.0;
}
vec2 fetch2(ivec2 q) { return texelFetch(u_src, clamp(q, ivec2(0), u_srcSize - 1), 0).rg; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 b = p & ~7;
  ivec2 k = p & 7;
  vec2 s = vec2(0.0);
  if (u_op == 3) {
    // F(u, y) = C(u) / 2 sum_x f(x, y) cos((2x + 1) u pi / 16)
    for (int i = 0; i < 8; i++) s += plane(ivec2(b.x + i, p.y)) * cos(float((2 * i + 1) * k.x) * PI16);
    s *= 0.5 * cu(k.x);
  } else if (u_op == 4) {
    // G(u, v) = C(v) / 2 sum_y F(u, y) cos((2y + 1) v pi / 16), quantised
    for (int i = 0; i < 8; i++) s += fetch2(ivec2(p.x, b.y + i)) * cos(float((2 * i + 1) * k.y) * PI16);
    s *= 0.5 * cu(k.y);
    float q = u_chroma == 0 ? u_qY[k.y * 8 + k.x] : u_qC[k.y * 8 + k.x];
    s = round(s / q) * q;
  } else if (u_op == 5) {
    // f(u, y) = sum_v C(v) / 2 G(u, v) cos((2y + 1) v pi / 16)
    for (int i = 0; i < 8; i++) s += 0.5 * cu(i) * fetch2(ivec2(p.x, b.y + i)) * cos(float((2 * k.y + 1) * i) * PI16);
  } else {
    // f(x, y) = sum_u C(u) / 2 T(u, y) cos((2x + 1) u pi / 16) + 128
    for (int i = 0; i < 8; i++) s += 0.5 * cu(i) * fetch2(ivec2(b.x + i, p.y)) * cos(float((2 * k.x + 1) * i) * PI16);
    s += 128.0;
    if (u_chroma == 1) {
      o = vec4(s, 0.0, 1.0);
      return;
    }
    // the decoder's 8-bit output: chroma upsampled (centred siting, bilinear: the 'fancy' upsampling), Y'CbCr -> RGB
    vec2 csz = vec2(textureSize(u_src2, 0));
    vec2 cc = textureLod(u_src2, (vec2(p) + 0.5) * 0.5 / csz, 0.0).rg - 128.0;
    float y = clamp(round(s.x), 0.0, 255.0);
    vec3 rgb = vec3(y + 1.402 * cc.y, y - 0.344136 * cc.x - 0.714136 * cc.y, y + 1.772 * cc.x);
    o = vec4(clamp(round(rgb), 0.0, 255.0) / 255.0, 1.0);
    return;
  }
  o = vec4(s, 0.0, 1.0);
}`;

export const NATIVE_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform int u_op;            // 0 smooth (Catmull-Rom)
uniform sampler2D u_src;     // the final native image (encoded RGBA8)
uniform vec2 u_tileOrigin;   // frame px of this tile's origin
uniform vec2 u_fullSize;     // frame size (target px)
uniform vec2 u_size;         // native size
${COLOR}
vec4 crw(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return vec4(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2);
}
/** One Catmull-Rom row: the 4 texels left of / at / right of q (x - 1 .. x + 2), weighted by wx. */
vec3 crRow(ivec2 q, vec4 wx, ivec2 m) {
  return wx.x * texelFetch(u_src, clamp(q + ivec2(-1, 0), ivec2(0), m), 0).rgb + wx.y * texelFetch(u_src, clamp(q, ivec2(0), m), 0).rgb
       + wx.z * texelFetch(u_src, clamp(q + ivec2(1, 0), ivec2(0), m), 0).rgb + wx.w * texelFetch(u_src, clamp(q + ivec2(2, 0), ivec2(0), m), 0).rgb;
}
void main() {
  vec2 g = u_tileOrigin + gl_FragCoord.xy;
  vec2 x = g / u_fullSize * u_size - 0.5;
  vec2 b = floor(x);
  vec2 f = x - b;
  vec4 wx = crw(f.x);
  vec4 wy = crw(f.y);
  ivec2 m = ivec2(u_size) - 1;
  ivec2 q = ivec2(b);
  // (CP-11: unrolled, constant swizzles only: ANGLE / D3D11 emulates dynamic vector indexing (wx[i]) slowly)
  vec3 s = wy.x * crRow(q + ivec2(0, -1), wx, m) + wy.y * crRow(q, wx, m) + wy.z * crRow(q + ivec2(0, 1), wx, m) + wy.w * crRow(q + ivec2(0, 2), wx, m);
  o = vec4(clamp(s, 0.0, 1.0), 1.0);
}`;
