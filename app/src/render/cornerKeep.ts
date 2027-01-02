/**
 * Glue, ink and glitter lie on the card and are cut at its rectangle with a scissor. Where a corner of the card stands up its outline
 * lies inside that rectangle (sheet/sheet.ts liftedCorner), and what was drawn there would lie on the table. So the narrow strips along
 * the two sides of that corner are copied before such a draw, and afterwards everything outside the outline gets its copy back.
 * The same for all four sides of a torn card, and all round a card with a shape (there with what is see-through beside it).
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
uniform float u_air;          // 1: nothing stays where there was nothing either (glue over a hole burnt through); 2: the same over a table: u_gone is the hole, and what lies over it is higher than u_top
uniform sampler2D u_heights;
uniform float u_top;
uniform float u_part;         // 0: both at once, over an opaque picture; 1: takes away what was drawn; 2: puts back what was there
uniform sampler2D u_own;      // r = a strip's own torn line, mm (+ it stays): tape across a torn edge (build/ownTear.ts tapeTear)
uniform vec4 u_ownAt;         // its first texel's corner, canvas px, and 1 / its size, canvas px
uniform float u_ownOn;
${NOISE}
${CARD_SDF}
void main() {
  float sdf = u_ownOn > 0.5 ? texture(u_own, (v_px - u_ownAt.xy) * u_ownAt.zw).r : cardSdfAt(v_px, u_size, u_tool, true);
  float off = clamp(0.5 - sdf * u_outPxPerMm, 0.0, 1.0);
  if (u_burnt > 0.5) off *= 1.0 - texture(u_gone, v_px / u_size).a;
  if (u_air > 1.5 && texelFetch(u_heights, ivec2(gl_FragCoord.xy), 0).r < u_top) off = max(off, texture(u_gone, v_px / u_size).a);
  if (off <= 0.0 && (u_air < 0.5 || u_air > 1.5)) discard;
  vec4 was = texelFetch(u_kept, ivec2(gl_FragCoord.xy - u_at), 0);
  if (u_air > 0.5 && u_air < 1.5) off = max(off, 1.0 - clamp(was.a, 0.0, 1.0));
  o_color = u_part < 0.5 ? vec4(was.rgb, 1.0) * off : u_part < 1.5 ? vec4(0.0, 0.0, 0.0, off) : was * off;
}`;

/** CREASE_VS over a box of its own (canvas px x0, y0, x1, y1) instead of the card's rectangle: a strip's own line reaches beyond the card. */
export const OWN_KEEP_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform vec4 u_box;
out vec2 v_px;
void main() {
  v_px = mix(u_box.xy, u_box.zw, a_unit);
  gl_Position = vec4((u_view * vec3(v_px, 1.0)).xy, 0.0, 1.0);
}`;

/** The heights (target attachment 1) back beyond a strip's own line: what was taken away there throws no shadow and holds nothing up. */
export const OWN_KEEP_H_FS = /* glsl */ `${HEADER}
in vec2 v_px;
layout(location=1) out vec4 o_h;
uniform sampler2D u_keptH;
uniform vec2 u_at;
uniform sampler2D u_own;
uniform vec4 u_ownAt;
void main() {
  if (texture(u_own, (v_px - u_ownAt.xy) * u_ownAt.zw).r >= 0.0) discard;
  o_h = texelFetch(u_keptH, ivec2(gl_FragCoord.xy - u_at), 0);
}`;
/** Only some cards need them: rarePrograms.ts. */
export const OWN_KEEP = ['render-corner-keep-own', OWN_KEEP_VS, CORNER_KEEP_FS] as const, OWN_KEEP_H = ['render-own-keep-h', OWN_KEEP_VS, OWN_KEEP_H_FS] as const;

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

/** The part of `box` where the edge of a card with a shape is, or what lies beside it: null when `box` is all paper. */
export function besideShape(rings: readonly (readonly (readonly [number, number])[])[], box: Box4 | null, w: number, h: number, soft: number): Box4 | null {
  const b: Box4 = box ? [Math.max(-soft, box[0]), Math.max(-soft, box[1]), Math.min(w + soft, box[2]), Math.min(h + soft, box[3])] : [-soft, -soft, w + soft, h + soft];
  if (!(b[2] > b[0] && b[3] > b[1])) return null;
  if (!box) return b;
  // (the box around each stretch of the line is enough: a copy too many does no harm)
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [x0, y0] = r[j], [x1, y1] = r[i];
    if (Math.max(x0, x1) > b[0] - soft && Math.min(x0, x1) < b[2] + soft && Math.max(y0, y1) > b[1] - soft && Math.min(y0, y1) < b[3] + soft) return b;
  }
  // no line in it: all paper, or all beside the card
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [x0, y0] = r[j], [x1, y1] = r[i];
    if (y0 > cy !== y1 > cy && cx < x0 + ((cy - y0) / (y1 - y0)) * (x1 - x0)) inside = !inside;
  }
  return inside ? null : b;
}

/**
 * The dots (target px) whose middle lies on the card's rectangle: those a rectangle drawn there covers, and so those that get their copy
 * back. One more row, let in because the card's side runs through it, would keep whatever is drawn there.
 */
export function dotsOnCard(at: { cx0: number; cy0: number; scale: number; w: number; h: number }, w: number, h: number): Box4 {
  const first = (v: number, from: number, most: number): number => Math.min(most, Math.max(0, Math.ceil((v - from) * at.scale - 0.5)));
  return [first(0, at.cx0, at.w), first(0, at.cy0, at.h), first(w, at.cx0, at.w), first(h, at.cy0, at.h)];
}

/** How far (mm) inside the rectangle the edge of a straight card can lie: its tool, and the corner that stands up. */
export const straightInMm = (tool: number, corner: LiftedCorner | null): number => (TOOL_IN_MM[tool] ?? 0.8) + (corner?.inMm ?? 0);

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
  /** Nothing is around the card: what is put back is see-through. */
  open?: boolean;
  /** ...and nothing is under its burnt holes: what is drawn now goes from there too. */
  air?: boolean;
  /** ...or the table is: where the card burnt through (BurnCardPass.mask) and nothing glued lies over the hole (heights, mm, below `top`). */
  hole?: { gone: WebGLTexture; heights: WebGLTexture; top: number } | null;
  /** A strip's own line in place of the card's (tape across a torn edge): everything of `box` beyond it gets its copy back. */
  own?: OwnLineTex | null;
}

/** A line of a strip's own as a texture: r = mm, + where it stays; `at` = its first texel's corner (canvas px) and 1 / its size (canvas px). */
export interface OwnLineTex {
  tex: WebGLTexture;
  at: [number, number, number, number];
}

export class CornerKeep {
  private kept: { tex: WebGLTexture; w: number; h: number; format: number }[] = [];
  /** The heights under a strip's own line (keep with `own`). */
  private keptH: { tex: WebGLTexture; w: number; h: number; format: number }[] = [];

  constructor(private readonly kit: GLKit, private readonly float: boolean) {}

  /** Copies the strips (those that `box`, canvas px, reaches). -> gives them back; null: nothing to do. */
  keep(f: KeepFrame, box: Box4 | null): (() => void) | null {
    const { gl } = this.kit, format = this.float ? gl.RGBA16F : gl.RGBA8;
    const soft = 1.5 / f.scale;
    const shaped = f.tear?.tear.shaped ? f.tear.tear : null, part = shaped && besideShape(shaped.rings, box, ...f.size, soft);
    const strips = (f.own && box ? [box] : f.air || f.hole ? [box ?? [-soft, -soft, f.size[0] + soft, f.size[1] + soft] as Box4] : shaped ? (part ? [part] : []) : f.tear ? tornStrips(...f.size, f.pxPerMm, f.tear.tear.inMm + (f.corner?.inMm ?? 0), soft)
      : f.open ? tornStrips(...f.size, f.pxPerMm, straightInMm(f.tool, f.corner), soft) : f.corner ? cornerStrips(f.corner, ...f.size, f.pxPerMm, f.tool, soft) : [])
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
      if (f.own) {
        let q = this.keptH[i];
        if (!q || q.w < w || q.h < h || q.format !== format) {
          if (q) gl.deleteTexture(q.tex);
          const W = Math.max(w, q?.w ?? 0), H = Math.max(h, q?.h ?? 0);
          q = this.keptH[i] = { w: W, h: H, format, tex: this.kit.texture({ width: W, height: H, internalFormat: format, format: gl.RGBA, type: this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, filter: gl.NEAREST }) };
        }
        gl.readBuffer(gl.COLOR_ATTACHMENT1);
        gl.bindTexture(gl.TEXTURE_2D, q.tex);
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x0, y0, w, h);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
      }
    });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
    return () => {
      f.acc.bindDrawBuffers([true, false]);
      const p = f.own && box ? this.kit.program(...OWN_KEEP) : this.kit.program('render-corner-keep', CREASE_VS, CORNER_KEEP_FS);
      setTear(setCorner(p.use(), f.corner, f.pxPerMm), this.kit, f.tear, f.scale, f.dummy);
      p.tex('u_gone', f.hole?.gone ?? f.gone ?? f.dummy).f('u_burnt', f.gone && !f.hole ? 1 : 0).f('u_air', f.hole ? 2 : f.air ? 1 : 0);
      p.tex('u_heights', f.hole?.heights ?? f.dummy).f('u_top', f.hole?.top ?? 0);
      p.tex('u_own', f.own?.tex ?? f.dummy).f('u_ownAt', ...(f.own?.at ?? [0, 0, 1, 1])).f('u_ownOn', f.own ? 1 : 0);
      if (f.own && box) p.f('u_box', ...box);
      p.tex('u_noise', f.noise).mat3('u_view', f.view).f('u_size', ...f.size).f('u_pxPerMm', f.pxPerMm).f('u_outPxPerMm', f.pxPerMm * f.scale).i('u_tool', f.tool);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.SCISSOR_TEST);
      strips.forEach(([x0, y0, x1, y1], i) => {
        p.tex('u_kept', this.kept[i].tex).f('u_at', x0, y0);
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        if (shaped || f.open || f.own) {
          gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
          p.f('u_part', 1);
          this.kit.drawQuad();
          gl.blendFunc(gl.ONE, gl.ONE);
          p.f('u_part', 2);
          this.kit.drawQuad();
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          p.f('u_part', 0);
          this.kit.drawQuad();
        }
      });
      gl.disable(gl.SCISSOR_TEST);
      if (f.own && box) {
        // (and the heights: beyond the line there is no tape to throw a shadow)
        f.acc.bindDrawBuffers([false, true]);
        const h = this.kit.program(...OWN_KEEP_H).use();
        h.mat3('u_view', f.view).f('u_box', ...box!).tex('u_own', f.own.tex).f('u_ownAt', ...f.own.at);
        gl.disable(gl.BLEND);
        gl.enable(gl.SCISSOR_TEST);
        strips.forEach(([x0, y0, x1, y1], i) => {
          h.tex('u_keptH', this.keptH[i].tex).f('u_at', x0, y0);
          gl.scissor(x0, y0, x1 - x0, y1 - y0);
          this.kit.drawQuad();
        });
        gl.disable(gl.SCISSOR_TEST);
        gl.enable(gl.BLEND);
        f.acc.bindDrawBuffers([true, false]);
      }
    };
  }

  rest(): void {
    for (const k of [...this.kept, ...this.keptH]) this.kit.gl.deleteTexture(k.tex);
    this.kept = [];
    this.keptH = [];
  }
}
