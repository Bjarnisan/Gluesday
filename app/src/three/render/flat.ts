/**
 * What has no shape of its own in 3D, as a flat picture (scene3d Decal 'flat'): the standard renderer draws the layer ALONE on a white and
 * on a black card, and both cards empty. The four pictures give its colour (the lamps divided out) and how much is seen through it, so
 * mixed that it looks the same on a card of this colour; that film then lies on the paper and is lit in 3D. Whatever the standard renderer can draw therefore shows in 3D too.
 *
 * What stays baked in: the relief shading and the shadow the thing throws on the card.
 */
import type { RenderInput, RenderLayer } from '../../render/contracts';
import type { GLKit } from '../../render/glkit';
import type { Frame, Region } from '../../render/Renderer';
import { getPaperType } from '../../model/papers';
import type { Scene3D, Sheet3D } from '../scene3d';
import type { Decal3D } from './decals';
import { cardLinear, SRGB_MIX, toSrgb } from './mixing';

/** Painted resolutions (px per mm) and the longest side: four whole scenes are drawn for one picture. */
const LEVELS = [6, 12, 16];
const MAX_SIDE = 2048;

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/** On the white card w = a own + (1 - a) W, on the black one with B (sRGB, as the app mixes); W, B = the empty cards. Stored premultiplied, linear. */
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_black;
uniform sampler2D u_white;
uniform sampler2D u_noneB;
uniform sampler2D u_noneW;
uniform float u_split;
uniform vec3 u_card;
layout(location=0) out vec4 o;
${SRGB_MIX}
vec3 at(sampler2D s) { return max(texelFetch(s, ivec2(gl_FragCoord.xy), 0).rgb, vec3(0.0)); }
void main() {
  vec3 b = at(u_black), w = at(u_white), B = at(u_noneB), W = at(u_noneW);
  vec3 t = clamp((w - b) / max(W - B, vec3(0.05)), 0.0, 1.0);
  float a = 1.0 - min(t.r, min(t.g, t.b));
  if (a < 0.004) { o = vec4(0.0); return; }
  vec3 own = clamp((w - (1.0 - a) * W) / a, vec3(0.0), vec3(1.2));
  vec4 c = gmOver(own, u_card * W, a);
  o = vec4(c.rgb / max(gmLin(W), vec3(0.05)) * c.a, u_split > 0.5 ? 1.0 - sqrt(1.0 - c.a) : c.a);
}`;

export class FlatPainter {
  private made = new Map<string, Decal3D & { fbo: WebGLFramebuffer }>();
  private ids = new WeakMap<object, number>();
  private n = 0;

  /** `draw`: the standard renderer's scene passes into a new frame; `free` gives the frame back. */
  constructor(private kit: GLKit, private draw: (input: RenderInput, reg: Region) => Frame, private free: (f: Frame) => void) {}

  private id(o: object | null | undefined): number {
    if (!o) return 0;
    let v = this.ids.get(o);
    if (!v) this.ids.set(o, (v = ++this.n));
    return v;
  }

  /** Paints what changed and adds the films to `out`, by sheet id. */
  sync(scene: Scene3D, input: RenderInput, pxPerMm: number, out: Map<string, Decal3D>): void {
    const seen = new Set<string>();
    const { project } = input;
    // (while the full piece program compiles, Renderer.pieceFor draws without its features: such a picture is made again after)
    const complete = this.kit.isReady('render-piece-full');
    for (const s of scene.sheets) {
      const d = s.material.decal;
      if (d?.what !== 'flat') continue;
      const rl = input.layers.find((l) => l.layer.id === s.layerId);
      if (!rl) continue;
      const side = Math.max(d.rect[2] - d.rect[0], d.rect[3] - d.rect[1]);
      const ppm = Math.min(LEVELS.find((l) => l >= pxPerMm * 0.9) ?? LEVELS[LEVELS.length - 1], MAX_SIDE / side);
      const key = ['flat', this.id(rl.layer), this.id(rl.built), Array.from(rl.layerMatrix).join(), d.rect.join(), ppm, s.castsShadow, project.background.color, this.id(input.backgroundImage), this.id(project.lighting), this.id(input.style), project.background.paper.type, complete].join('|');
      let e = this.made.get(s.id);
      if (!e || e.key !== key) {
        if (e) this.drop(e);
        e = { ...this.paint(s, rl, input, ppm), key };
        this.made.set(s.id, e);
      }
      seen.add(s.id);
      out.set(s.id, e);
    }
    for (const [id, e] of this.made)
      if (!seen.has(id)) {
        this.drop(e);
        this.made.delete(id);
      }
  }

  private paint(s: Sheet3D, rl: RenderLayer, input: RenderInput, ppm: number): Omit<Decal3D & { fbo: WebGLFramebuffer }, 'key'> {
    const { kit } = this;
    const { gl } = kit;
    const { project } = input;
    const [x0, y0, x1, y1] = s.material.decal!.rect;
    const w = Math.max(2, Math.round((x1 - x0) * ppm)), h = Math.max(2, Math.round((y1 - y0) * ppm));
    const k = project.canvas.dpi / 25.4;
    const reg: Region = { cx0: x0 * k, cy0: y0 * k, cx1: x1 * k, cy1: y1 * k, w, h, scale: ppm / k, tileX: 0, tileY: 0, fullW: w, fullH: h };
    const alone: RenderLayer = { ...rl, baseHeightMm: 0, built: s.piece && rl.built ? { ...rl.built, pieces: rl.built.pieces.filter((p) => p.key === s.piece!.key) } : rl.built };
    const paper = getPaperType(project.background.paper.type).metallic ? { ...project.background.paper, type: 'cardstock' as const } : project.background.paper;
    const shot = (color: string, layers: RenderLayer[]) =>
      this.draw(
        {
          ...input, layers, backgroundImage: null,
          project: { ...project, peels: undefined, background: { ...project.background, imageAssetId: null, color, paper }, finish: { mode: 'clean', vignette: 0, grain: 0, showSurface: false } },
        },
        reg,
      );
    const frames = [shot('#000000', [alone]), shot('#ffffff', [alone]), shot('#000000', []), shot('#ffffff', [])];
    const tex = kit.texture({ width: w, height: h, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
    const p = kit.program('three-flat', VS, FS).use();
    ['u_black', 'u_white', 'u_noneB', 'u_noneW'].forEach((n, i) => p.tex(n, frames[i].acc.textures[0]));
    p.f('u_split', s.castsShadow ? 1 : 0);
    const c = cardLinear(input).map(toSrgb);
    p.f('u_card', c[0], c[1], c[2]);
    kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    frames.forEach((f) => this.free(f));
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, fbo, bytes: w * h * 8 * 1.33 };
  }

  private drop(e: { tex: WebGLTexture; fbo: WebGLFramebuffer }): void {
    this.kit.gl.deleteFramebuffer(e.fbo);
    this.kit.gl.deleteTexture(e.tex);
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.made.values()) n += e.bytes;
    return n;
  }

  dispose(): void {
    for (const e of this.made.values()) this.drop(e);
    this.made.clear();
  }
}
