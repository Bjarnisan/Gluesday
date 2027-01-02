/**
 * Draws the creases of a crumpled card. What lay on the card when it was crumpled is creased with it: those pieces come first in
 * nearly every card, so the creases are drawn once, after the last of them. A creased piece that comes later (moved up, or moved to
 * another place: its creases go with it) gets its own pass over just the pixels it covered. Everything put on afterwards is drawn
 * later and lies on top.
 *
 * Nothing here runs, compiles or allocates for a card without creases.
 */
import { NO_CRACK_MM, type CreaseMap } from '../crumple/bake';
import { creaseMap, startBake } from '../crumple/maps';
import { creaseView, inPictures, type CardCrease } from '../crumple/record';
import { getAssetBlob } from '../assets/assetStore';
import { charTexture } from '../burn/charTex';
import { layerScaleXY } from '../engine/layerGeometry';
import { cardSides } from '../model/paperSides';
import type { ID, Project, Transform } from '../model/types';
import { mat3Invert, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type GLKit, type Mat3, type Program } from './glkit';
import { CREASE_FS, CREASE_VS } from './shaders/crease';
import { hexToRgb } from './util';

export const place = (t: Transform): Mat3 => {
  const [sx, sy] = layerScaleXY(t);
  return mat3Mul(mat3Mul(mat3Translate(t.x, t.y), mat3Rotate(t.rotation)), mat3Scale(t.flipX ? -sx : sx, sy));
};
const same = (a: Transform, b: Transform): boolean => a === b || (a.x === b.x && a.y === b.y && a.rotation === b.rotation && a.scale === b.scale && (a.aspect ?? 1) === (b.aspect ?? 1) && a.flipX === b.flipX);

/**
 * After which layers (by place in `ids`) a pass is due. `from`: the first layer of the run, -1 = the card itself is in it;
 * `moved`: where the piece was, when it is not there any more.
 */
export interface CreaseRun {
  after: number;
  from: number;
  moved?: { was: Transform; is: Transform };
}
export function creaseRuns(at: CardCrease['at'], layers: readonly { id: ID; transform: Transform }[]): CreaseRun[] {
  const runs: CreaseRun[] = [];
  let first = -1;
  while (first + 1 < layers.length && at[layers[first + 1].id] && same(at[layers[first + 1].id], layers[first + 1].transform)) first++;
  runs.push({ after: first, from: -1 });
  for (let i = first + 1; i < layers.length; i++) {
    const was = at[layers[i].id];
    if (!was) continue;
    if (!same(was, layers[i].transform)) runs.push({ after: i, from: i, moved: { was, is: layers[i].transform } });
    else {
      let end = i;
      while (end + 1 < layers.length && at[layers[end + 1].id] && same(at[layers[end + 1].id], layers[end + 1].transform)) end++;
      runs.push({ after: end, from: i });
      i = end;
    }
  }
  return runs;
}

/**
 * A piece that was moved after the crumpling took its creases along: the way from canvas px now to the map (`toMap`), and the
 * turn from a slope in the map to a slope on the canvas (2x2, by columns).
 */
export function takenAlong(toMap: Mat3, turn: readonly number[], moved: { was: Transform; is: Transform }): { toMap: Mat3; turn: [number, number, number, number] } {
  const back = mat3Mul(place(moved.was), mat3Invert(place(moved.is)));
  // slope (a row vector) goes with the inverse transpose of the way there: grad_now = back^T grad_then
  const [a, b, , d, e] = back;
  const [m0, , , m3] = turn;
  return { toMap: mat3Mul(toMap, back), turn: [a * m0, d * m0, b * m3, e * m3] };
}

/** Several times crumpled: the new creases over what is left of the older ones. */
function merged(maps: CreaseMap[]): CreaseMap {
  const top = maps[maps.length - 1];
  const fit = maps.filter((m) => m.width === top.width && m.height === top.height);
  if (fit.length < 2) return top;
  const data = new Float32Array(top.data);
  fit.slice(0, -1).forEach((m, k) => {
    const left = 0.65 ** (fit.length - 1 - k);
    for (let i = 0; i < data.length; i += 4) {
      data[i] += m.data[i] * left;
      data[i + 1] += m.data[i + 1] * left;
      data[i + 2] += m.data[i + 2] * left;
      // (whichever line is nearer, a crack or a pale one)
      if (Math.abs(m.data[i + 3] - NO_CRACK_MM) > Math.abs(data[i + 3] - NO_CRACK_MM)) data[i + 3] = m.data[i + 3];
    }
  });
  return { ...top, data };
}

