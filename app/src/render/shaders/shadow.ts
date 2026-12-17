/**
 * Height-aware soft shadow of one piece onto everything drawn so far (multiplicative). OWNER: renderer agent.
 *
 * For each receiver pixel p (height hr from the height buffer) the caster point is
 * q = p + L.xy/L.z * (hc - hr): the piece coverage around q, blurred by a penumbra that grows with
 * the height difference, gives the shadow. Lifted parts (fields.A) cast from higher up.
 * A tight contact shadow / ambient occlusion hugs the outline.
 */
import { HEADER } from './common';

export const SHADOW_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform mat3 u_piece;
uniform vec2 u_quadMin;
uniform vec2 u_quadMax;
out vec2 v_canvas;
void main() {
  vec2 t = mix(u_quadMin, u_quadMax, a_unit);
  vec3 c = u_piece * vec3(t, 1.0);
  v_canvas = c.xy;
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;

export const SHADOW_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_cov;      // RG8 mipmapped: R coverage, G lift
uniform sampler2D u_height;   // height buffer (mm), read copy
uniform vec2 u_targetSize;
uniform mat3 u_toTex;         // canvas px -> piece texel
uniform vec2 u_texSize;
uniform float u_pieceScale;   // canvas px per texel
uniform float u_pxPerMm;
uniform float u_casterH;      // mm, top of the (unlifted) piece
uniform float u_liftMm;
uniform vec3 u_L;
uniform float u_soft;         // 0..1 light softness
uniform float u_strength;     // style shadow strength * (1 - translucency)
uniform float u_softMul;      // style shadow softness
uniform vec3 u_tint;          // per-channel fraction of light removed by full shadow
uniform float u_aoStrength;

uniform vec3 u_clip;          // card w, h (canvas px), on: overhangs are trimmed flush with the card
uniform float u_covPad;       // empty border (texels) around the piece rect in u_cov
uniform float u_maxLod;       // keeps mip blocks inside the empty border
vec2 covUv(vec2 t) { return (t + u_covPad) / (u_texSize + 2.0 * u_covPad); }
float covTap(vec2 t, float lod) {
  vec2 uv = covUv(t);
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return textureLod(u_cov, uv, lod).r * inside.x * inside.y;
}
/**
 * Disc-filtered coverage around canvasP (radius in canvas px): 12-tap golden-angle spiral plus
 * the centre, sampled from the mip level whose (bilinear) footprint matches the tap spacing,
 * so the kernel is smooth (no ghost copies of the outline in wide penumbrae).
 */
float covAt(vec2 canvasP, float radiusPx) {
  vec2 t = (u_toTex * vec3(canvasP, 1.0)).xy;
  float rT = max(radiusPx / u_pieceScale, 0.35);
  float lod = clamp(log2(rT * 0.5), 0.0, u_maxLod);
  float r = rT * 1.05;
  float s = covTap(t, lod);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = r * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323;
    s += covTap(t + rr * vec2(cos(a), sin(a)), lod);
  }
  return s / 13.0;
}
float liftAt(vec2 canvasP) {
  vec2 t = (u_toTex * vec3(canvasP, 1.0)).xy;
  return textureLod(u_cov, covUv(t), 2.0).g;
}

void main() {
  vec4 hb = texture(u_height, gl_FragCoord.xy / u_targetSize);
  float hr = hb.r / max(hb.a, 1e-3);
  float dh = u_casterH - hr;
  if (dh <= 0.005) discard;
  vec2 dir = u_L.xy / max(u_L.z, 0.12);
  vec2 q = v_canvas + dir * dh * u_pxPerMm;
  float lift = u_liftMm > 0.0 ? liftAt(q) * u_liftMm : 0.0;
  float dh2 = dh + lift;
  q = v_canvas + dir * dh2 * u_pxPerMm;
  float pen = (0.12 + dh2 * mix(0.06, 0.32, u_soft) * u_softMul) * u_pxPerMm;
  float s = covAt(q, pen);
  if (u_clip.z > 0.5) {
    vec2 bd = abs(q - u_clip.xy * 0.5) - u_clip.xy * 0.5;
    s *= 1.0 - smoothstep(-pen, pen, max(bd.x, bd.y));
  }
  // long shadows get filled in by ambient/bounce light
  float str = u_strength * mix(1.0, 0.62, 1.0 - exp(-dh2 / 14.0));
  // contact shadow + ambient occlusion around the outline
  float aoR = (0.12 + dh * 0.45) * u_pxPerMm;
  float ao = covAt(v_canvas, aoR) * (1.0 - exp(-dh / 0.35)) * u_aoStrength;
  if (u_clip.z > 0.5) {
    vec2 bd = abs(v_canvas - u_clip.xy * 0.5) - u_clip.xy * 0.5;
    ao *= 1.0 - step(0.0, max(bd.x, bd.y));
  }
  vec3 f = vec3(1.0) - u_tint * (s * str);
  f *= 1.0 - ao * mix(0.32, 0.22, 1.0 - exp(-dh / 6.0));
  f = clamp(f, 0.0, 1.0);
  if (min(f.r, min(f.g, f.b)) > 0.999) discard;
  o = vec4(pow(f, vec3(1.0 / 2.2)), 1.0);
}`;
