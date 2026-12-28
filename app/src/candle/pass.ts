/**
 * Draws what model/candle.ts describes, over a finished picture of the card (`acc`), whichever render mode made it:
 *  1. the windows: a hole with what lies behind it, by day;
 *  2. the candle, when it is lit: the light that comes through every sheet (`T`: card, pieces, glue, tissue, what is glued
 *     behind, multiplied; the same transmittances as the 3D paper and the ray tracer, model/transmission.ts), over a day picture
 *     that is turned down to almost nothing.
 * The light filter is kept per frame, so a flicker only runs the last program again (relight).
 */
import type { BuiltPiece } from '../build/types';
import { OUT_MM, type CreaseEdge } from '../crumple/edge';
import { framingOf, pictureRect } from '../model/cardFraming';
import { getPaperType } from '../model/papers';
import { cardThrough } from '../model/candle';
import { taskSkill } from '../model/skillTasks';
import { glueLayerMess } from '../glue/gluePass';
import { glueHeightMm } from '../glue/glueMap';
import { buildStrokeMap } from '../glue/strokes';
import { GLUE_GAIN, throughLight } from '../model/transmission';
import type { GlueStroke, PaperType, Project, Vec2 } from '../model/types';
import { getStyle } from '../model/styles';
import { effectiveDefault } from '../state/pieceDefaults';
import type { CandleInput, RenderInput, RenderLayer } from '../render/contracts';
import { mat3Apply, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type GLKit, type Mat3, type Program, type RenderTarget } from '../render/glkit';
import { surfaceForView } from '../render/deskPass';
import { liesOnMat } from '../render/deskSheet';
import { creaseRuns, takenAlong, type CreasePass } from '../render/creaseDraw';
import type { PieceCache } from '../render/resources';
import { resolvePrintMode, type Region } from '../render/Renderer';
import { FULLSCREEN_VS } from '../render/shaders/finish';
import { PIECE_VS } from '../render/shaders/piece';
import { paperGrainAngle } from '../render/paperGrainAngle';
import { GLUE_TRANSLUCENCY, clamp, hash01, hexToRgb, matScale } from '../render/util';
import { hashSeed, Rng } from '../util/random';
import { paintFlat, paintShine } from './flat';
import { tissueRings } from './tissue';
import type { Flame } from './flame';
import { BURN_FS, CARD_FS, CREASES_FS, DESK_FS, FLAT_FS, HOLE_FS, INK_FS, LIGHT_BENT_FS, LIGHT_FS, SEEN_FS, SHEET_FS, SMEAR_FS, TISSUE_FS, WINDOW_FS } from './shaders';

/** How much the lines of laid paper show against the light. */
const laidOf = (paper: PaperType): number => (paper.id === 'laid' ? 0.13 : 0);

export interface CandleHost {
  kit: GLKit;
  cache: PieceCache;
  float: boolean;
  noise(): WebGLTexture;
  picture(input: RenderInput): { tex: WebGLTexture; w: number; h: number } | null;
  creases(project: Project): ReturnType<CreasePass['sheet']>;
  /** Tells the program where a card with a shape ends (shaders/cardTear.ts). `scale`: target px per card px. */
  outline(p: Program, project: Project, scale: number): void;
  /** The card's cocoa stain as the flat picture multiplies by it; null on a clean card. */
  spill(project: Project): WebGLTexture | null;
  /** The card's burn as a texture over the card (rgb multiplies, a = hole); null for a card that was never on fire. */
  burn(project: Project): WebGLTexture | null;
}
interface Target {
  acc: RenderTarget;
  w: number;
  h: number;
}
interface Kept {
  day: RenderTarget;
  T: RenderTarget;
}

const lin = (hex: string): [number, number, number] => hexToRgb(hex).map((v) => Math.pow(v, 2.2)) as [number, number, number];
/** Mean colour of the table under the card (sRGB): seen in an open window, in the card's own shade. */
const TABLE: Record<string, string> = { wood: '#8a6343', 'dark-wood': '#452d22', 'grey-paper': '#898886', linen: '#b9ad98', 'kraft-desk': '#a98357', felt: '#7a2c30', none: '#5b5048' };
/** ... and of the mat on screen, its thin lines in it: for a card that lies on it, and one shown without a table. */
const matColour = ({ workSurface, project }: RenderInput): number[] => {
  const { colour, ink } = surfaceForView(workSurface, project.canvas).mat;
  return colour.map((v, i) => v + 0.05 * (ink[i] - v));
};
const LAMP_MIN_Z = 0.25;
/** The slider: dim to bright, 1 in the middle. */
const flameLight = (light: number): number => 0.4 + 1.2 * clamp(light, 0, 1);

