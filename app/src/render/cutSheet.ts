/**
 * A picture with nothing around the card, of a card that does not fill its rectangle: it has a shape, or pieces stick out of it
 * (model/captureLayout.ts, surround 'cut'). The scene is painted over nothing, so its alpha says where there is paper. That is taken off
 * before the camera looks at it (its looks need a full picture) and put back into what comes out: a file is see-through beside the card,
 * and on screen the card lies on the desk with its own shadow.
 *
 * Nothing here runs, compiles or allocates for a card that is simply its rectangle.
 */
import type { GLKit, RenderTarget } from './glkit';
import { HEADER } from './shaders/common';
import type { DeskLight } from './shaders/desk';
import { FULLSCREEN_VS } from './shaders/finish';

/** Splits the painted picture: how much paper there is, or its colour alone. */
const SPLIT_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_pic;
uniform vec3 u_none;         // the colour where there is nothing (seen by nobody, but a camera blurs it in at the very edge)
uniform float u_what;        // 0 how much, 1 the colour
void main() {
  vec4 c = texelFetch(u_pic, ivec2(gl_FragCoord.xy), 0);
  float a = clamp(c.a, 0.0, 1.0);
  o = u_what < 0.5 ? vec4(a) : vec4(a > 0.002 ? c.rgb / max(c.a, 0.002) : u_none, 1.0);
}`;

const COVER_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_cover;
void main() { o = vec4(texelFetch(u_cover, ivec2(gl_FragCoord.xy), 0).r); }`;

/** How far (mm) from the paper the desk is still darker. */
const FAR_MM = 14;

