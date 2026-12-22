/**
 * Peel marks over the card (render/peelBake.ts, render/peelDraw.ts). The frame holds display (sRGB) values, where a
 * change of the surface colour under the same light is a plain ratio: lit * (new colour / card colour).
 * Pass 0 is drawn as a multiply (torn pulp towards the paper's inside, adhesive stain, relief shading),
 * pass 1 is added (the light the dried adhesive and the crumbs give back).
 */
import { HEADER } from './common';

export const PEEL_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;   // canvas px -> clip
uniform vec2 u_size;   // card canvas px
out vec2 v_uv;
void main() {
  v_uv = a_unit;
  gl_Position = vec4((u_view * vec3(a_unit * u_size, 1.0)).xy, 0.0, 1.0);
}`;

export const PEEL_FS = /* glsl */ `${HEADER}
in vec2 v_uv;
layout(location=0) out vec4 o_color;
uniform sampler2D u_peel;     // R torn pulp, G stain, B height (0.502 = flat), A gloss
uniform sampler2D u_image;    // the card's picture, when it has one
uniform float u_hasImage;
uniform vec4 u_imgMap;        // card px -> picture uv: (px - xy) * zw
uniform vec2 u_size;          // card canvas px
uniform vec2 u_sizeMm;
uniform vec3 u_base;          // card colour (sRGB)
uniform vec4 u_core;          // rgb: the white core; w = 1 if the paper is dyed through (then it tears to its own colour)
uniform vec3 u_light;         // unit vector towards the key light, card axes
uniform float u_add;          // 0: the multiply pass, 1: the added light
void main() {
  vec4 m = texture(u_peel, v_uv);
  vec2 texel = 1.0 / vec2(textureSize(u_peel, 0));
  vec2 st = max(texel, fwidth(v_uv));
  vec2 grad = vec2(
    texture(u_peel, v_uv + vec2(st.x, 0.0)).b - texture(u_peel, v_uv - vec2(st.x, 0.0)).b,
    texture(u_peel, v_uv + vec2(0.0, st.y)).b - texture(u_peel, v_uv - vec2(0.0, st.y)).b
  ) * (255.0 / 127.0 * 0.4) / (2.0 * st * u_sizeMm);              // mm per mm
  float slope = -dot(grad, u_light.xy) / max(u_light.z, 0.35);    // > 0: faces the light
  vec3 base = u_base;
  if (u_hasImage > 0.5) base = texture(u_image, (v_uv * u_size - u_imgMap.xy) * u_imgMap.zw).rgb;
  float lum = dot(base, vec3(0.299, 0.587, 0.114));
  // torn paper is matte and scatters: even the same pulp reads paler than the pressed surface
  vec3 inside = u_core.w > 0.5 ? mix(base, vec3(1.0, 0.98, 0.94), 0.24) : mix(u_core.rgb, vec3(1.0), 0.3);
  if (u_add < 0.5) {
    // (a dark card can't be multiplied up from nothing: the ratio is taken against at least 0.08)
    vec3 mul = mix(vec3(1.0), inside / max(base, vec3(0.08)), m.r);
    mul *= mix(vec3(1.0), vec3(0.78, 0.66, 0.43), m.g);           // warm, blue drops most (stamp ghosts)
    mul *= 1.0 + clamp(slope * 0.55, -0.22, 0.2);
    o_color = vec4(mul, 1.0);
  } else {
    // on dark paper the dried film is a light haze; the glint sits on the slopes facing the light
    float dark = (1.0 - lum) * (1.0 - lum);
    float haze = m.g * (0.02 + 0.24 * dark) + m.a * (0.02 + 0.07 * dark);
    float glint = m.a * smoothstep(0.08, 0.6, slope) * 0.22;
    o_color = vec4(vec3(haze + glint), 0.0);
  }
}`;
