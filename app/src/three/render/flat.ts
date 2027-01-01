/**
 * What has no shape of its own in 3D, as a flat picture (scene3d Decal 'flat'): the standard renderer draws the layer ALONE on a white and
 * on a black card, and both cards empty. The four pictures give its colour (the lamps divided out) and how much is seen through it, so
 * mixed that it looks the same on a card of this colour; that film then lies on the paper and is lit in 3D. Whatever the standard renderer can draw therefore shows in 3D too.
 *
 * The marks lifted pieces left on the card (project.peels) come the same way, from the real card with and without them: they are made of
 * its own colour, so black and white cards would not show them.
 *
 * What stays baked in: the relief shading and the shadow the thing throws on the card.
 */
import type { RenderInput, RenderLayer } from '../../render/contracts';
import type { GLKit } from '../../render/glkit';
import type { Frame, Region } from '../../render/Renderer';
import { hasHoles, type BurnMap } from '../../model/burn';
import { getPaperType } from '../../model/papers';
import { pageOfMarks, PEELS_ID } from '../scene3d/build';
import type { PageId } from '../../model/pages';
import type { Scene3D, Sheet3D } from '../scene3d';
import type { Decal3D } from './decals';
import { cardLinear, SRGB_MIX, toSrgb } from './mixing';

type Painted = Omit<Decal3D & { fbo: WebGLFramebuffer }, 'key'>;
/** The scene alone: no camera, no table. */
const BARE: RenderInput['project']['finish'] = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };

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

/** The marks: colours of the card with (w) and without (C) them, as reflectances (over the lit white card W), and the thinnest film that turns C into w. */
const PEEL_FS = `#version 300 es
precision highp float;
uniform sampler2D u_with;
uniform sampler2D u_none;
uniform sampler2D u_noneW;
layout(location=0) out vec4 o;
${SRGB_MIX}
vec3 at(sampler2D s) { return gmLin(max(texelFetch(s, ivec2(gl_FragCoord.xy), 0).rgb, vec3(0.0))); }
void main() {
  vec3 W = max(at(u_noneW), vec3(0.05));
  vec3 w = min(at(u_with) / W, vec3(1.0)), C = min(at(u_none) / W, vec3(0.98));
  vec3 q = mix((w - C) / (1.0 - C), 1.0 - w / max(C, vec3(1e-3)), step(w, C));
  float a = clamp(max(q.r, max(q.g, q.b)), 0.0, 1.0);
  if (a < 0.003) { o = vec4(0.0); return; }
  o = vec4(max(w - C * (1.0 - a), vec3(0.0)), a);
}`;

const unholedOf = new WeakMap<BurnMap, BurnMap>();
/** The same burn without its holes: char where they were. */
function unholed(m: BurnMap): BurnMap {
  let u = unholedOf.get(m);
  if (!u) unholedOf.set(m, (u = { ...m, filled: true }));
  return u;
}

/** Names and sources of what mixes the films: made before the first card that needs them is shown. */
export const FLAT_PROGRAMS = [['three-flat', VS, FS], ['three-peels', VS, PEEL_FS]] as const;

type Film = Decal3D & { fbo: WebGLFramebuffer; early?: boolean; base: string; ppm: number };
export class FlatPainter {
  private made = new Map<string, Film>();
  private ids = new WeakMap<object, number>();
  private n = 0;
  painted = 0;

  /**
   * `draw`: the standard renderer's scene passes into a new frame; `free` gives the frame back; `waiting`: a part of that renderer is
   * still being compiled, and what it draws now may lack something (Renderer.pieceWait): such a picture is painted again afterwards.
   */
  constructor(private kit: GLKit, private draw: (input: RenderInput, reg: Region) => Frame, private free: (f: Frame) => void, private waiting: () => boolean = () => false) {}

  private id(o: object | null | undefined): number {
    if (!o) return 0;
    let v = this.ids.get(o);
    if (!v) this.ids.set(o, (v = ++this.n));
    return v;
  }