/** The picture over the desk that is drawn there in full, with the shadow of its own outline (the look of shaders/desk.ts deskShadow). */
const DESK_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_tex;     // colour, coverage; with smaller copies
uniform vec2 u_vp, u_pan;    // device px; css px
uniform float u_zoom, u_dpr, u_pxPerMm;
uniform vec4 u_to;           // device px (y down) -> texels: (dev - xy) * zw
uniform float u_perMm;       // texels per mm
uniform vec2 u_last;         // the last texel of the picture
uniform vec4 u_frame;        // the whole picture on the card, mm
uniform float u_exact, u_mips;
uniform vec3 u_light;        // towards the lamp
uniform vec2 u_share;        // how much of the desk's light comes from the lamp, and from everywhere
uniform float u_shade;
vec2 size;
/** Coverage at texel g; beyond the picture there is no paper, even where the card reaches its very edge. */
float at(vec2 g, float lod) {
  vec2 end = u_last + 1.0, in_ = clamp(0.5 + min(g, end - g) / exp2(lod), 0.0, 1.0);
  return textureLod(u_tex, clamp(g, vec2(0.0), end) / size, lod).a * in_.x * in_.y;
}
/** Coverage around texel g, over a disc of r mm. */
float disc(vec2 g, float r) {
  float R = r * u_perMm, lod = max(0.0, log2(max(R, 1.0) * 0.55)), sum = at(g, lod);
  for (int i = 0; i < 12; i++) {
    float t = 2.39996 * float(i), k = sqrt((float(i) + 0.5) / 12.0);
    sum += at(g + R * k * vec2(cos(t), sin(t)), lod);
  }
  return sum / 13.0;
}
void main() {
  size = vec2(textureSize(u_tex, 0));
  vec2 dev = vec2(gl_FragCoord.x, u_vp.y - gl_FragCoord.y);
  vec2 p = (dev / u_dpr - u_pan) / u_zoom / u_pxPerMm;
  vec2 far = max(u_frame.xy - p, p - u_frame.zw);
  float off = max(far.x, far.y), pix = 1.0 / (u_zoom * u_dpr * u_pxPerMm);
  if (off > ${FAR_MM}.0) discard;
  vec2 g = (dev - u_to.xy) * u_to.zw;
  vec4 c = vec4(0.0);
  if (off < pix) {
    c = u_mips > 0.5 ? textureGrad(u_tex, g / size, vec2(u_to.z / size.x, 0.0), vec2(0.0, u_to.w / size.y))
      : u_exact > 0.5 ? texelFetch(u_tex, clamp(ivec2(floor(g)), ivec2(0), ivec2(u_last)), 0) : textureLod(u_tex, g / size, 0.0);
    c.a *= clamp(0.5 - off / pix, 0.0, 1.0);
  }
  float dim = 1.0;
  if (c.a < 1.0 && u_shade > 0.0) {
    vec2 slope = u_light.xy / max(u_light.z, 0.2);
    vec2 fall = g + slope * 1.2 * u_perMm;
    float contact = 0.45 * min(1.0, 2.0 * disc(g, max(0.55, 1.4 * pix)));
    float direct = disc(fall, max(0.18, 0.65 * pix)) + contact + 0.22 * min(1.0, 2.0 * disc(fall, 5.0));
    float all = 0.3 * min(1.0, 2.0 * disc(g, max(3.0, 1.4 * pix))) + 0.5 * contact;
    float left = u_share.x * (1.0 - min(direct, 1.0)) + u_share.y * (1.0 - 0.75 * min(all, 1.0));
    dim = mix(1.0, pow(left, 1.0 / 2.2), u_shade);
  }
  o = vec4(c.rgb * c.a, 1.0 - (1.0 - c.a) * dim);
}`;

export interface OnDesk {
  tex: WebGLTexture;
  mips: boolean;
  exact: boolean;
  vp: [number, number];
  view: { panX: number; panY: number; zoom: number; dpr: number };
  pxPerMm: number;
  /** Device px -> texels, (dev - xy) * zw. */
  to: [number, number, number, number];
  perMm: number;
  last: [number, number];
  /** Canvas px. */
  frame: readonly number[];
  light: DeskLight;
  shade: number;
}

export class CutSheet {
  constructor(private readonly kit: GLKit) {}

  static soon = (kit: GLKit): Promise<unknown> =>
    Promise.all([kit.programAsync('cut-split', FULLSCREEN_VS, SPLIT_FS), kit.programAsync('cut-cover', FULLSCREEN_VS, COVER_FS), kit.programAsync('cut-desk', FULLSCREEN_VS, DESK_FS)]);

  private plain(): void {
    const { gl } = this.kit;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
  }

  /** `copy` holds what is in `acc`: `acc` gets its colour as if the paper went on for ever, `cover` where it ends. `only`: in that box
   *  alone (a part drawn again, Renderer.patchScene; the rest was split before). */
  split(acc: RenderTarget, copy: RenderTarget, had: RenderTarget | undefined, none: readonly number[], only?: readonly [number, number, number, number]): RenderTarget {
    const { gl } = this.kit;
    const cover = had ?? this.kit.target(acc.width, acc.height, [{ internalFormat: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE }]);
    this.plain();
    if (only) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(only[0], only[1], only[2] - only[0], only[3] - only[1]);
    }
    const p = this.kit.program('cut-split', FULLSCREEN_VS, SPLIT_FS).use().tex('u_pic', copy.textures[0]).f('u_none', none[0], none[1], none[2]);
    cover.bind();
    p.f('u_what', 0);
    this.kit.drawQuad();
    acc.bindDrawBuffers([true, false]);
    p.f('u_what', 1);
    this.kit.drawQuad();
    if (only) gl.disable(gl.SCISSOR_TEST);
    return cover;
  }

  /** After the camera: the picture ends where the paper does. */
  end(out: RenderTarget, cover: RenderTarget): void {
    const { gl } = this.kit;
    this.plain();
    out.bind();
    gl.colorMask(false, false, false, true);
    this.kit.program('cut-cover', FULLSCREEN_VS, COVER_FS).use().tex('u_cover', cover.textures[0]);
    this.kit.drawQuad();
    gl.colorMask(true, true, true, true);
  }

  /** On screen, premultiplied, over the desk. */
  onDesk(o: OnDesk): void {
    const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const direct = lum(o.light.col) * o.light.dir[2], amb = lum(o.light.amb), all = direct + amb || 1, mm = 1 / o.pxPerMm;
    this.kit.program('cut-desk', FULLSCREEN_VS, DESK_FS).use()
      .tex('u_tex', o.tex).f('u_vp', ...o.vp).f('u_pan', o.view.panX, o.view.panY).f('u_zoom', o.view.zoom).f('u_dpr', o.view.dpr).f('u_pxPerMm', o.pxPerMm)
      .f('u_to', ...o.to).f('u_perMm', o.perMm).f('u_last', ...o.last).f('u_frame', o.frame[0] * mm, o.frame[1] * mm, o.frame[2] * mm, o.frame[3] * mm)
      .f('u_mips', o.mips ? 1 : 0).f('u_exact', o.exact ? 1 : 0)
      .f('u_light', ...(o.light.dir as [number, number, number])).f('u_share', direct / all, amb / all).f('u_shade', o.shade);
    this.kit.drawQuad();
  }
}
