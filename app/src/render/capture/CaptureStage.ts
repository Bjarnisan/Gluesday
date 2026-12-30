/**
 * The capture stage (CAPTURE CONTRACT PART 7): what this build can render (CAPTURE_CAPS) and the GL side of the
 * optical chain (util 'lin' + pyramid, render-capture). The Renderer calls only OpticalCapture.run / buildGlow;
 * the parameters come from capture/uniforms.ts, the geometry from capture/plan.ts. OWNER: render agent.
 *
 * Passes of one optical capture (a viewport frame or one export tile):
 *   lin      util op 0: acc -> half-res linear rgb + CoC (RGBA16F), then generateMipmap   [gather / unsharp / glow]
 *   P1..P5   util op 1 (down13) from lin level 0                                        [glow, viewport only]
 *   U4..U1   util op 2 (up9): U_l = w_l P_l + tent(U_l+1) (U4 takes w5-weighted P5)       [glow, viewport only]
 *   final    render-capture at output resolution -> RGBA8
 * Exports with glow read U1 of ONE whole-frame prepass (buildGlow) in global frame coordinates, in every tile
 * (RV10; also single-tile exports, so every tiling sees the same glare).
 */
import type { CaptureCaps } from '../contracts';
import type { CaptureFeature } from '../../model/capture';
import { GLKit, RenderTarget, type Program } from '../glkit';
import { CAPTURE_FS, CAPTURE_UTIL_FS, GRAIN_BAKE_FS, MARKS_FS, MARKS_VS } from '../shaders/capture';
import { NATIVE_FS, RASTER_FS, VIDEO_FS } from '../shaders/native';
import { FULLSCREEN_VS, PRESENT_VS } from '../shaders/finish';
import { PRESENT_LOOK_FS, PRESENT_LOOK_VIEW_FS } from '../shaders/screenLook';
import { SHIPPED_FEATURES } from './caps';
import { MARKS_TEX_W, MARK_FLOATS } from './marks';
import { GRAIN_N, grainField, grainMips } from './grain';
import { ATLAS_H, ATLAS_W, glyphAtlas } from './glyphs';
import { GLOW_LEVELS } from './plan';
import { LUT_SIZE, buildToneLut } from './toneLut';
import type { CaptureUniforms } from './uniforms';

const SHIPPED = SHIPPED_FEATURES;
/**
 * Controls of the shipped features the chain draws (captureUi ids). For the UI's `drawn` (captureCaps.ts; the test
 * ui/panels/__tests__/captureDrawn.test.ts checks every shipped control is listed). 'seed' = New variation (grain,
 * leaks, marks); 'wb.device' = "Like the real device" (DEVICE_WB, A4). The scanner bed and lid are drawn as the bed
 * surround and the lid colour / void (their lighting is still flat).
 */
export const CAPTURE_DRAWN: ReadonlySet<string> = new Set([
  'seed', 'wb.device',
  'scanner.showBed', 'scanner.lid',
  'clean.vignette', 'clean.grain',
  'camera.noise', 'camera.vignette', 'camera.depthOfField', 'camera.focus', 'camera.glow', 'camera.lens',
  // [A8] 2000s digicam (the noise / vignette / lens controls above are shared with the modern camera)
  'camera.body', 'camera.megapixels', 'camera.jpeg', 'camera.flash',
  'scanner.noise', 'scanner.depthBlur', 'scanner.sharpening',
  // [A7] marks pass, photocopy
  'scanner.dust', 'scanner.kind', 'scanner.copier', 'scanner.toner', 'scanner.grit', 'scanner.generations',
  // [A6]
  'phone.processing', 'phone.lowLight', 'phone.flash', 'phone.vignette',
  // [A5]
  'film.stock', 'film.grain', 'film.format', 'film.halation', 'film.fade', 'film.vignette', 'film.flash', 'film.push',
  'film.lightLeak', 'film.crossProcess', 'film.stamp', 'film.instant',
  // composite looks (shaders/screenLook.ts). Left out, so the UI hides them: vhs.sharpening, vhs.tape, crt.signal,
  // crt.refreshBand, retro.surround, render.light / depthOfField / focus, antique.border
  'vhs.wear', 'vhs.colourBleed', 'vhs.tracking', 'vhs.stamp', 'vhs.system', 'vhs.stampCorner', 'vhs.stampScale', 'vhs.stampFit', 'vhs.playOsd', 'vhs.recOsd', 'vhs.animate',
  'crt.screen', 'crt.scanlines', 'crt.mask', 'crt.curvature', 'crt.glow', 'crt.reflections',
  'retro.variant', 'retro.resolution', 'retro.palette', 'retro.dither', 'retro.ditherAmount', 'retro.outlines', 'retro.pixelShape', 'retro.light',
  'render.variant', 'render.backdrop', 'render.backdropColour', 'render.cleanliness',
  'antique.process', 'antique.toning', 'antique.age', 'antique.marks', 'antique.vignette', 'antique.sensitivity',
]);

