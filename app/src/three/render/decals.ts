/**
 * Tape, glue and glitter for the 3D render mode: the app's own glue passes paint each one ONCE, flat and under white light, over black
 * and over white. The two pictures give its colour and its opacity, which then lie on a real draped sheet and are lit in 3D.
 *
 * What stays baked in: the relief shading of the passes (wrinkles, beads, tooth) with the key light's direction, and their gloss.
 */
import type { GluePassApi, LightInfo, PassContext, PieceGpu, RenderInput, RenderLayer } from '../../render/contracts';
import type { GLKit, Mat3, RenderTarget } from '../../render/glkit';
import { mat3Mul, mat3Scale, mat3Translate } from '../../render/glkit';
import type { BuiltPiece } from '../../build/types';
import { glitterEpoch } from '../../glitter/deposit/cache';
import type { Scene3D, Sheet3D } from '../scene3d';
import { cardLinear } from './mixing';

/** A film outside the picture is painted no sharper than this (px per mm), and none within SEEN_MARGIN_MM of it counts as outside: its shadow may fall in. */
const UNSEEN_PPM = 12;
const SEEN_MARGIN_MM = 20;

/** Painted resolutions (px per mm); 24 is a 600 dpi print. */
const LEVELS = [6, 12, 24, 40];
const MAX_SIDE = 4096;

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/**
 * out = under * T + own, solved from the two backdrops; stored premultiplied and linear. A coloured film takes more of one colour than of
 * another, which a single opacity cannot say: T is what all three let through, and the rest goes into its own colour, right on this card.
 */
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_black;
uniform sampler2D u_white;
uniform float u_split;
uniform vec3 u_card;
layout(location=0) out vec4 o;
vec3 lin(vec3 v) { v = max(v, vec3(0.0)); return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 b = lin(texelFetch(u_black, p, 0).rgb), w = lin(texelFetch(u_white, p, 0).rgb);
  vec3 t = clamp(w - b, 0.0, 1.0);
  float T = min(t.r, min(t.g, t.b));
  // T is the way through and back. A film that casts a shadow dims what is below it once by that: it may only take the other half
  float once = u_split > 0.5 ? sqrt(T) : T;
  o = T > 0.996 ? vec4(0.0) : vec4(b + (t - T) * u_card, 1.0 - once);
}`;

export interface Decal3D {
  tex: WebGLTexture;
  /** DecalSource.skin: how the film mirrors: tilt of its surface (x, y; 0.5 = none; canvas axes), how much (0.5 = as clear plastic), GGX alpha. */
  skin?: WebGLTexture;
  key: string;
  bytes: number;
}

export interface DecalSource {
  input: RenderInput;
  light: LightInfo;
  camera: [number, number, number];
  noise: WebGLTexture;
  fibreK: number;
  env: PassContext['env'];
  /** The caller mirrors lamps and room in the films itself: flat ones are painted without, and say how (Decal3D.skin). */
  skin?: boolean;
  /** The renderer's uploads of a piece. */
  gpu(rl: RenderLayer, piece: BuiltPiece): PieceGpu;
  /** The part of the card (mm: x0, y0, x1, y1) that the picture on screen shows; absent: all of it. */
  seen?: readonly number[];
  /** The picture is a small one made on the way (the camera's glare): a film that is sharper than it needs stays as it is. */
  small?: boolean;
}

/** Films whose mirror image can be taken out: tape and glue without flakes (a flake is nothing but its glint). */
function skinned(rl: RenderLayer, piece: BuiltPiece | null): boolean {
  const { layer: l } = rl, glue = piece ? piece.look.glue.type : l.kind === 'glue' ? l.glue : null;
  return glue ? glue !== 'glitter-glue' && glue !== 'hot-glue' : l.kind === 'tape';
}

type Made = Decal3D & { fbo: WebGLFramebuffer; ppm: number };
export class DecalPainter {
  private made = new Map<string, Made>();
  private ids = new WeakMap<object, number>();
  private n = 0;
  private flat: WebGLTexture | null = null;
  private flatH = -1;

  /** How many films have been painted: what was only kept for the painting is freed when this moves. */
  painted = 0;

  constructor(private kit: GLKit, private glue: GluePassApi) {}

  private id(o: object | null | undefined): number {
    if (!o) return 0;
    let v = this.ids.get(o);
    if (!v) this.ids.set(o, (v = ++this.n));
    return v;
  }

  /** Paints what changed. `pxPerMm`: how sharp the picture is going to be. Returns the films by sheet id. */
  sync(scene: Scene3D, src: DecalSource, pxPerMm: number): Map<string, Decal3D> {
    const out = new Map<string, Decal3D>();
    const want = LEVELS.find((l) => l >= pxPerMm * 0.9) ?? LEVELS[LEVELS.length - 1];
    const { light } = src;
    const card = cardLinear(src.input);
    const lightKey = [...light.dir, light.intensity, light.ambient, light.softness].map((v) => v.toFixed(3)).join();
    // (all that is out of date goes before the first new film is made: both together were most of a zoom step's peak)
    const jobs: (() => void)[] = [];
    for (const s of scene.sheets) {
      const d = s.material.decal;
      if (!d || d.what === 'flat') continue;
      const rl = src.input.layers.find((l) => l.layer.id === s.layerId);
      const piece = d.what === 'layer' ? null : rl?.built?.pieces.find((p) => s.id === `${s.layerId}/${p.key}#${d.what}`);
      if (!rl || (d.what !== 'layer' && !piece)) continue;
      const [x0, y0, x1, y1] = d.rect;
      const m = SEEN_MARGIN_MM, seen = src.seen;
      const unseen = !!seen && (x1 + m < seen[0] || y1 + m < seen[1] || x0 - m > seen[2] || y0 - m > seen[3]);
      let e = this.made.get(s.id);
      let ppm = Math.min(unseen ? Math.min(want, UNSEEN_PPM) : want, MAX_SIDE / Math.max(x1 - x0, y1 - y0));
      // (what it has will do while it is not looked at, sharp or not: a zoom step paints only what it shows)
      if (e && (unseen || (src.small && e.ppm > ppm))) ppm = e.ppm;
      const key = [this.id(rl.layer), piece?.version ?? '', this.id(rl.built), Array.from(rl.layerMatrix).join(), d.rect.join(), ppm, card.join(), lightKey, src.fibreK, this.id(src.env?.tex), rl.layer.kind === 'glitter' ? glitterEpoch() : 0, src.skin ? 1 : 0].join('|');
      if (e && e.key === key) out.set(s.id, e);
      else {
        if (e) {
          this.free(e);
          this.made.delete(s.id);
        }
        jobs.push(() => {
          const made = { ...this.paint(s, rl, piece ?? null, src, ppm, scene.cardThicknessMm), key, ppm };
          this.painted++;
          this.made.set(s.id, made);
          out.set(s.id, made);
        });
      }
    }
    const still = new Set(scene.sheets.map((s) => s.id));
    for (const [id, e] of this.made)
      if (!still.has(id)) {
        this.free(e);
        this.made.delete(id);
      }
    for (const paint of jobs) paint();
    return out;
  }

  private paint(s: Sheet3D, rl: RenderLayer, piece: BuiltPiece | null, src: DecalSource, ppm: number, cardThick: number): Omit<Made, 'key' | 'ppm'> {
    const { kit } = this;
    const { gl } = kit;
    const { project } = src.input;
    const [x0, y0, x1, y1] = s.material.decal!.rect;
    const w = Math.max(2, Math.round((x1 - x0) * ppm)), h = Math.max(2, Math.round((y1 - y0) * ppm));
    const k = project.canvas.dpi / 25.4;
    const view: Mat3 = mat3Mul(mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / ((x1 - x0) * k), 2 / ((y1 - y0) * k))), mat3Translate(-x0 * k, -y0 * k));
    const half = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    // (a flat card below: the real steps under it are in the mesh)
    if (!this.flat || this.flatH !== cardThick) {
      if (this.flat) gl.deleteTexture(this.flat);
      this.flat = kit.texture({ width: 1, height: 1, internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: new Float32Array([cardThick, 0, 0, 1]), filter: gl.NEAREST });
      this.flatH = cardThick;
    }
    const light: LightInfo = { ...src.light, color: [1, 1, 1], ambientColor: [1, 1, 1] };
    const skin = !!src.skin && skinned(rl, piece);
    // (on black, on white, and for a mirroring film once more for how it mirrors: two targets serve all three, one picture each,
    // as these are as large as the film: up to 125 MB)
    const over: RenderTarget[] = [kit.target(w, h, [half]), kit.target(w, h, [half])];
    const paintInto = (target: RenderTarget, v: number) => {
      const ctx: PassContext = {
        gl, kit, target, view, scale: ppm / k, pxPerMm: k, light, heightTex: this.flat!, targetSize: [w, h], style: src.input.style, project,
        noiseTex: src.noise, camera: src.camera, edgeK: 0, noTapeShadow: true, fibreK: src.fibreK, env: src.env, mirror: skin ? (v < 2 ? 'none' : 'map') : undefined,
      };
      target.bindDrawBuffers([true, false]);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.viewport(0, 0, w, h);
      gl.clearBufferfv(gl.COLOR, 0, v < 2 ? [v, v, v, 1] : [0.5, 0.5, 0, 1]);
      const { what } = s.material.decal!;
      const l = rl.layer;
      if (what === 'layer') {
        if (l.kind === 'tape') this.glue.drawTapeLayer(ctx, l, rl);
        else if (l.kind === 'glue') this.glue.drawGlueLayer(ctx, l, rl);
        else if (l.kind === 'glitter') this.glue.drawGlitterLayer?.(ctx, l, rl);
      } else if (piece) this.glue[what === 'under' ? 'drawGlueUnderlay' : 'drawPieceOverlay'](ctx, piece, src.gpu(rl, piece), rl);
    };
    paintInto(over[0], 0);
    paintInto(over[1], 1);
    const tex = kit.texture({ width: w, height: h, ...half, filter: gl.LINEAR });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    kit.program('three-decal', VS, FS).use().tex('u_black', over[0].textures[0]).tex('u_white', over[1].textures[0]).f('u_split', s.castsShadow ? 1 : 0).f('u_card', ...cardLinear(src.input));
    kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let own: Partial<Made> = {};
    if (skin) {
      const map = kit.texture({ width: w, height: h, ...half, filter: gl.LINEAR });
      paintInto(over[0], 2);
      over[0].bind();
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      own = { skin: map };
    }
    for (const t of over) t.dispose();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, fbo, ...own, bytes: w * h * 8 * (skin ? 2.33 : 1.33) };
  }

  private free(e: Made): void {
    if (e.skin) this.kit.gl.deleteTexture(e.skin);
    this.kit.gl.deleteFramebuffer(e.fbo);
    this.kit.gl.deleteTexture(e.tex);
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.made.values()) n += e.bytes;
    return n;
  }

  dispose(): void {
    for (const e of this.made.values()) this.free(e);
    this.made.clear();
    if (this.flat) this.kit.gl.deleteTexture(this.flat);
    this.flat = null;
  }
}