/** Canvas px -> uv of the map. */
const onMap = ({ canvas }: Project, fx: boolean, fy: boolean): Mat3 =>
  mat3Mul(mat3Mul(mat3Translate(fx ? 1 : 0, fy ? 1 : 0), mat3Scale(fx ? -1 : 1, fy ? -1 : 1)), mat3Scale(1 / canvas.widthPx, 1 / canvas.heightPx));

export interface CreaseFrame {
  project: Project;
  view: Mat3;
  pxPerMm: number;
  setRig(p: Program): void;
  /** Height so far, up to date, and the size of the frame. */
  heights: WebGLTexture;
  size: [number, number];
  /** Height (mm) up to which a spot is the bare card. */
  cardH: number;
  /** Copies the heights as they are now into `to`. */
  copyHeights(to: WebGLFramebuffer): void;
}

/** Only some cards need it: rarePrograms.ts. */
export const CREASE = ['render-crease', CREASE_VS, CREASE_FS] as const;

export class CreasePass {
  /** Compiles beside the page what a card with creases needs: somebody is about to crumple this one. */
  static soon = (kit: GLKit): Promise<unknown> => kit.programAsync(...CREASE);

  private waves: { map: CreaseMap; tex: WebGLTexture } | null = null;
  /** `pale`: somewhere on it a fold only made the paper paler. */
  private tex: { key: string; tex: WebGLTexture; w: number; h: number; pale: boolean } | null = null;
  private before: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null;

  constructor(private readonly kit: GLKit, private readonly half: boolean) {}

  /** The creases as a texture; null while they are being read (a frame follows as soon as they are, crumple/maps.ts). */
  private texture(c: CardCrease): WebGLTexture | null {
    const maps: CreaseMap[] = [];
    for (const id of c.sheets) {
      const m = creaseMap(id);
      if (m) maps.push(m);
      else if (m === undefined) {
        const blob = getAssetBlob(id);
        if (blob) void startBake(id, blob);
        return this.tex && c.sheets.length > 1 ? this.tex.tex : null;
      }
    }
    if (!maps.length) return null;
    const key = c.sheets.join();
    if (this.tex?.key === key) return this.tex.tex;
    const gl = this.kit.gl;
    if (this.tex) gl.deleteTexture(this.tex.tex);
    const m = merged(maps);
    const tex = this.upload(m);
    let pale = false;
    for (let i = 3; i < m.data.length && !pale; i += 4) pale = m.data[i] > NO_CRACK_MM;
    this.tex = { key, tex, w: m.width, h: m.height, pale };
    return tex;
  }