/**
 * The camera at night: a card that lets little light through gets a longer exposure, up to about a stop and a quarter. Office paper
 * (T 0.14) is the reference. What comes through stays the paper's own number: 200 g card with a flame 5 cm behind it is about
 * as bright as a dimmed phone, 5000 lx x 0.04 / pi = 64 cd/m2.
 */
export const nightExposure = (through: number): number => clamp(Math.pow(0.14 / Math.max(through, 1e-3), 0.7), 1, 2.5);

interface Smear {
  tex: WebGLTexture;
  w: number;
  h: number;
  m: Mat3;
}

export class CandlePass {
  private smears = new Map<GlueStroke, { key: string; map: Smear | null }>();
  private scraps = new Map<string, { key: string; tex: WebGLTexture; m: Mat3; w: number; h: number; seed: [number, number] } | null>();
  private kept = new Map<RenderTarget, Kept>();
  private flats = new Map<string, { key: unknown[]; tex: WebGLTexture | null }>();
  private inks = new Map<string, WebGLTexture>();

  /** A crumpled card whose edge is wavy in the picture already: the way back to the flat card, as a texture. */
  bent: { edge: CreaseEdge; tex: WebGLTexture } | null = null;

  constructor(private host: CandleHost) {}

  // ---------------------------------------------------------------- the two passes
  /** After the picture of the card is in `t.acc`. `lamp`: towards the main light. */
  after(input: RenderInput, c: CandleInput, reg: Region, t: Target, lamp: readonly number[], flame: Flame): void {
    this.state();
    if (c.windows.length) this.windows(input, c, reg, t, lamp);
    if (c.lit) {
      this.filter(input, c, reg, t);
      this.light(input, c, reg, t, flame);
    }
    this.leave();
  }

  /** The same picture with the flame as it is now. False when the picture is not kept (the caller draws it again). */
  relight(input: RenderInput, c: CandleInput, reg: Region, t: Target, flame: Flame): boolean {
    if (!this.kept.has(t.acc)) return false;
    this.state();
    this.light(input, c, reg, t, flame);
    this.leave();
    return true;
  }

