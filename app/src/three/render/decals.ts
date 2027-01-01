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
/**
 * On screen a large film is not painted sharp as a whole: it has a coarse picture of all of it and a sharp one of the part
 * in the window and SHARP_MARGIN_MM round it, on the same grid of dots as the whole would be (so the picture is the same).
 */
const LARGE_PX = 1.5e6;
const SHARP_MARGIN_MM = 10;
/** The sharp part is cut at whole blocks of so many dots: its smaller copies then fall as those of the whole film. */
const BLOCK = 256;
/** A part of nearly the whole film is painted as the whole. */
const MOSTLY = 0.7;
/** Where the sharp part ends within the film it goes over into the whole one (mm): no line shows while a pan waits for paint. */
const FADE_MM = 4;
/** Dots painted for one picture on screen before the rest waits for the next (at least one film each time). */
const BUDGET_PX = 4e6;

/** Films painted ahead hold no more than this together, bytes. */
const SPARE_BYTES = 192 * 1024 * 1024;
const lightOf = (light: LightInfo): string => [...light.dir, light.intensity, light.ambient, light.softness].map((v) => v.toFixed(3)).join();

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
  /**
   * A part of the film painted sharper: `uv` = where it begins in the film (x, y) and how many of it go into the film (z, w);
   * `fade`: over how much of the part it goes into the whole film at each side (look.ts SharpPart).
   */
  sharp?: { tex: WebGLTexture; uv: [number, number, number, number]; fade: [number, number, number, number] };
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
  /** PassContext.noTapeEdge: the films are for a photo. */
  noTapeEdge?: boolean;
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

/** A painted texture: the whole film, or the part `win` of it (in dots of the whole at `ppm`: x0, y0, x1, y1). */
type Painted = { tex: WebGLTexture; fbo: WebGLFramebuffer; skin?: WebGLTexture; bytes: number };
type Whole = Painted & { ppm: number; of: string };
type Part = Painted & { ppm: number; of: string; win: Box; uv: [number, number, number, number]; fade: [number, number, number, number] };
type Box = [number, number, number, number];
type Made = Decal3D & { whole: Whole; part?: Part };

const area = (b: Box): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const within = (a: Box, b: Box): boolean => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];

/** The dots of a film of w x h on `rect` (mm) that the window `seen` wants sharp; null: so much of it that the whole is painted. */
export function partSeen(rect: readonly number[], seen: readonly number[], w: number, h: number): Box | null {
  const [x0, y0, x1, y1] = rect, m = SHARP_MARGIN_MM;
  const cut = (v: number, from: number, to: number, n: number, up: boolean): number =>
    Math.min(n, Math.max(0, (up ? Math.ceil : Math.floor)(((v - from) / (to - from)) * n / BLOCK) * BLOCK));
  const b: Box = [cut(seen[0] - m, x0, x1, w, false), cut(seen[1] - m, y0, y1, h, false), cut(seen[2] + m, x0, x1, w, true), cut(seen[3] + m, y0, y1, h, true)];
  if (area(b) > MOSTLY * w * h) return null;
  return area(b) ? b : [0, 0, 0, 0];
}
export class DecalPainter {
  private made = new Map<string, Made>();
  private ids = new WeakMap<object, number>();
  private n = 0;
  private flat: WebGLTexture | null = null;
  private flatH = -1;

  /** How many films have been painted: what was only kept for the painting is freed when this moves. */
  painted = 0;
  /** Films are left to be painted for a later picture (on screen). */
  waiting = false;

  constructor(private kit: GLKit, private glue: GluePassApi) {}

  private id(o: object | null | undefined): number {
    if (!o) return 0;
    let v = this.ids.get(o);
    if (!v) this.ids.set(o, (v = ++this.n));
    return v;
  }