  /**
   * Paints what changed and adds the films to `out`, by sheet id. `pages`: a folded card, each page as it is drawn on its own: the marks
   * film of a page (build.ts marksId) is painted from it. Without them every marks film is painted from `input`. `small`: as
   * DecalSource.small (decals.ts).
   */
  sync(scene: Scene3D, input: RenderInput, pxPerMm: number, out: Map<string, Decal3D>, pages?: Partial<Record<PageId, RenderInput>>, small = false): void {
    const seen = new Set<string>();
    this.last = { pxPerMm, small };
    for (const s of scene.sheets) {
      const ask = this.asked(s, input, pxPerMm, pages, small);
      if (!ask) continue;
      const { key } = ask;
      let e = this.made.get(s.id);
      if (!e || e.base !== key || (e.early && !this.waiting())) {
        const again = e?.base === key, ready = this.spare.get(s.id);
        if (e) this.drop(e);
        if (!again && ready?.base === key && !ready.early) this.spare.delete(s.id), (e = ready);
        else e = this.film1(s, ask, again);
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

  /** What a flat film is painted from, and its name: null: this sheet is none, or what is on it is not in the picture. */
  private asked(s: Sheet3D, input: RenderInput, pxPerMm: number, pages: Partial<Record<PageId, RenderInput>> | undefined, small: boolean): { rl?: RenderLayer; from: RenderInput; input: RenderInput; ppm: number; key: string } | null {
    const d = s.material.decal;
    if (d?.what !== 'flat') return null;
    const rl = input.layers.find((l) => l.layer.id === s.layerId), page = pageOfMarks(s.id);
    const from = rl ? input : s.id === PEELS_ID ? input : page ? (pages ? pages[page] : input) : undefined;
    if (!from) return null;
    const { project } = from;
    const side = Math.max(d.rect[2] - d.rect[0], d.rect[3] - d.rect[1]), e = this.made.get(s.id);
    let ppm = Math.min(LEVELS.find((l) => l >= pxPerMm * 0.9) ?? LEVELS[LEVELS.length - 1], MAX_SIDE / side);
    if (small && e && e.ppm > ppm) ppm = e.ppm;
    const what = rl ? [this.id(rl.layer), this.id(rl.built), Array.from(rl.layerMatrix).join()] : [this.id(project.peels), this.id(project.burn), this.id(project.spill), this.id(project.background)];
    const key = ['flat', ...what, d.rect.join(), ppm, s.castsShadow, project.background.color, this.id(from.backgroundImage), this.id(project.lighting), this.id(from.style), project.background.paper.type].join('|');
    return { rl, from, input, ppm, key };
  }
  private film1(s: Sheet3D, { rl, from, input, ppm, key }: NonNullable<ReturnType<FlatPainter['asked']>>, again = false): Film {
    const made = rl ? this.paint(s, rl, input, ppm) : this.paintPeels(s, from, ppm);
    this.painted++;
    // (painted again it has a name of its own, each time: by that the sheet takes up the new texture instead of the one just thrown away)
    return { ...made, ppm, base: key, key: again ? `${key}|again ${this.painted}` : key, early: this.waiting() };
  }
  /** Films of a card that is on its way, painted one a step while the one before is in the picture: sync() finds them. As sharp as the last ones were. */
  private spare = new Map<string, Film>();
  private last = { pxPerMm: 0, small: false };
  *ahead(scene: Scene3D, input: RenderInput): Generator<void, void> {
    this.dropSpare();
    if (!this.last.pxPerMm) return;
    for (const s of scene.sheets) {
      const ask = this.asked(s, input, this.last.pxPerMm, undefined, this.last.small);
      if (!ask || this.made.get(s.id)?.base === ask.key) continue;
      this.spare.set(s.id, this.film1(s, ask));
      yield;
    }
  }
  /** It is not shown after all, or it is and these were not wanted. */
  dropSpare(): void {
    for (const e of this.spare.values()) this.drop(e);
    this.spare.clear();
  }

  /** The part of the card under the film, as the standard renderer frames it. */
  private region(s: Sheet3D, input: RenderInput, ppm: number): Region {
    const [x0, y0, x1, y1] = s.material.decal!.rect;
    const w = Math.max(2, Math.round((x1 - x0) * ppm)), h = Math.max(2, Math.round((y1 - y0) * ppm));
    const k = input.project.canvas.dpi / 25.4;
    return { cx0: x0 * k, cy0: y0 * k, cx1: x1 * k, cy1: y1 * k, w, h, scale: ppm / k, tileX: 0, tileY: 0, fullW: w, fullH: h };
  }

  private paintPeels(s: Sheet3D, input: RenderInput, ppm: number): Painted {
    const { project } = input;
    const reg = this.region(s, input, ppm);
    const shot = (over: Partial<RenderInput['project']>, image: RenderInput['backgroundImage']) =>
      this.draw({ ...input, layers: [], backgroundImage: image, project: { ...project, crease: undefined, finish: BARE, ...over } }, reg);
    const none = { peels: undefined, burn: undefined, spill: undefined };
    // (burnt through: painted without the holes, so its char runs on up to the paper, wherever the outline of the 3D paper lies;
    // through a hole Standard shows what is under the card, which is no mark)
    const frames = [shot(hasHoles(project.burn) ? { burn: unholed(project.burn!) } : {}, input.backgroundImage), shot(none, input.backgroundImage), shot({ ...none, background: { ...project.background, imageAssetId: null, color: '#ffffff' } }, null)];
    return this.film(reg, frames, 'three-peels', PEEL_FS, ['u_with', 'u_none', 'u_noneW']);
  }

  private paint(s: Sheet3D, rl: RenderLayer, input: RenderInput, ppm: number): Painted {
    const { project } = input;
    const reg = this.region(s, input, ppm);
    const alone: RenderLayer = { ...rl, baseHeightMm: 0, built: s.piece && rl.built ? { ...rl.built, pieces: rl.built.pieces.filter((p) => p.key === s.piece!.key) } : rl.built };
    const paper = getPaperType(project.background.paper.type).metallic ? { ...project.background.paper, type: 'cardstock' as const } : project.background.paper;
    const shot = (color: string, layers: RenderLayer[]) =>
      this.draw(
        {
          ...input, layers, backgroundImage: null,
          project: { ...project, peels: undefined, crease: undefined, burn: undefined, spill: undefined, layers: project.layers.some((l) => l.spill) ? project.layers.map((l) => ({ ...l, spill: undefined })) : project.layers, background: { ...project.background, imageAssetId: null, color, paper }, finish: BARE },
        },
        reg,
      );
    const frames = [shot('#000000', [alone]), shot('#ffffff', [alone]), shot('#000000', []), shot('#ffffff', [])];
    const c = cardLinear(input).map(toSrgb);
    return this.film(reg, frames, 'three-flat', FS, ['u_black', 'u_white', 'u_noneB', 'u_noneW'], (p) => p.f('u_split', s.castsShadow ? 1 : 0).f('u_card', c[0], c[1], c[2]));
  }

  /** Mixes the pictures into one see-through one and gives their frames back. */
  private film({ w, h }: Region, frames: Frame[], name: string, fs: string, inputs: string[], more?: (p: ReturnType<GLKit['program']>) => void): Painted {
    const { kit } = this;
    const { gl } = kit;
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
    const p = kit.program(name, VS, fs).use();
    inputs.forEach((n, i) => p.tex(n, frames[i].acc.textures[0]));
    more?.(p);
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
    for (const e of [...this.made.values(), ...this.spare.values()]) n += e.bytes;
    return n;
  }

  /** (also when nothing is shown any more for now) */
  dispose(): void {
    this.dropSpare();
    for (const e of this.made.values()) this.drop(e);
    this.made.clear();
  }
}