  /** The desk round the card, on screen: multiplied down over what is there. */
  desk(vp: [number, number], view: { panX: number; panY: number; zoom: number; dpr: number }, project: Project, light: number, flame: Flame): void {
    const { kit } = this.host;
    const gl = kit.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    kit.program('candle-desk', FULLSCREEN_VS, DESK_FS).use()
      .f('u_vp', ...vp).f('u_view', view.panX, view.panY, view.zoom, view.dpr)
      .f('u_card', project.canvas.widthPx, project.canvas.heightPx).f('u_pxPerMm', project.canvas.dpi / 25.4);
    const p = kit.program('candle-desk', FULLSCREEN_VS, DESK_FS).f('u_add', 0);
    this.host.outline(p, project, view.zoom * view.dpr);
    kit.drawQuad();
    const k = flameLight(light) * flame.k;
    gl.blendColor(k, k, k, 1);
    gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE);
    p.f('u_add', 1);
    kit.drawQuad();
    gl.disable(gl.BLEND);
  }

  drop(acc: RenderTarget): void {
    const k = this.kept.get(acc);
    k?.day.dispose();
    k?.T.dispose();
    this.kept.delete(acc);
  }

  /** The candle is out: gives back what only it needs. */
  rest(): void {
    for (const a of [...this.kept.keys()]) this.drop(a);
  }

  dispose(): void {
    const gl = this.host.kit.gl;
    this.rest();
    for (const f of this.flats.values()) if (f.tex) gl.deleteTexture(f.tex);
    for (const t of this.inks.values()) gl.deleteTexture(t);
    for (const s of this.smears.values()) if (s.map) gl.deleteTexture(s.map.tex);
    for (const s of this.scraps.values()) if (s) gl.deleteTexture(s.tex);
    this.flats.clear();
    this.inks.clear();
    this.smears.clear();
    this.scraps.clear();
  }

  // ---------------------------------------------------------------- helpers
  private state(): void {
    const gl = this.host.kit.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
  }

  private leave(): void {
    const gl = this.host.kit.gl;
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private target(w: number, h: number, float = this.host.float): RenderTarget {
    const { gl } = this.host.kit;
    return this.host.kit.target(w, h, [float ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
  }

  private quad(p: Program, view: Mat3, m: Mat3, w: number, h: number): Program {
    return p.use().mat3('u_view', view).mat3('u_piece', m).f('u_texSize', w, h).f('u_quadMin', 0, 0).f('u_quadMax', w, h);
  }

  private viewOf(reg: Region): Mat3 {
    const cw = reg.cx1 - reg.cx0, ch = reg.cy1 - reg.cy0;
    return mat3Mul(mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / cw, 2 / ch)), mat3Translate(-reg.cx0, -reg.cy0));
  }

  /** What a piece's paper is, for the light: its transmittance, dye and colour. */
  private paperOf(rl: RenderLayer, piece: BuiltPiece): { par: [number, number, number, number]; base: [number, number, number, number]; tint: [number, number, number]; gain: number } {
    const { look, paper } = piece;
    const { T, dyePower, cv } = throughLight(paper, look.paper.thicknessMm);
    const l = rl.layer;
    // (the renderer's own rule: a coloured shape in silhouette print is cut from paper of its colour)
    const plain = resolvePrintMode(look.paper, paper) === 'silhouette';
    const fill = plain && paper.dyedThrough && !l.look.paper?.tint && l.kind === 'shape' && l.fill.kind === 'color' ? l.fill.color : null;
    const base = lin(fill ?? look.paper.tint ?? paper.baseColor);
    const under: [number, number, number] = look.paper.tint && !plain ? lin(look.paper.tint) : [1, 1, 1];
    const opaque = paper.metallic || paper.id === 'glitter';
    return {
      par: [opaque ? 0 : T, dyePower, cv, clamp(l.opacity ?? 1, 0, 1)],
      base: [...base, plain ? 1 : 0],
      tint: under,
      gain: piece.glue ? GLUE_GAIN * GLUE_TRANSLUCENCY[look.glue.type] * (0.6 + 0.4 * clamp(look.glue.amount, 0, 1)) * (0.3 + 0.7 * paper.inkAbsorption) : 0,
    };
  }

  private pieceTex(piece: BuiltPiece, project: Project) {
    return this.host.cache.bare(piece, Math.min(320, Math.ceil((12 * project.canvas.dpi) / 25.4))); // (the same padding as the renderer's own call: one upload per piece)
  }

  private matrix(rl: RenderLayer, piece: BuiltPiece): Mat3 {
    return mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y));
  }

  /** The scrap of tissue behind a window, as it was cut (tissue.ts) and laid: whoever is less handy lays it on more crookedly. */
  private scrap(project: Project, rl: RenderLayer) {
    const pieces = rl.built?.pieces ?? [];
    if (!pieces.length) return null;
    const k = project.canvas.dpi / 25.4;
    const look = pieces[0].look, skill = effectiveDefault(project, 'skill');
    const id = rl.layer.id, key = [k, rl.layer.seed, skill, look.cut.roughness, ...rl.layerMatrix, ...pieces.map((p) => p.version)].join('|');
    const old = this.scraps.get(id);
    if (old?.key === key) return old;
    const { kit } = this.host;
    if (old) kit.gl.deleteTexture(old.tex);
    // the hole as it lies on the card, mm
    const hole = pieces.flatMap((p) => p.rings).map((r) => r.map(([x, y]) => { const q = mat3Apply(rl.layerMatrix, x, y); return [q[0] / k, q[1] / k] as Vec2; }));
    const seed = hashSeed(rl.layer.seed, 'tissue');
    const rings = tissueRings(hole, look, skill, seed);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (!(x1 > x0)) { this.scraps.set(id, null); return null; }
    x0 -= 0.5; y0 -= 0.5; x1 += 0.5; y1 += 0.5;
    const res = Math.min(12, 1600 / Math.max(x1 - x0, y1 - y0));
    const c = new OffscreenCanvas(Math.ceil((x1 - x0) * res), Math.ceil((y1 - y0) * res)), g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
    g.beginPath();
    for (const r of rings) { r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
    g.fillStyle = '#fff';
    g.fill();
    const rng = new Rng(seed);
    const sd = taskSkill(skill, 'place.piece').measures.rotSdDeg.value;
    // (never so far round that the scrap no longer covers the hole)
    const most = 2.5 / (0.5 * Math.hypot(x1 - x0, y1 - y0));
    const turn = clamp((rng.float() * 2 - 1) * 1.5 * sd * (Math.PI / 180), -most, most);
    const m = mat3Mul(mat3Mul(mat3Mul(mat3Translate(((x0 + x1) / 2) * k, ((y0 + y1) / 2) * k), mat3Rotate(turn)), mat3Translate((-(x1 - x0) / 2) * k, (-(y1 - y0) / 2) * k)), mat3Scale(k / res, k / res));
    const made = { key, tex: kit.texture({ width: c.width, height: c.height, source: c, mipmap: true }), m, w: c.width, h: c.height, seed: [rng.float() * 200, rng.float() * 200] as [number, number] };
    this.scraps.set(id, made);
    return made;
  }

  private tissue(project: Project, view: Mat3, rl: RenderLayer, color: string, day: boolean): void {
    const s = this.scrap(project, rl);
    if (!s) return;
    const paper = getPaperType('tissue');
    const { T, dyePower, cv } = throughLight(paper);
    this.quad(this.host.kit.program('candle-tissue', PIECE_VS, TISSUE_FS), view, s.m, s.w, s.h)
      .tex('u_noise', this.host.noise()).tex('u_cut', s.tex).f('u_seed', ...s.seed).f('u_paper', T, dyePower, cv, 1).f('u_base', ...lin(color), 1)
      .f('u_pxPerMm', project.canvas.dpi / 25.4).f('u_day', day ? 1 : 0);
    this.host.kit.drawQuad();
  }

  /** Tape and craft things of these layers as one picture of the card (kept while they stay the same). */
  private flat(project: Project, layers: readonly RenderLayer[], what: 'stop' | 'cover' | 'shine', slot: string): WebGLTexture | null {
    // (who covers a hole matters as much as the holes: a card without any keys on nothing)
    const holed = what === 'shine' && layers.some((r) => r.built?.craft?.holes) ? layers : [];
    const list = what === 'shine' ? [] : layers.map((r) => r.layer).filter((l) => l.kind === 'tape' || l.kind === 'craft');
    const name = `${what}:${slot}`;
    const key = [project.canvas, ...list, ...holed.flatMap((r) => [r.built, r.layer])];
    const old = this.flats.get(name);
    if (old && old.key.length === key.length && old.key.every((v, i) => v === key[i])) return old.tex;
    const gl = this.host.kit.gl;
    if (old?.tex) gl.deleteTexture(old.tex);
    const c = what === 'shine' ? (holed.length ? paintShine(project, holed) : null) : list.length ? paintFlat(project, list, what) : null;
    const tex = c ? this.host.kit.texture({ width: c.width, height: c.height, source: c, mipmap: true }) : null;
    this.flats.set(name, { key, tex });
    return tex;
  }

  private drawFlat(project: Project, view: Mat3, tex: WebGLTexture): void {
    this.quad(this.host.kit.program('candle-flat', PIECE_VS, FLAT_FS), view, mat3Translate(0, 0), project.canvas.widthPx, project.canvas.heightPx).tex('u_flat', tex);
    this.host.kit.drawQuad();
  }

  private hole(project: Project, view: Mat3, reg: Region, rl: RenderLayer): void {
    const p = this.host.kit.program('candle-hole', PIECE_VS, HOLE_FS);
    for (const piece of rl.built?.pieces ?? []) {
      if (piece.ink) continue;
      const m = this.matrix(rl, piece);
      this.quad(p, view, m, piece.width, piece.height).tex('u_fields', this.pieceTex(piece, project).fields).f('u_k', reg.scale * matScale(m)).f('u_card', project.canvas.widthPx, project.canvas.heightPx);
      this.host.kit.drawQuad();
    }
  }

  // ---------------------------------------------------------------- 1. windows by day
  private windows(input: RenderInput, c: CandleInput, reg: Region, t: Target, lamp: readonly number[]): void {
    const { kit } = this.host;
    const gl = kit.gl;
    const { project } = input;
    const view = this.viewOf(reg);
    const k = project.canvas.dpi / 25.4;
    const see = this.target(t.w, t.h, false);
    try {
      see.bind();
      const tc = liesOnMat(project) ? matColour(input) : hexToRgb(TABLE[project.background.surface] ?? TABLE.wood);
      gl.clearColor(tc[0] * 0.8, tc[1] * 0.8, tc[2] * 0.8, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      if (!c.print) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const seen = kit.program('candle-seen', PIECE_VS, SEEN_FS);
        for (const rl of c.behind) for (const piece of rl.built?.pieces ?? []) {
          if (piece.ink) continue;
          const tex = this.pieceTex(piece, project), m = this.matrix(rl, piece), pp = this.paperOf(rl, piece);
          this.quad(seen, view, m, piece.width, piece.height).tex('u_albedo', tex.albedo).tex('u_fields', tex.fields)
            .f('u_k', reg.scale * matScale(m)).f('u_opacity', pp.par[3]).f('u_base', ...pp.base);
          kit.drawQuad();
        }
        for (const w of c.windows) if (w.tissue) this.tissue(project, view, w.rl, w.tissue, true);
      }
      const L = [lamp[0], lamp[1], Math.max(lamp[2] ?? 1, LAMP_MIN_Z)];
      const thick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
      for (const [i, w] of c.windows.entries()) {
        // what is glued over the window later hides it
        const above = input.layers.slice(w.at);
        see.bind();
        gl.colorMask(false, false, false, true);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (above.length) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
          for (const rl of above) this.hole(project, view, reg, rl);
          const cover = this.flat(project, above, 'cover', `w${i}`);
          if (cover) this.drawFlat(project, view, cover);
        }
        gl.colorMask(true, true, true, true);
        t.acc.bindDrawBuffers([true, false]);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        // the tissue is glued to the back of the card; without it the eye goes down to the table
        const deep = thick + (w.tissue ? 0.1 : 0.9);
        const p = kit.program('candle-window', PIECE_VS, WINDOW_FS);
        for (const piece of w.rl.built?.pieces ?? []) {
          const tex = this.pieceTex(piece, project), m = this.matrix(w.rl, piece), s = matScale(m);
          // canvas offset towards the lamp -> texels
          const ox = (L[0] / L[2]) * deep * k, oy = (L[1] / L[2]) * deep * k;
          const det = m[0] * m[4] - m[1] * m[3] || 1;
          this.quad(p, view, m, piece.width, piece.height).tex('u_fields', tex.fields).tex('u_see', see.textures[0])
            .f('u_k', reg.scale * s).f('u_mmPerTex', s / k).f('u_toLamp', (m[4] * ox - m[3] * oy) / det, (-m[1] * ox + m[0] * oy) / det)
            .f('u_deepMm', deep).f('u_print', c.print ? 1 : 0).f('u_card', project.canvas.widthPx, project.canvas.heightPx);
          kit.drawQuad();
        }
      }
    } finally {
      gl.colorMask(true, true, true, true);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      see.dispose();
    }
  }

  // ---------------------------------------------------------------- 2. the candle
  /** How much of the flame's light comes through at every pixel. */
  private filter(input: RenderInput, c: CandleInput, reg: Region, t: Target): void {
    const { kit } = this.host;
    const gl = kit.gl;
    const { project } = input;
    let kept = this.kept.get(t.acc);
    if (!kept) this.kept.set(t.acc, (kept = { day: this.target(t.w, t.h), T: this.target(t.w, t.h) }));
    // the day picture
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, kept.day.fbo);
    gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);

    const view = this.viewOf(reg);
    const { widthPx: W, heightPx: H } = project.canvas;
    const k = project.canvas.dpi / 25.4;
    kept.T.bind();
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.card(input, view, W, H, k);
    gl.enable(gl.BLEND);
    if (project.crease) this.creases(project, view, W, H, k);
    if (project.spill) this.stained(project, view, W, H);
    if (project.burn) this.burnt(project, view, W, H);
    let from = 0;
    c.windows.forEach((w, i) => {
      this.sheets(input, input.layers.slice(from, w.at), view, reg, `f${i}`);
      from = w.at;
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.hole(project, view, reg, w.rl);
    });
    this.sheets(input, input.layers.slice(from), view, reg, 'top');
    // light through needle holes, over everything that lies on the card (what covers a hole is told by paintShine)
    const shine = this.flat(project, input.layers, 'shine', 'all');
    if (shine) {
      // (alpha: 1 less the hole, a note for the light pass of where the flame may play on a hole of its own)
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      this.drawFlat(project, view, shine);
    }
    // behind the card: everything there is in the way of the light, whatever lies in front (a product has no order)
    this.sheets(input, c.behind, view, reg, 'behind');
    if (project.crease) this.movedCreases(input, c, view, reg, k);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    for (const w of c.windows) if (w.tissue) this.tissue(project, view, w.rl, w.tissue, false);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, kept.T.textures[0]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private card(input: RenderInput, view: Mat3, W: number, H: number, k: number): void {
    const { kit } = this.host;
    const { background: b } = input.project;
    const paper: PaperType = getPaperType(b.paper.type);
    const { T, dyePower, cv } = throughLight(paper, b.paper.thicknessMm);
    const img = this.host.picture(input);
    const r = img ? pictureRect(img.w, img.h, W, H, framingOf(b)) : null;
    this.quad(kit.program('candle-card', PIECE_VS, CARD_FS), view, mat3Translate(0, 0), W, H)
      .tex('u_noise', this.host.noise()).tex('u_img', img ? img.tex : this.host.cache.dummyTex())
      .f('u_hasImg', img ? 1 : 0).f('u_imgMap', ...((r ? [r.x, r.y, 1 / r.w, 1 / r.h] : [0, 0, 1, 1]) as [number, number, number, number]))
      .f('u_laid', W >= H ? 1 : 0, W >= H ? 0 : 1, laidOf(paper)).f('u_seed', 11, 47).f('u_paper', paper.metallic ? 0 : T, dyePower, cv, 1).f('u_base', ...lin(img ? b.paper.tint ?? paper.baseColor : b.color), 1).f('u_pxPerMm', k);
    kit.drawQuad();
  }

  /** A card that was crumpled (crumple/): every facet stands at its own angle to the flame, and the folds let less through. */
  private creases(project: Project, view: Mat3, W: number, H: number, k: number): void {
    const { kit } = this.host;
    const s = this.host.creases(project);
    if (!s) return;
    kit.gl.blendFunc(kit.gl.DST_COLOR, kit.gl.ZERO);
    this.quad(kit.program('candle-creases', PIECE_VS, CREASES_FS), view, mat3Translate(0, 0), W, H)
      .tex('u_map', s.tex).mat3('u_toMap', s.toMap).f('u_turn', ...s.turn).f('u_relief', s.relief).f('u_pxPerMm', k).f('u_flame', W * 0.5, H * 0.6)
      .tex('u_fields', this.host.cache.dummyTex()).f('u_k', 0);
    kit.drawQuad();
  }

  /** A creased piece that lies somewhere else now takes its folds along (as by day, render/creaseDraw.ts). */
  private movedCreases(input: RenderInput, c: CandleInput, view: Mat3, reg: Region, k: number): void {
    const { kit } = this.host;
    const { project } = input;
    const at = project.crease!.at;
    const layers = [...input.layers, ...c.behind];
    const moved = creaseRuns(at, layers.map((rl) => rl.layer)).filter((r) => r.moved);
    const s = moved.length ? this.host.creases(project) : null;
    if (!s) return;
    const { widthPx: W, heightPx: H } = project.canvas;
    kit.gl.blendFunc(kit.gl.DST_COLOR, kit.gl.ZERO);
    for (const run of moved) {
      const rl = layers[run.from];
      const along = takenAlong(s.toMap, s.turn, run.moved!);
      for (const piece of rl.built?.pieces ?? []) {
        if (piece.ink) continue;
        const tex = this.pieceTex(piece, project), m = this.matrix(rl, piece);
        this.quad(kit.program('candle-creases', PIECE_VS, CREASES_FS), view, m, piece.width, piece.height)
          .tex('u_map', s.tex).mat3('u_toMap', along.toMap).f('u_turn', ...along.turn).f('u_relief', s.relief).f('u_pxPerMm', k).f('u_flame', W * 0.5, H * 0.6)
          .tex('u_fields', tex.fields).f('u_k', reg.scale * matScale(m));
        kit.drawQuad();
      }
    }
  }

  /** A cocoa stain stops more of the light than it looks to by day (as a scorch does; no holes: the alpha is opaque). */
  private stained(project: Project, view: Mat3, W: number, H: number): void {
    const { kit } = this.host;
    const gl = kit.gl;
    const tex = this.host.spill(project);
    if (!tex) return;
    const p = this.quad(kit.program('candle-burn', PIECE_VS, BURN_FS), view, mat3Translate(0, 0), W, H).tex('u_burn', tex).f('u_card', W, H);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.f('u_pass', 0);
    kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Holes and scorched paper of a card that was on fire. (Pieces have theirs in their own pictures.) */
  private burnt(project: Project, view: Mat3, W: number, H: number): void {
    const { kit } = this.host;
    const gl = kit.gl;
    const tex = this.host.burn(project);
    if (!tex) return;
    const p = this.quad(kit.program('candle-burn', PIECE_VS, BURN_FS), view, mat3Translate(0, 0), W, H).tex('u_burn', tex).f('u_card', W, H);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.f('u_pass', 0);
    kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p.f('u_pass', 1);
    kit.drawQuad();
  }

  private sheets(input: RenderInput, layers: readonly RenderLayer[], view: Mat3, reg: Region, slot: string): void {
    const { kit } = this.host;
    const gl = kit.gl;
    const { project } = input;
    const k = project.canvas.dpi / 25.4;
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    for (const rl of layers) {
      for (const piece of rl.built?.pieces ?? []) {
        if (piece.ink) {
          this.ink(input, rl, piece, view);
          continue;
        }
        const tex = this.pieceTex(piece, project), m = this.matrix(rl, piece), pp = this.paperOf(rl, piece);
        // (the way of its grain on the card: as Renderer, which lays the same sheet)
        const ga = paperGrainAngle(piece, hash01(rl.layer.id, 'grain') < 0.5 ? 0 : Math.PI / 2), gx = Math.cos(ga) / matScale(m), gy = Math.sin(ga) / matScale(m);
        this.quad(kit.program('candle-sheet', PIECE_VS, SHEET_FS), view, m, piece.width, piece.height)
          .tex('u_noise', this.host.noise()).tex('u_albedo', tex.albedo).tex('u_fields', tex.fields).tex('u_glue', tex.glue ?? this.host.cache.dummyTex())
          .f('u_laid', m[0] * gx + m[3] * gy, m[1] * gx + m[4] * gy, laidOf(piece.paper)).f('u_seed', piece.seed % 199, piece.seed % 157).f('u_k', reg.scale * matScale(m)).f('u_pxPerMm', k)
          .f('u_paper', ...pp.par).f('u_base', ...pp.base).f('u_tint', ...pp.tint).f('u_glueGain', tex.glue ? pp.gain : 0)
          .f('u_card', project.canvas.widthPx, project.canvas.heightPx);
        kit.drawQuad();
      }
    }
    const stop = this.flat(project, layers, 'stop', slot);
    if (stop) this.drawFlat(project, view, stop);
    gl.blendFunc(gl.DST_COLOR, gl.ONE);
    for (const rl of layers) if (rl.layer.kind === 'glue') this.smear(project, rl, view);
  }

  /** Glue laid by hand, with the marks and the thickness of its own map: the one the day picture is drawn from. */
  private smear(project: Project, rl: RenderLayer, view: Mat3): void {
    const l = rl.layer;
    if (l.kind !== 'glue') return;
    const gain = GLUE_GAIN * GLUE_TRANSLUCENCY[l.glue] * clamp(l.opacity ?? 1, 0, 1);
    if (!(gain > 0)) return;
    const { kit } = this.host;
    const k = project.canvas.dpi / 25.4;
    const mess = glueLayerMess({ project, style: getStyle(project.styleId) }, l);
    const skill = l.laid ? l.laid.skill : effectiveDefault(project, 'skill');
    l.strokes.forEach((s, i) => {
      const key = [l.glue, l.seed, i, k, mess, skill, !!l.wet, l.laid?.film ?? 0].join('|');
      let hit = this.smears.get(s);
      if (hit?.key !== key) {
        if (hit?.map) kit.gl.deleteTexture(hit.map.tex);
        const sm = buildStrokeMap(l.glue, s, k, hashSeed(l.seed, i), mess, skill, l.wet, !!l.laid?.film);
        hit = { key, map: sm && { tex: kit.texture({ width: sm.w, height: sm.h, data: new Uint8Array(sm.data.buffer, sm.data.byteOffset, sm.data.byteLength), mipmap: true }), w: sm.w, h: sm.h, m: mat3Mul(mat3Translate(sm.x0, sm.y0), mat3Scale(sm.cell, sm.cell)) } };
        this.smears.set(s, hit);
        for (const [o, old] of this.smears) {
          if (this.smears.size <= 128) break;
          if (old.map) kit.gl.deleteTexture(old.map.tex);
          this.smears.delete(o);
        }
      }
      if (!hit.map) return;
      const { tex, w, h, m } = hit.map;
      this.quad(kit.program('candle-smear', PIECE_VS, SMEAR_FS), view, mat3Mul(rl.layerMatrix, m), w, h).tex('u_map', tex)
        .f('u_gain', gain).f('u_heightMm', glueHeightMm(l.glue)).f('u_card', project.canvas.widthPx, project.canvas.heightPx);
      kit.drawQuad();
    });
  }

  /** Writing and drawing stops light too. (Drawn on a piece, it goes where that piece goes.) */
  private ink(input: RenderInput, rl: RenderLayer, piece: BuiltPiece, view: Mat3): void {
    const { kit } = this.host;
    const { on } = piece.ink!;
    let m = this.matrix(rl, piece);
    if (on) {
      const host = input.layers.find((x) => x.layer.id === on.id);
      if (!host?.built || !rl.built) return;
      const s = rl.built.buildScale, hs = host.built.buildScale;
      m = mat3Mul(mat3Mul(mat3Mul(mat3Mul(host.layerMatrix, mat3Scale(hs, hs)), Float32Array.from(on.m)), mat3Scale(1 / s, 1 / s)), mat3Translate(piece.x, piece.y));
    }
    let tex = this.inks.get(piece.version);
    if (!tex) {
      const d = piece.albedo.data;
      tex = kit.texture({ width: piece.width, height: piece.height, data: new Uint8Array(d.buffer, d.byteOffset, d.byteLength), mipmap: true });
      this.inks.set(piece.version, tex);
      for (const [v, old] of this.inks) {
        if (this.inks.size <= 200) break;
        kit.gl.deleteTexture(old);
        this.inks.delete(v);
      }
    }
    this.quad(kit.program('candle-ink', PIECE_VS, INK_FS), view, m, piece.width, piece.height).tex('u_ink', tex).f('u_soaks', piece.ink!.multiply ? 1 : 0).f('u_opacity', clamp(rl.layer.opacity ?? 1, 0, 1));
    kit.drawQuad();
  }

  private light(input: RenderInput, c: CandleInput, reg: Region, t: Target, flame: Flame): void {
    const { kit } = this.host;
    const { canvas } = input.project;
    const kept = this.kept.get(t.acc)!;
    const k = canvas.dpi / 25.4;
    t.acc.bindDrawBuffers([true, false]);
    const { bent } = this;
    const p = (bent ? kit.program('candle-light-bent', FULLSCREEN_VS, LIGHT_BENT_FS) : kit.program('candle-light', FULLSCREEN_VS, LIGHT_FS)).use();
    if (bent) p.tex('u_edge', bent.tex).f('u_cardMm', bent.edge.widthMm, bent.edge.heightMm).f('u_outMm', OUT_MM);
    p.tex('u_day', kept.day.textures[0]).tex('u_T', kept.T.textures[0])
      .f('u_map', reg.cx0, reg.cy0, (reg.cx1 - reg.cx0) / reg.w, (reg.cy1 - reg.cy0) / reg.h)
      .f('u_card', canvas.widthPx, canvas.heightPx).f('u_pxPerMm', k)
      .f('u_flame', canvas.widthPx * 0.5 + flame.x * k, canvas.heightPx * 0.6 + flame.y * k, flameLight(c.light) * flame.k, flame.lean)
      .f('u_waver', flame.x, flame.y, flame.k)
      .f('u_mip', Math.max(0, Math.log2(1.5 * k * reg.scale)))
      .f('u_expo', nightExposure(cardThrough(input.project)));
    this.host.outline(p, input.project, reg.scale);
    kit.drawQuad();
  }
}