  private upload(m: CreaseMap): WebGLTexture {
    const gl = this.kit.gl;
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, m.width, m.height, 0, gl.RGBA, gl.FLOAT, m.data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Notes the heights before a run of pieces that needs a pass of its own. */
  note(f: CreaseFrame): void {
    const { gl } = this.kit;
    const [w, h] = f.size;
    if (!this.before || this.before.w !== w || this.before.h !== h) {
      this.freeBefore();
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.half ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.before = { tex, fbo, w, h };
    }
    f.copyHeights(this.before.fbo);
  }

  /** The creases of the card itself, for whoever else draws with them (the candle behind it); null while they are being read. */
  sheet(project: Project): { tex: WebGLTexture; toMap: Mat3; turn: [number, number, number, number]; relief: number; up: 1 | -1 } | null {
    const c = project.crease;
    const tex = c && this.texture(c);
    if (!tex) return null;
    const { fx, fy, up } = creaseView(c, project.opening?.open, project.opening?.fold);
    return { tex, toMap: onMap(project, fx, fy), turn: [fx ? -1 : 1, 0, 0, fy ? -1 : 1], relief: up * c.relief, up };
  }

  /** Waves of a card that was wet (spill/relief.ts), over everything on it: the same lamps, no cracks. */
  drawWaves(f: CreaseFrame, m: CreaseMap): void {
    const { kit } = this;
    const { gl } = kit;
    if (this.waves?.map !== m) {
      if (this.waves) gl.deleteTexture(this.waves.tex);
      this.waves = { map: m, tex: this.upload(m) };
    }
    const { widthPx: W, heightPx: H } = f.project.canvas;
    try {
      const p = kit.program(...CREASE);
      p.use();
      f.setRig(p);
      p.tex('u_map', this.waves.tex)
        .tex('u_hread', f.heights)
        .tex('u_before', f.heights)
        .f('u_masked', 0)
        .mat3('u_view', f.view)
        .f('u_size', W, H)
        .mat3('u_toMap', onMap(f.project, false, false))
        .f('u_turn', 1, 0, 0, 1)
        .f('u_up', 1)
        .f('u_pxPerMm', f.pxPerMm)
        .f('u_mapMm', W / f.pxPerMm, H / f.pxPerMm, W / f.pxPerMm / m.width)
        .f('u_crack', 0)
        .f('u_wave', 1.6)
        .f('u_lit', 0)
        .f('u_burnRect', 0, 0, 0, 0)
        .f('u_pass', 0);
      gl.enable(gl.BLEND);
      // (2 x what is written x what is there: the side towards the lamp brightens)
      gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      kit.drawQuad();
    } catch (e) {
      console.error('waves failed', e);
    } finally {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  draw(f: CreaseFrame, run: CreaseRun): void {
    const { kit } = this;
    const { gl } = kit;
    const c = f.project.crease!;
    const map = this.texture(c);
    if (!map) return;
    const { widthPx: W, heightPx: H } = f.project.canvas;
    const { fx, fy, up } = creaseView(c, f.project.opening?.open, f.project.opening?.fold);
    // canvas px now -> canvas px when it was crumpled -> uv (mirrored on the other side of the paper)
    let toMap = onMap(f.project, fx, fy);
    const turn = [fx ? -1 : 1, 0, 0, fy ? -1 : 1];
    if (run.moved) {
      const along = takenAlong(toMap, turn, run.moved);
      toMap = along.toMap;
      turn.splice(0, 4, ...along.turn);
    }
    try {
      const p = kit.program(...CREASE);
      p.use();
      f.setRig(p);
      p.tex('u_map', map)
        .tex('u_hread', f.heights)
        .tex('u_before', run.from < 0 ? f.heights : this.before!.tex)
        .f('u_masked', run.from < 0 ? 0 : 1)
        .mat3('u_view', f.view)
        .f('u_size', W, H)
        .mat3('u_toMap', toMap)
        .f('u_turn', turn[0], turn[1], turn[2], turn[3])
        .f('u_up', up * c.relief)
        .f('u_pxPerMm', f.pxPerMm)
        .f('u_mapMm', W / f.pxPerMm, H / f.pxPerMm, W / f.pxPerMm / this.tex!.w)
        .f('u_crack', up < 0 ? 0.5 : 1)
        .f('u_lit', c.lit ? 1 : 0)
        .f('u_wave', 0);
      if (f.project.burn) {
        const burnt = charTexture(gl, f.project.burn);
        p.tex('u_burn', burnt.tex).f('u_burnRect', ...burnt.rect).f('u_holeH', f.cardH + 0.02);
      } else p.f('u_burnRect', 0, 0, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      p.f('u_pass', 0);
      kit.drawQuad();
      const [r, g, b] = hexToRgb(cardSides(f.project.background).core).map((v) => v ** 2.2);
      p.f('u_core', r, g, b);
      // (print that broke is in the pictures of what it is on: build/worn.ts)
      if (!inPictures(f.project)) {
        gl.blendEquation(gl.MAX);
        p.f('u_pass', 1);
        kit.drawQuad();
      }
      if (this.tex!.pale) {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE);
        p.f('u_pass', 2);
        kit.drawQuad();
      }
    } catch (e) {
      console.error('creases failed', e);
    } finally {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  private freeBefore(): void {
    if (!this.before) return;
    this.kit.gl.deleteTexture(this.before.tex);
    this.kit.gl.deleteFramebuffer(this.before.fbo);
    this.before = null;
  }

  /** The card on screen has no creases (any more). */
  rest(): void {
    this.freeBefore();
    if (this.tex) this.kit.gl.deleteTexture(this.tex.tex);
    this.tex = null;
    if (this.waves) this.kit.gl.deleteTexture(this.waves.tex);
    this.waves = null;
  }
}