let programsReady = false;
const idleReady = new Set<string>();
/** The Renderer reports when render-capture / render-capture-util are compiled (CAPTURE_CAPS.ready). */
export function setCaptureProgramsReady(on: boolean): void {
  programsReady = on;
}
/** [A7] [A8] The Renderer reports each compiled idle program (CAPTURE_IDLE_PROGRAMS_SRC). */
export function setIdleProgramReady(name: string): void {
  idleReady.add(name);
}
/** Idle programs a feature needs before the viewport draws it in full. */
export function idleProgramsFor(f: CaptureFeature): readonly string[] {
  if (f === 'camera.compact') return ['render-raster', 'render-video', 'render-capture-native'];
  // (a plain scan draws its dust with the marks program too, but without it is still a complete scan: not gated)
  if (f === 'scanner.photocopy') return ['render-capture-marks'];
  return [];
}

export const CAPTURE_CAPS: CaptureCaps & { drawn: ReadonlySet<string> } = {
  shipped: SHIPPED,
  ready: (f: CaptureFeature) => SHIPPED.has(f) && programsReady && idleProgramsFor(f).every((n) => idleReady.has(n)),
  drawn: CAPTURE_DRAWN,
};

/** [name, vertex, fragment] of the capture programs (Renderer RENDER_PROGRAMS; all warm with the first frame [RV11]). */
export const CAPTURE_PROGRAMS_SRC: readonly [string, string, string][] = [
  ['render-capture', FULLSCREEN_VS, CAPTURE_FS],
  ['render-capture-util', FULLSCREEN_VS, CAPTURE_UTIL_FS],
  ['render-grain-bake', FULLSCREEN_VS, GRAIN_BAKE_FS],
];

/**
 * [A7] [A8] 'idle' programs (contract CAPTURE_PROGRAMS): NOT in the first-frame warm-up. The Renderer compiles them
 * asynchronously when the current capture needs one (the frame is drawn without that stage until it is ready, then
 * the settle hook re-renders); exports compile them synchronously.
 */
export const CAPTURE_IDLE_PROGRAMS_SRC: readonly [string, string, string][] = [
  ['render-capture-marks', MARKS_VS, MARKS_FS],
  ['render-raster', FULLSCREEN_VS, RASTER_FS],
  ['render-video', FULLSCREEN_VS, VIDEO_FS],
  ['render-capture-native', FULLSCREEN_VS, NATIVE_FS],
  // the VHS / CRT screen look on the card in the view (NFR-122): the two sizes it is shown at
  ['render-present-look', PRESENT_VS, PRESENT_LOOK_FS],
  ['render-present-view-look', PRESENT_VS, PRESENT_LOOK_VIEW_FS],
];

/** The scene the capture reads (acc colour + height) and where its pixels sit in the frame. */
export interface CaptureInput {
  acc: RenderTarget;
  /** Target size (px) of acc / out. */
  w: number;
  h: number;
  /** Target px of this tile's origin in the frame (0 for the viewport). */
  tileX: number;
  tileY: number;
  /** Frame size (target px). */
  fullW: number;
  fullH: number;
  /** Target px to add to g where this frame's own glare is looked up: its tile origin is another frame's (Region.rest). */
  glowShift?: [number, number];
  seed: number;
}

/** The glare to use: this frame's own pyramid ('own') or a prepass U1 sampled at g * map.xy + map.zw. */
export type GlowSource = 'own' | { tex: WebGLTexture; map: [number, number, number, number] } | null;

