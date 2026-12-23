/**
 * Glue, ink and glitter lie on the card and are cut at its rectangle with a scissor. Where a corner of the card stands up its outline
 * lies inside that rectangle (sheet/sheet.ts liftedCorner), and what was drawn there would lie on the table. So the narrow strips along
 * the two sides of that corner are copied before such a draw, and afterwards everything outside the outline gets its copy back.
 * The same for all four sides of a torn card.
 */
import type { LiftedCorner } from '../sheet/sheet';
import { setTear, type CardTearOn } from './cardTearTex';
import type { GLKit, RenderTarget } from './glkit';
import { HEADER, NOISE } from './shaders/common';
import { CREASE_VS } from './shaders/crease';
import { CARD_SDF } from './shaders/piece';
import { setCorner } from './sheetDraw';

/** Canvas px box: x0, y0, x1, y1. */
export type Box4 = [number, number, number, number];

export const CORNER_KEEP_FS = /* glsl */ `${HEADER}
in vec2 v_px;
layout(location=0) out vec4 o_color;
uniform sampler2D u_kept;
uniform vec2 u_at;            // the copy's first texel, target px
uniform vec2 u_size;          // card, canvas px
uniform float u_pxPerMm;
uniform float u_outPxPerMm;
uniform int u_tool;
uniform sampler2D u_gone;     // a = burnt away: there is no edge to put anything back beside
uniform float u_burnt;
${NOISE}
${CARD_SDF}
void main() {
  float off = clamp(0.5 - cardSdfAt(v_px, u_size, u_tool, true) * u_outPxPerMm, 0.0, 1.0);
  if (u_burnt > 0.5) off *= 1.0 - texture(u_gone, v_px / u_size).a;
  if (off <= 0.0) discard;
  o_color = vec4(texelFetch(u_kept, ivec2(gl_FragCoord.xy - u_at), 0).rgb, 1.0) * off;
}`;

/** How far (mm) a cut edge of each tool can lie inside the rectangle (shaders/piece.ts cardDisp). */
const TOOL_IN_MM: Record<number, number> = { 1: 0.05, 3: 3.7, 4: 0, 5: 1.5, 6: 1.5, 7: 0.05, 8: 0 };

/** The two strips a lifted corner leaves bare, canvas px. */
export function cornerStrips(c: LiftedCorner, w: number, h: number, pxPerMm: number, tool: number, soft: number): Box4[] {
  const d = (c.inMm + (TOOL_IN_MM[tool] ?? 0.8)) * pxPerMm + soft, run = c.run * pxPerMm;
  const right = c.x > 0, low = c.y > 0;
  return [
    [right ? w - d : 0, low ? h - run : 0, right ? w : d, low ? h : run],
    [right ? w - run : 0, low ? h - d : 0, right ? w : run, low ? h : d],
  ];
}

/** All of the rim that a torn outline (at most `inMm` inside the rectangle) leaves bare. */
export function tornStrips(w: number, h: number, pxPerMm: number, inMm: number, soft: number): Box4[] {
  const d = Math.min(inMm * pxPerMm + soft, w / 2, h / 2);
  return [[0, 0, w, d], [0, h - d, w, h], [0, d, d, h - d], [w - d, d, w, h - d]];
}

export interface KeepFrame {
  acc: RenderTarget;
  /** Canvas px of the target's first px, and target px per canvas px. */
  x0: number;
  y0: number;
  scale: number;
  view: Float32Array;
  noise: WebGLTexture;
  corner: LiftedCorner | null;
  tear: CardTearOn | null;
  /** A 1x1 texture to bind where there is no tear. */
  dummy: WebGLTexture;
  /** Where fire takes the card away between the copy and its return (BurnCardPass.mask). */
  gone?: WebGLTexture | null;
  size: [number, number];
  pxPerMm: number;
  tool: number;
}

export class CornerKeep {
  private kept: { tex: WebGLTexture; w: number; h: number; format: number }[] = [];

  constructor(private readonly kit: GLKit, private readonly float: boolean) {}

  /** Copies the strips (those that `box`, canvas px, reaches). -> gives them back; null: nothing to do. */
  keep(f: KeepFrame, box: Box4 | null): (() => void) | null {
    const { gl } = this.kit, format = this.float ? gl.RGBA16F : gl.RGBA8;
    const soft = 1.5 / f.scale;
    const strips = (f.tear ? tornStrips(...f.size, f.pxPerMm, f.tear.tear.inMm + (f.corner?.inMm ?? 0), soft) : f.corner ? cornerStrips(f.corner, ...f.size, f.pxPerMm, f.tool, soft) : [])
      .filter((s) => !box || (box[0] < s[2] && s[0] < box[2] && box[1] < s[3] && s[1] < box[3]))
      .map(([x0, y0, x1, y1]): Box4 => [
        Math.max(0, Math.floor((x0 - f.x0) * f.scale)), Math.max(0, Math.floor((y0 - f.y0) * f.scale)),
        Math.min(f.acc.width, Math.ceil((x1 - f.x0) * f.scale)), Math.min(f.acc.height, Math.ceil((y1 - f.y0) * f.scale)),
      ])
      .filter(([x0, y0, x1, y1]) => x1 > x0 && y1 > y0);
    if (!strips.length) return null;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    strips.forEach(([x0, y0, x1, y1], i) => {
      const w = x1 - x0, h = y1 - y0;
      let k = this.kept[i];
      if (!k || k.w < w || k.h < h || k.format !== format) {
        if (k) gl.deleteTexture(k.tex);
        const W = Math.max(w, k?.w ?? 0), H = Math.max(h, k?.h ?? 0);
        k = this.kept[i] = { w: W, h: H, format, tex: this.kit.texture({ width: W, height: H, internalFormat: format, format: gl.RGBA, type: this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, filter: gl.NEAREST }) };
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, k.tex);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x0, y0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, null);
    });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
    return () => {
      f.acc.bindDrawBuffers([true, false]);
      const p = this.kit.program('render-corner-keep', CREASE_VS, CORNER_KEEP_FS);
      setTear(setCorner(p.use(), f.corner, f.pxPerMm), this.kit, f.tear, f.scale, f.dummy);
      p.tex('u_gone', f.gone ?? f.dummy).f('u_burnt', f.gone ? 1 : 0);
      p.tex('u_noise', f.noise).mat3('u_view', f.view).f('u_size', ...f.size).f('u_pxPerMm', f.pxPerMm).f('u_outPxPerMm', f.pxPerMm * f.scale).i('u_tool', f.tool);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.SCISSOR_TEST);
      strips.forEach(([x0, y0, x1, y1], i) => {
        p.tex('u_kept', this.kept[i].tex).f('u_at', x0, y0);
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        this.kit.drawQuad();
      });
      gl.disable(gl.SCISSOR_TEST);
    };
  }

  rest(): void {
    for (const k of this.kept) this.kit.gl.deleteTexture(k.tex);
    this.kept = [];
  }
}