  /**
   * Paints what changed. `pxPerMm`: how sharp the picture is going to be. Returns the films by sheet id. On screen (src.seen)
   * what already has something to show may wait for a later picture: `waiting` is then true.
   */
  sync(scene: Scene3D, src: DecalSource, pxPerMm: number): Map<string, Decal3D> {
    const out = new Map<string, Decal3D>();
    const want = LEVELS.find((l) => l >= pxPerMm * 0.9) ?? LEVELS[LEVELS.length - 1];
    const { light, seen } = src;
    const card = cardLinear(src.input);
    const lightKey = lightOf(light);
    type Job = { px: number; far: number; must: boolean; paint: () => void };
    const jobs: Job[] = [];
    const changed: (() => void)[] = [];
    for (const s of scene.sheets) {
      const ask = this.asked(s, scene, src, want, card, lightKey);
      if (!ask) continue;
      const { d, rl, piece, of, unseen, ppm, w, h, win, basePpm } = ask, [x0, y0, x1, y1] = d.rect;
      const e = this.made.get(s.id);
      // (the small picture for the glare is content with whatever is there)
      if (e && src.small && e.whole.of === of) {
        out.set(s.id, e);
        continue;
      }
      // (what it has will do while it is not looked at, sharp or not: a zoom step paints only what it shows)
      const wholeDone = !!e && e.whole.of === of && (e.whole.ppm === basePpm || unseen || (!!win && e.whole.ppm <= UNSEEN_PPM));
      const partDone = !win || !area(win) || (!!e?.part && e.part.of === of && e.part.ppm === ppm && within(win, e.part.win) && area(e.part.win) <= 3 * area(win));
      const sheet = s.id;
      const settle = () => {
        const now = this.made.get(sheet)!;
        now.key = `${now.whole.of}|${now.whole.ppm}|${now.part ? `${now.part.of}|${now.part.ppm}|${now.part.win.join()}` : ''}`;
        now.tex = now.whole.tex;
        now.skin = now.whole.skin;
        now.sharp = now.part && { tex: now.part.tex, uv: now.part.uv, fade: now.part.fade };
        now.bytes = now.whole.bytes + (now.part?.bytes ?? 0);
        out.set(sheet, now);
      };
      if (e) out.set(s.id, e);
      // (a part that nothing wants, or that shows the film as it was, goes at once, before any new film is made)
      if (e?.part && (!win || !area(win) || e.part.of !== of)) {
        this.free(e.part);
        e.part = undefined;
        changed.push(settle);
      }
      const far = seen ? Math.hypot((x0 + x1 - seen[0] - seen[2]) / 2, (y0 + y1 - seen[1] - seen[3]) / 2) : 0;
      if (!wholeDone) {
        const paint = () => {
          const old = this.made.get(sheet);
          if (old) this.free(old.whole);
          const whole: Whole = this.spareOf(sheet, of, basePpm) ?? { ...this.paint(s, rl, piece ?? null, src, basePpm, scene.cardThicknessMm), ppm: basePpm, of };
          this.painted++;
          if (old) old.whole = whole;
          else this.made.set(sheet, { whole, tex: whole.tex, key: '', bytes: 0 });
          settle();
        };
        // (nothing to show in its place, or only the film as it was: at once)
        jobs.push({ px: (x1 - x0) * (y1 - y0) * basePpm * basePpm, far, must: !e || e.whole.of !== of, paint });
      }
      if (!partDone && win) {
        const paint = () => {
          const now = this.made.get(sheet)!;
          if (now.part) this.free(now.part);
          const [i0, j0, i1, j1] = win, sx = (x1 - x0) / w, sy = (y1 - y0) / h;
          const rect = [x0 + i0 * sx, y0 + j0 * sy, x0 + i1 * sx, y0 + j1 * sy];
          // (no fading where the film itself ends)
          const over = (inside: boolean, of2: number) => (inside ? (FADE_MM * ppm) / of2 : 1e-6);
          const fade: Part['fade'] = [over(i0 > 0, i1 - i0), over(j0 > 0, j1 - j0), over(i1 < w, i1 - i0), over(j1 < h, j1 - j0)];
          now.part = { ...this.paint(s, rl, piece ?? null, src, ppm, scene.cardThicknessMm, rect, [i1 - i0, j1 - j0]), ppm, of, win, fade, uv: [i0 / w, j0 / h, w / (i1 - i0), h / (j1 - j0)] };
          this.painted++;
          settle();
        };
        jobs.push({ px: area(win), far, must: false, paint });
      }
    }
    const still = new Set(scene.sheets.map((s) => s.id));
    for (const [id, e] of this.made)
      if (!still.has(id)) {
        this.drop(e);
        this.made.delete(id);
      }
    changed.forEach((f) => f());
    // what has nothing to show first, then from the middle of the window outwards, a picture's worth at a time
    jobs.sort((a, b) => Number(b.must) - Number(a.must) || a.far - b.far);
    let px = 0;
    this.waiting = false;
    for (const j of jobs) {
      if (!j.must && seen && px && px + j.px > BUDGET_PX) {
        this.waiting = true;
        continue;
      }
      j.paint();
      px += j.px;
    }
    return out;
  }
  /** What the film of a sheet has to be for this picture: what it is made of by name (`of`), how sharp, and which part of it sharper. Null: it is none of ours. */
  private asked(s: Sheet3D, scene: Scene3D, src: DecalSource, want: number, card: ReturnType<typeof cardLinear>, lightKey: string) {
    const { seen } = src;
    const d = s.material.decal;
    if (!d || d.what === 'flat') return null;
    const rl = src.input.layers.find((l) => l.layer.id === s.layerId);
    const piece = d.what === 'layer' ? null : rl?.built?.pieces.find((p) => s.id === `${s.layerId}/${p.key}#${d.what}`);
    if (!rl || (d.what !== 'layer' && !piece)) return null;
    const [x0, y0, x1, y1] = d.rect;
    const m = SEEN_MARGIN_MM;
    const unseen = !!seen && (x1 + m < seen[0] || y1 + m < seen[1] || x0 - m > seen[2] || y0 - m > seen[3]);
    const of = [this.id(rl.layer), piece?.version ?? '', this.id(rl.built), Array.from(rl.layerMatrix).join(), d.rect.join(), card.join(), lightKey, src.fibreK, this.id(src.env?.tex), rl.layer.kind === 'glitter' ? glitterEpoch() : 0, src.skin ? 1 : 0].join('|');
    const ppm = Math.min(unseen ? Math.min(want, UNSEEN_PPM) : want, MAX_SIDE / Math.max(x1 - x0, y1 - y0));
    const w = Math.max(2, Math.round((x1 - x0) * ppm)), h = Math.max(2, Math.round((y1 - y0) * ppm));
    const win = seen && !unseen && !src.skin && ppm > LEVELS[0] && w * h > LARGE_PX ? partSeen(d.rect, seen, w, h) : null;
    const basePpm = win ? Math.min(LEVELS[0], ppm) : ppm;
    return { d, rl, piece, of, unseen, ppm, w, h, win, basePpm };
  }
  /** Films of a card that is on its way, painted one a step while the one before is in the picture; sync() finds them. `src`: asked anew for each, as another picture may have been drawn in between. */
  private spare = new Map<string, Whole>();
  *ahead(scene: Scene3D, source: () => DecalSource, pxPerMm: number): Generator<void, void> {
    this.dropSpare();
    const want = LEVELS.find((l) => l >= pxPerMm * 0.9) ?? LEVELS[LEVELS.length - 1];
    let bytes = 0;
    for (const s of scene.sheets) {
      if (!s.material.decal || s.material.decal.what === 'flat') continue;
      const src = source(), { light } = src, card = cardLinear(src.input), lightKey = lightOf(light);
      const ask = this.asked(s, scene, src, want, card, lightKey), e = this.made.get(s.id);
      // (only what would hold up the picture: another film, or none yet. Sharper ones come after it, a few at a time)
      if (!ask || e?.whole.of === ask.of) continue;
      const whole: Whole = { ...this.paint(s, ask.rl, ask.piece ?? null, src, ask.basePpm, scene.cardThicknessMm), ppm: ask.basePpm, of: ask.of };
      this.spare.set(s.id, whole);
      // (each lies beside the one it will replace: not more than so much)
      if ((bytes += whole.bytes) > SPARE_BYTES) return;
      yield;
    }
  }
  private spareOf(id: string, of: string, ppm: number): Whole | null {
    const w = this.spare.get(id);
    if (!w || w.of !== of || w.ppm !== ppm) return null;
    this.spare.delete(id);
    return w;
  }
  /** That card is not shown after all, or it is and these were not wanted. */
  dropSpare(): void {
    for (const w of this.spare.values()) this.free(w);
    this.spare.clear();
  }
  /** `rect` (mm) and `size` (dots): a part of the film. */
  private paint(s: Sheet3D, rl: RenderLayer, piece: BuiltPiece | null, src: DecalSource, ppm: number, cardThick: number, rect: readonly number[] = s.material.decal!.rect, size?: [number, number]): Painted {
    const { kit } = this;
    const { gl } = kit;
    const { project } = src.input;
    const [x0, y0, x1, y1] = rect;
    const [w, h] = size ?? [Math.max(2, Math.round((x1 - x0) * ppm)), Math.max(2, Math.round((y1 - y0) * ppm))];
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
        noiseTex: src.noise, camera: src.camera, edgeK: 0, noTapeShadow: true, noTapeEdge: src.noTapeEdge, fibreK: src.fibreK, env: src.env, mirror: skin ? (v < 2 ? 'none' : 'map') : undefined,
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
    let own: Partial<Painted> = {};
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

  private free(e: Painted): void {
    if (e.skin) this.kit.gl.deleteTexture(e.skin);
    this.kit.gl.deleteFramebuffer(e.fbo);
    this.kit.gl.deleteTexture(e.tex);
  }

  private drop(e: Made): void {
    this.free(e.whole);
    if (e.part) this.free(e.part);
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.made.values()) n += e.bytes;
    for (const w of this.spare.values()) n += w.bytes;
    return n;
  }

  /** Nothing is shown any more for now. */
  empty(): void {
    this.dropSpare();
    for (const e of this.made.values()) this.drop(e);
    this.made.clear();
  }

  dispose(): void {
    this.dropSpare();
    for (const e of this.made.values()) this.drop(e);
    this.made.clear();
    if (this.flat) this.kit.gl.deleteTexture(this.flat);
    this.flat = null;
  }
}