interface Level {
  w: number;
  h: number;
  t: RenderTarget;
}

interface Lin {
  w: number;
  h: number;
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

export class OpticalCapture {
  private lut: { tex: WebGLTexture; key: string; zero: [number, number, number] } | null = null;
  private lin: Lin | null = null;
  /** The same for the glare prepass (buildGlow): a small one of its own, or the two sizes would throw each other out at every step of a drag. */
  private linPre: Lin | null = null;
  private pyr: { w: number; h: number; P: Level[]; U: Level[] } | null = null;
  private grain: WebGLTexture | null = null;
  private glyphs: WebGLTexture | null = null;
  private marksTex: { key: string; tex: WebGLTexture } | null = null;
  /** Draw calls of the last run (diagnostics; harness `capture` stats). */
  lastDraws = 0;

  constructor(
    private kit: GLKit,
    private prog: (name: string) => Program,
    private dummy: () => WebGLTexture,
    private float: boolean,
  ) {}

  private fmt() {
    const gl = this.kit.gl;
    return this.float ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  }

  /**
   * [A5] The grain texture (capture/grain.ts), built once: the 'render-grain-bake' program into an RGBA16F target +
   * generateMipmap; without float colour buffers [RV21] the CPU mirror's level 0 and box mips, uploaded as float data
   * to RGBA16F (needs no extension). REPEAT, trilinear.
   */
  grainTexture(): WebGLTexture {
    if (this.grain) return this.grain;
    const kit = this.kit;
    const gl = kit.gl;
    const N = GRAIN_N;
    const tex = kit.texture({ width: N, height: N, internalFormat: gl.RGBA16F, format: gl.RGBA, type: this.float ? gl.HALF_FLOAT : gl.FLOAT, filter: gl.LINEAR, wrap: gl.REPEAT });
    if (this.float) {
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.viewport(0, 0, N, N);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      this.prog('render-grain-bake').use();
      kit.drawQuad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fbo);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    } else {
      const mips = grainMips(grainField(N), N);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      mips.forEach((d, l) => {
        const s = N >> l;
        gl.texImage2D(gl.TEXTURE_2D, l, gl.RGBA16F, s, s, 0, gl.RGBA, gl.FLOAT, d);
      });
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.grain = tex;
    return tex;
  }

  /** [A5] The stamp glyph atlas (capture/glyphs.ts), uploaded once. */
  private glyphTexture(): WebGLTexture {
    if (!this.glyphs) this.glyphs = this.kit.texture({ width: ATLAS_W, height: ATLAS_H, data: glyphAtlas(), filter: this.kit.gl.LINEAR });
    return this.glyphs;
  }

  private lutFor(u: CaptureUniforms): { tex: WebGLTexture; zero: [number, number, number] } {
    const L = buildToneLut(u.curve, u.grade, u.tone);
    if (this.lut && this.lut.key === L.key) return this.lut;
    const gl = this.kit.gl;
    if (this.lut) gl.deleteTexture(this.lut.tex);
    this.lut = { tex: this.kit.floatTexture(LUT_SIZE, 1, L.data, gl.LINEAR), key: L.key, zero: L.zero };
    return this.lut;
  }

  private linTarget(w: number, h: number, pre: boolean): Lin {
    const lw = Math.max(1, w >> 1);
    const lh = Math.max(1, h >> 1);
    const was = pre ? this.linPre : this.lin;
    if (was && was.w === lw && was.h === lh) return was;
    const gl = this.kit.gl;
    if (was) {
      gl.deleteFramebuffer(was.fbo);
      gl.deleteTexture(was.tex);
    }
    const f = this.fmt();
    const tex = this.kit.texture({ width: lw, height: lh, ...f, filter: gl.LINEAR });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const made = { w: lw, h: lh, tex, fbo };
    if (pre) this.linPre = made;
    else this.lin = made;
    return made;
  }

