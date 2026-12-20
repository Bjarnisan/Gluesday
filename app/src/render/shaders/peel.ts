/** Peel marks over the card (render/peelBake.ts): a multiply of the drawn card by the baked colour factor. */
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
uniform sampler2D u_peel;  // RGB = factor * 128 / 255 (neutral 128)
void main() {
  o_color = vec4(texture(u_peel, v_uv).rgb * (255.0 / 128.0), 1.0);
}`;
