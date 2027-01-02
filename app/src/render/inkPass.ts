/**
 * Draws an ink piece (handwriting) over what is already in the accumulation target, in its own small program:
 * felt-tip multiplies (it soaks in), crayon / pencil / paint lie on top and are lit from their mark map, so
 * the wax shine moves with the lamp.
 */
import { DENT } from '../build/marks/dent';
import type { BuiltPiece } from '../build/types';
import type { LightInfo } from './contracts';
import type { GLKit } from './glkit';
import { HEADER } from './shaders/common';
import { PIECE_VS } from './shaders/piece';

/** How much of the light on a card comes from the lamp; the rest is the room's and knows no side. */
const LAMP_SHARE = 0.45;

const INK_FS = /* glsl */ `${HEADER}
#define LAMP_SHARE ${LAMP_SHARE.toFixed(2)}
in vec2 v_tex;
out vec4 o;
uniform sampler2D u_ink;
uniform sampler2D u_map;
uniform vec2 u_texSize;
uniform vec3 u_light;     // towards the lamp, in texel axes
uniform float u_pxPerMm, u_opacity, u_multiply, u_gloss;
uniform float u_dent;     // mm of a whole channel: the pen pressed its sheet (build/marks/dent.ts); 0 = it did not
// What the light does in the groove of a pen: nothing where it falls from above, a dark and a bright side where it comes from the side.
// (the picture is kept in sRGB; a part of the light is the room's, which comes from everywhere)
float dentShade(vec2 uv, vec2 e) {
  // (a height in two bytes: whole steps, and a step in 255)
  vec2 g = vec2(dot(texture(u_map, uv + vec2(e.x, 0.0)).ba - texture(u_map, uv - vec2(e.x, 0.0)).ba, vec2(1.0, 1.0 / 255.0)),
                dot(texture(u_map, uv + vec2(0.0, e.y)).ba - texture(u_map, uv - vec2(0.0, e.y)).ba, vec2(1.0, 1.0 / 255.0))) * (0.5 * u_pxPerMm * u_dent);
  float lit = max(dot(normalize(vec3(-g, 1.0)), u_light), 0.0) / max(u_light.z, 0.2);
  return pow(clamp(1.0 + (lit - 1.0) * LAMP_SHARE, 0.2, 2.2), 1.0 / 2.2);
}
void main() {
  vec2 uv = v_tex / u_texSize;
  vec4 ink = texture(u_ink, uv);
  vec2 e = 1.0 / u_texSize;
  float dent = u_dent > 0.0 ? dentShade(uv, e) : 1.0;
  if (u_multiply > 0.5) {
    o = vec4(mix(vec3(1.0), ink.rgb, u_opacity) * dent, 1.0);
    return;
  }
  vec4 m = texture(u_map, uv);
  if (ink.a < 0.004 && abs(dent - 1.0) < 0.002 && u_gloss * m.g < 0.02) discard;
  // map 1.0 = thickness 1.5 of a unit about 0.11 mm high, lit as if 0.26 mm
  vec2 g = vec2(texture(u_map, uv + vec2(e.x, 0.0)).r - texture(u_map, uv - vec2(e.x, 0.0)).r,
                texture(u_map, uv + vec2(0.0, e.y)).r - texture(u_map, uv - vec2(0.0, e.y)).r) * (1.5 * 0.26 * 0.5 * u_pxPerMm); // (exaggerated: wax this thin would hardly show)
  vec3 n = normalize(vec3(-g, 1.0));
  float diff = max(dot(n, u_light), 0.0) / max(u_light.z, 0.2);
  float shade = clamp(1.0 + (diff - 1.0) * 0.6, 0.66, 1.36);
  vec3 h = normalize(u_light + vec3(0.0, 0.0, 1.0));
  float spec = m.g * pow(max(dot(n, h), 0.0), 22.0) * 0.3;
  o = vec4(ink.rgb * shade + spec * mix(ink.a, 1.0, u_gloss), ink.a) * u_opacity;
  // (the groove shades the line and the bare paper in and beside it alike)
  if (u_dent > 0.0) o = vec4(o.rgb * dent, 1.0 - (1.0 - o.a) * dent);
}`;
/** Only some cards need it: render/rarePrograms.ts. */
export const INK = ['render-ink', PIECE_VS, INK_FS] as const;

interface Tex {
  ink: WebGLTexture;
  map: WebGLTexture;
}

export class InkPass {
  private tex = new Map<string, Tex>();

  constructor(private kit: GLKit) {}

  private textures(piece: BuiltPiece): Tex {
    const gl = this.kit.gl;
    let t = this.tex.get(piece.version);
    if (t) this.tex.delete(piece.version);
    else {
      const make = (data: Uint8ClampedArray) =>
        this.kit.texture({ width: piece.width, height: piece.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), filter: gl.LINEAR });
      t = { ink: make(piece.albedo.data), map: make(piece.ink!.map) };
      // a text is one texture pair, a drawing one per stroke: drop the ones not drawn lately
      for (const [k, old] of this.tex) {
        if (this.tex.size < 600) break;
        gl.deleteTexture(old.ink);
        gl.deleteTexture(old.map);
        this.tex.delete(k);
      }
    }
    this.tex.set(piece.version, t);
    return t;
  }

  /** `m`: texel -> canvas px (as render-piece's u_piece). Leaves premultiplied "over" blending behind. */
  draw(piece: BuiltPiece, m: ArrayLike<number> & Float32Array, view: Float32Array, light: LightInfo, pxPerMm: number, opacity: number): void {
    const gl = this.kit.gl;
    const t = this.textures(piece);
    const p = this.kit.program(...INK);
    const sx = Math.hypot(m[0], m[1]) || 1, sy = Math.hypot(m[3], m[4]) || 1;
    const [lx, ly, lz] = light.dir;
    const multiply = piece.ink!.multiply;
    if (multiply) gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.use()
      .tex('u_ink', t.ink)
      .tex('u_map', t.map)
      .mat3('u_view', view)
      .mat3('u_piece', m)
      .f('u_texSize', piece.width, piece.height)
      .f('u_quadMin', 0, 0)
      .f('u_quadMax', piece.width, piece.height)
      .f('u_light', (lx * m[0] + ly * m[1]) / sx, (lx * m[3] + ly * m[4]) / sy, lz)
      .f('u_pxPerMm', pxPerMm / sx)
      .f('u_opacity', opacity)
      .f('u_multiply', multiply ? 1 : 0)
      .f('u_dent', piece.ink!.dent ? 255 * DENT.mm : 0)
      .f('u_gloss', piece.ink!.gloss ? 1 : 0);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}