  private pyramid(w: number, h: number) {
    if (this.pyr && this.pyr.w === w && this.pyr.h === h) return this.pyr;
    this.freePyramid();
    const f = this.fmt();
    const P: Level[] = [];
    const U: Level[] = [];
    for (let l = 1; l <= GLOW_LEVELS; l++) {
      const lw = Math.max(1, Math.round(w / 2 ** (l + 1)));
      const lh = Math.max(1, Math.round(h / 2 ** (l + 1)));
      P.push({ w: lw, h: lh, t: this.kit.target(lw, lh, [f]) });
      if (l < GLOW_LEVELS) U.push({ w: lw, h: lh, t: this.kit.target(lw, lh, [f]) });
    }
    this.pyr = { w, h, P, U };
    return this.pyr;
  }

  private freePyramid(): void {
    if (!this.pyr) return;
    for (const l of [...this.pyr.P, ...this.pyr.U]) l.t.dispose();
    this.pyr = null;
  }

  private setCoc(p: Program, u: CaptureUniforms, s: CaptureInput): Program {
    const r = u.imgRect;
    const img = r[2] > r[0] && r[3] > r[1] ? r : [0, 0, s.fullW, s.fullH];
    return p
      .f('u_tileOrigin', s.tileX, s.tileY)
      .f('u_fullSize', s.fullW, s.fullH)
      .f('u_imgRect', img[0], img[1], img[2], img[3])
      .f('u_coc', ...u.coc)
      .f('u_coc2', ...u.coc2)
      .f('u_cocBase', u.cocBase);
  }

  /** util 'lin' of the scene (+ mips). */
  private linPass(s: CaptureInput, u: CaptureUniforms, pre = false): { tex: WebGLTexture; w: number; h: number } {
    const gl = this.kit.gl;
    const L = this.linTarget(s.w, s.h, pre);
    gl.bindFramebuffer(gl.FRAMEBUFFER, L.fbo);
    // the texture is sampled with mips later: render into level 0 with the base filter only
    gl.bindTexture(gl.TEXTURE_2D, L.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, L.w, L.h);
    const p = this.prog('render-capture-util').use();
    p.i('u_op', 0).tex('u_src', s.acc.textures[0]).tex('u_src2', s.acc.textures[1]).f('u_srcSize', s.w, s.h).f('u_w', 0, 0).f('u_linH', u.linH ? 1 : 0);
    this.setCoc(p, u, s);
    this.kit.drawQuad();
    this.lastDraws++;
    gl.bindTexture(gl.TEXTURE_2D, L.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex: L.tex, w: L.w, h: L.h };
  }

  /** Pyramid P1..P5 from lin level 0 and the weighted up chain: returns U1 (quarter resolution). */
  private glowChain(lin: { tex: WebGLTexture; w: number; h: number }, w: number, h: number, weights: number[]): Level {
    const gl = this.kit.gl;
    const pyr = this.pyramid(w, h);
    const p = this.prog('render-capture-util').use();
    p.i('u_op', 1);
    let src = lin.tex;
    let sw = lin.w;
    let sh = lin.h;
    for (const L of pyr.P) {
      L.t.bind();
      p.use().i('u_op', 1).tex('u_src', src).tex('u_src2', this.dummy()).f('u_srcSize', sw, sh);
      this.kit.drawQuad();
      this.lastDraws++;
      src = L.t.textures[0];
      sw = L.w;
      sh = L.h;
    }
    // U4 = w4 P4 + w5 tent(P5); U_l = w_l P_l + tent(U_l+1)
    let coarse: Level = pyr.P[GLOW_LEVELS - 1];
    let cw = weights[GLOW_LEVELS - 1];
    for (let l = GLOW_LEVELS - 2; l >= 0; l--) {
      const U = pyr.U[l];
      U.t.bind();
      p.use().i('u_op', 2).tex('u_src', coarse.t.textures[0]).tex('u_src2', pyr.P[l].t.textures[0]).f('u_srcSize', coarse.w, coarse.h).f('u_w', weights[l], cw);
      this.kit.drawQuad();
      this.lastDraws++;
      coarse = U;
      cw = 1;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return pyr.U[0];
  }

  /**
   * Whole-frame glare prepass of an export (RV10): `s` is the frame rendered at the prepass scale (padded to
   * alignPx). Returns U1 and its uv map for g in EXPORT frame px (exportFullW/H = the export frame size).
   * `keep`: a copy of U1 goes there and is returned instead (glowKeep: it outlives the next glare of another frame).
   */
  buildGlow(s: CaptureInput, u: CaptureUniforms, exportFullW: number, exportFullH: number, keep?: (w: number, h: number) => RenderTarget): { tex: WebGLTexture; map: [number, number, number, number] } {
    this.lastDraws = 0;
    const gl = this.kit.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    const lin = this.linPass(s, u, true);
    const U1 = this.glowChain(lin, s.w, s.h, u.glowWeights);
    let tex = U1.t.textures[0];
    if (keep) {
      const own = keep(U1.w, U1.h);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, U1.t.fbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, own.fbo);
      gl.blitFramebuffer(0, 0, U1.w, U1.h, 0, 0, U1.w, U1.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      tex = own.textures[0];
    }
    // export frame px -> prepass frame px (fullW/H ratio) -> U1 uv (U1 covers the padded prepass target)
    return { tex, map: [s.fullW / exportFullW / s.w, s.fullH / exportFullH / s.h, 0, 0] };
  }

  /** Draws only inside these boxes (target px), or everywhere. */
  private inBoxes(boxes: readonly (readonly number[])[] | null, draw: () => void): void {
    const gl = this.kit.gl;
    if (!boxes) return draw();
    gl.enable(gl.SCISSOR_TEST);
    for (const [x0, y0, x1, y1] of boxes) {
      gl.scissor(x0, y0, x1 - x0, y1 - y0);
      draw();
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  /** The optical capture of one frame / tile into `out` (RGBA8, same size as the scene). `boxes`: only these parts of it changed. */
  run(s: CaptureInput, out: RenderTarget, u: CaptureUniforms, glow: GlowSource, boxes: readonly (readonly number[])[] | null = null): void {
    if (boxes && !boxes.length) return;
    const kit = this.kit;
    const gl = kit.gl;
    this.lastDraws = 0;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    let lin: { tex: WebGLTexture; w: number; h: number } | null = null;
    let glowTex: WebGLTexture | null = null;
    let glowMap: [number, number, number, number] = [0, 0, 0, 0];
    const glowOn = u.glowAmt > 0 && !!glow;
    if (u.needsLin && (u.gather > 0 || u.sharp > 0 || u.edge[0] > 0 || (glowOn && glow === 'own'))) lin = this.linPass(s, u);
    const grainTex = u.fg[0] > 0 || u.copy[0] > 0 ? this.grainTexture() : this.dummy();
    const glyphTex = u.stampB[2] > 0 ? this.glyphTexture() : this.dummy();
    if (glowOn && glow === 'own' && lin) {
      glowTex = this.glowChain(lin, s.w, s.h, u.glowWeights).t.textures[0];
      glowMap = [1 / s.w, 1 / s.h, (s.glowShift?.[0] ?? 0) / s.w, (s.glowShift?.[1] ?? 0) / s.h];
    } else if (glowOn && glow && glow !== 'own') {
      glowTex = glow.tex;
      glowMap = glow.map;
    }
    const lut = this.lutFor(u);
    out.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    const p = this.prog('render-capture').use();
    p.tex('u_acc', s.acc.textures[0])
      .tex('u_height', s.acc.textures[1])
      .tex('u_lin', lin ? lin.tex : this.dummy())
      .tex('u_glow', glowTex ?? this.dummy())
      .tex('u_lut', lut.tex)
      .tex('u_grain', grainTex)
      .tex('u_glyphs', glyphTex)
      .f('u_targetSize', s.w, s.h)
      .f('u_linSize', lin ? lin.w : 1, lin ? lin.h : 1)
      .f('u_seed', s.seed)
      .f('u_gather', lin || u.gather > 1.5 ? u.gather : 0)
      .f('u_ca', u.ca)
      .f('u_edge', lin ? u.edge[0] : 0, u.edge[1], u.edge[2], u.edge[3])
      .f('u_edgeR', u.edgeR)
      .f('u_sharp', lin ? u.sharp : 0)
      .f('u_sharpLod', u.sharpLod)
      .f('u_sharpEnc', u.sharpEnc ? 1 : 0)
      .f('u_glowAmt', glowTex ? u.glowAmt : 0)
      .f('u_glowMap', ...glowMap)
      .f('u_glowTint', ...u.glowTint)
      .f('u_stamp', ...u.stamp)
      .f('u_stampB', ...u.stampB)
      .fv('u_stampC', u.stampC)
      .f('u_fg', ...u.fg)
      .f('u_fgC', ...u.fgC)
      .f('u_mottle', ...u.mottle)
      .f4v('u_leakA', u.leakA)
      .f4v('u_leakB', u.leakB)
      .f('u_border', ...u.border)
      .f('u_vig', ...u.vig)
      .f('u_vigG', u.vigG)
      .f('u_lamp', ...u.lamp)
      .f('u_depthDark', u.depthDark)
      .f('u_wb', ...u.wb)
      .mat3('u_mat', u.mat)
      .f('u_toneZero', ...lut.zero)
      .f('u_satEnc', u.satEnc)
      .f('u_noise', ...u.noise)
      .f('u_nShape', ...u.nShape)
      .f('u_nOff', ...u.nOff)
      .f('u_pg', ...u.pg)
      .f('u_dither', u.dither)
      .f('u_copy', u.copy[0], u.copy[1], u.copy[2], lin ? u.copy[3] : 0)
      .f('u_copyB', ...u.copyB);
    this.setCoc(p, u, s);
    this.inBoxes(boxes, () => kit.drawQuad());
    this.lastDraws++;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * [A7] The marks pass (render-capture-marks): `data` (capture/marks.ts, keyed by `key`) blended over `out`, canvas px
   * mapped to this target's px by map (target px = canvas px * xy + zw). The caller makes sure the program is ready.
   */
  marks(out: RenderTarget, data: Float32Array, key: string, map: [number, number, number, number], boxes: readonly (readonly number[])[] | null = null): void {
    const n = data.length / MARK_FLOATS;
    if (n <= 0 || (boxes && !boxes.length)) return;
    const kit = this.kit;
    const gl = kit.gl;
    if (!this.marksTex || this.marksTex.key !== key) {
      if (this.marksTex) gl.deleteTexture(this.marksTex.tex);
      const rows = Math.ceil((2 * n) / MARKS_TEX_W);
      const buf = new Float32Array(MARKS_TEX_W * rows * 4);
      buf.set(data);
      this.marksTex = { key, tex: kit.texture({ width: MARKS_TEX_W, height: rows, internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: buf, filter: gl.NEAREST }) };
    }
    out.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    this.prog('render-capture-marks').use().tex('u_marks', this.marksTex.tex).f('u_map', ...map).f('u_targetSize', out.width, out.height);
    gl.bindVertexArray(kit.quadVao);
    this.inBoxes(boxes, () => gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n));
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastDraws++;
  }

  /**
   * Bytes held now by the frame-sized targets of the chain (lane W2, gate G10's accounting counter): the half-resolution
   * 'lin' image with its mips and the glow pyramid (P1..P5, U1..U4). The fixed small textures (tone LUT, grain, glyphs,
   * marks) are not frame targets and are left out.
   */
  bytes(): { lin: number; glow: number; maxSingle: number } {
    const bpp = this.float ? 8 : 4;
    const of = (l: Lin | null) => (l ? Math.round((l.w * l.h * bpp * 4) / 3) : 0);
    const lin = of(this.lin) + of(this.linPre);
    let glow = 0;
    let maxSingle = Math.max(of(this.lin), of(this.linPre));
    if (this.pyr) for (const l of [...this.pyr.P, ...this.pyr.U]) {
      const b = l.w * l.h * bpp;
      glow += b;
      maxSingle = Math.max(maxSingle, b);
    }
    return { lin, glow, maxSingle };
  }

  dispose(): void {
    const gl = this.kit.gl;
    if (this.marksTex) gl.deleteTexture(this.marksTex.tex);
    this.marksTex = null;
    if (this.lut) gl.deleteTexture(this.lut.tex);
    this.lut = null;
    for (const l of [this.lin, this.linPre]) {
      if (!l) continue;
      gl.deleteFramebuffer(l.fbo);
      gl.deleteTexture(l.tex);
    }
    this.lin = this.linPre = null;
    this.freePyramid();
    if (this.grain) gl.deleteTexture(this.grain);
    if (this.glyphs) gl.deleteTexture(this.glyphs);
    this.grain = null;
    this.glyphs = null;
  }
}
