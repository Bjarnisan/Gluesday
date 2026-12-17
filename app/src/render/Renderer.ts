/**
 * Card compositor (WebGL2). OWNER: renderer agent.
 *
 * Pass structure (see render/contracts.ts):
 *   table surface (photo with showSurface) -> background card (paper shader, card edge, card shadow)
 *   for each layer bottom->top, each piece:
 *     glue underlay (gluePass) -> height-aware soft shadow (multiply) -> paper piece (colour + height)
 *     -> height copy -> piece overlay (gluePass)
 *   tape / glue-brush layers (gluePass)
 *   finish (clean / scan / photo) -> RGBA8 (mipmapped for the viewport)
 * present(): desk + card drop shadow + the finished image with pan/zoom.
 *
 * The accumulation colour is sRGB-ENCODED, premultiplied (RGBA16F when available, values may exceed 1
 * at specular highlights); attachment 1 is the height (mm above the table) premultiplied by coverage.
 */
import type { GluePassApi, LightInfo, PassContext, PieceGpu, RenderInput, RenderLayer } from './contracts';
import { GLKit, RenderTarget, mat3Invert, mat3Mul, mat3Scale, mat3Translate, mat3Apply, type Mat3, type Program } from './glkit';
import type { BuiltPiece } from '../build/types';
import type { CutToolId, PaperParams, PaperType, PrintModeId, Project, SurfaceKind } from '../model/types';
import { getPaperSurface, getPaperType } from '../model/papers';
import { PRINT_ID, TOOL_ID, clamp, hash01, hexToRgb, marginFillRgb, matRot, matScale } from './util';
import { ambientColor, computeLight, effectiveLighting, lightColor, lightNorm } from './light';
import { HEIGHT_FS, PIECE_FS, PIECE_VS } from './shaders/piece';
import { SHADOW_FS, SHADOW_VS } from './shaders/shadow';
import { TABLE_FS, TABLE_VS } from './shaders/surface';
import { BAKE_FS, CRUMPLE_BAKE_FS, FINISH_FS, FULLSCREEN_VS, PRESENT_FS, PRESENT_VS } from './shaders/finish';
import { PieceCache, bakeCrumpleTexture, bakePaperTexture, createNoiseTexture } from './resources';
import { glueCockleFactor } from '../glue/glueMap';

/** Every program the renderer uses: [name, vertex, fragment]. Biggest first (warmUp starts them in this order). */
export const RENDER_PROGRAMS: readonly [string, string, string][] = [
  ['render-piece', PIECE_VS, PIECE_FS],
  ['render-table', TABLE_VS, TABLE_FS],
  ['render-present', PRESENT_VS, PRESENT_FS],
  ['render-finish', FULLSCREEN_VS, FINISH_FS],
  ['render-shadow', SHADOW_VS, SHADOW_FS],
  ['render-height', PIECE_VS, HEIGHT_FS],
  ['render-paper-bake', FULLSCREEN_VS, BAKE_FS],
  ['render-crumple-bake', FULLSCREEN_VS, CRUMPLE_BAKE_FS],
];
const PROG: Record<string, [string, string, string]> = Object.fromEntries(RENDER_PROGRAMS.map((p) => [p[0], p]));

/** Camera (mm, canvas mm x/y, height z) above the card centre at 1.4x the card diagonal. */
export function cameraFor(project: Project): [number, number, number] {
  const { widthPx: W, heightPx: H, dpi } = project.canvas;
  const pxPerMm = dpi / 25.4;
  return [W / 2 / pxPerMm, H / 2 / pxPerMm, (1.4 * Math.hypot(W, H)) / pxPerMm];
}

export { hexToRgb };

export interface ViewState {
  zoom: number; // screen CSS px per canvas px
  panX: number; // CSS px
  panY: number;
  viewportW: number; // CSS px
  viewportH: number;
  dpr: number;
  /** Table drawn around the card in the viewport when the project's own table is not shown (follows the UI theme). */
  desk?: SurfaceKind;
}

export interface RenderResult {
  texture: WebGLTexture;
  width: number;
  height: number;
  /** Canvas px rect covered by the texture (x0, y0, x1, y1). Larger than the card when the table is shown. */
  rect?: [number, number, number, number];
}

interface Frame {
  w: number;
  h: number;
  acc: RenderTarget;
  /** Framebuffer with acc's height texture as its only attachment (HEIGHT_FS draws). */
  hw: WebGLFramebuffer;
  hread: RenderTarget;
  out: RenderTarget;
  /** Read copy of the colour attachment (translucent papers), created on demand. */
  cread?: RenderTarget;
  used: number;
}

interface Region {
  /** Canvas px covered by this tile. */
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
  /** Tile size in target px. */
  w: number;
  h: number;
  /** Target px per canvas px. */
  scale: number;
  tileX: number;
  tileY: number;
  fullW: number;
  fullH: number;
}

const SURFACE_ID: Record<string, number> = { none: 0, wood: 1, 'cutting-mat': 2, linen: 3, 'kraft-desk': 4, felt: 5 };
const LIFT_MM = 3.0;
/** Largest diffusion radius (mm) of what is seen through a translucent paper. */
const FROST_MAX_MM = 3.5;

export function resolvePrintMode(pp: PaperParams, paper: PaperType): Exclude<PrintModeId, 'auto'> {
  const m = pp.printMode === 'auto' ? paper.defaultPrint : pp.printMode;
  return m === 'auto' ? 'inkjet' : m;
}

/** Canvas rect rendered for a project: the card, plus a table margin when the surface is shown. */
export function renderRect(project: Project): [number, number, number, number] {
  const { widthPx: W, heightPx: H } = project.canvas;
  if (!project.finish.showSurface) return [0, 0, W, H];
  const m = Math.round(Math.min(W, H) * 0.09);
  return [-m, -m, W + m, H + m];
}

export class Renderer {
  readonly kit: GLKit;
  private cache: PieceCache;
  private noise: WebGLTexture;
  /** Baked paper micro-structure (lazily: its program compiles during warmUp or on first use). */
  private paperTexture: WebGLTexture | null = null;
  /** Baked tileable crumple crease network (same lifecycle as paperTexture). */
  private crumpleTexture: WebGLTexture | null = null;
  /** Pending warmUp() (null: never started). */
  private warming: Promise<void> | null = null;
  private warmDone = false;
  /** Duration of the last warmUp() in ms (for diagnostics). */
  warmUpMs = 0;
  /** ms after warmUp() started at which each program (and the glue passes) was ready (diagnostics). */
  warmTimes: Record<string, number> = {};
  private frames: Frame[] = [];
  private bg: { bmp: ImageBitmap; tex: WebGLTexture; w: number; h: number } | null = null;
  private frameCounter = 0;
  private lastKey: unknown[] | null = null;
  private lastResult: RenderResult | null = null;
  private floatTargets: boolean;
  /** Timing of the last render() call (CPU submit time, ms). */
  lastRenderMs = 0;
  private ambient: [number, number, number] = [1, 1, 1];
  /** Card trim for pieces: card w, h (canvas px), on (table shown), card edge tool id. */
  private clip: [number, number, number, number] = [1, 1, 0, 8];
  /** Enables a scissor to the card rect for glue passes when the table is shown (set per frame). */
  private cardScissor: () => void = () => {};

  constructor(kit: GLKit, private glue: GluePassApi) {
    this.kit = kit;
    this.cache = new PieceCache(kit);
    this.noise = createNoiseTexture(kit);
    this.floatTargets = kit.colorBufferFloat;
  }

  // ------------------------------------------------------------------ programs
  /**
   * Compiles every shader program (the renderer's and the glue/tape passes') without blocking the
   * main thread: all programs are handed to the driver at once and compile in parallel on its
   * worker threads (KHR_parallel_shader_compile; completion is polled, never waited for). Without
   * the extension they are finished one per tick. Resolves when everything is ready (compile errors
   * are logged, not thrown: the next render() reports them). While it runs, render() returns a plain
   * placeholder instead of blocking on a half-compiled program.
   */
  warmUp(): Promise<void> {
    if (this.warming) return this.warming;
    const t0 = performance.now();
    const kit = this.kit;
    const times: Record<string, number> = (this.warmTimes = {});
    const jobs = RENDER_PROGRAMS.map(([n, vs, fs]) =>
      kit.programAsync(n, vs, fs).then(
        () => {
          times[n] = Math.round(performance.now() - t0);
          if (n === 'render-paper-bake') this.paper();
          if (n === 'render-crumple-bake') this.crumple();
        },
        (e: unknown) => console.error(`[renderer] ${e instanceof Error ? e.message.split('\n')[0] : e}`, e),
      ),
    );
    const glueWarm = this.glue.warmUp?.();
    if (glueWarm)
      jobs.push(
        glueWarm.then(
          () => void (times.glue = Math.round(performance.now() - t0)),
          (e: unknown) => console.error('[renderer] glue warmUp failed', e),
        ),
      );
    this.warming = Promise.all(jobs)
      .then(() => {
        times.compiled = Math.round(performance.now() - t0);
        this.prime();
        // let the driver finish whatever it defers to a program's first draw, off the main thread
        return kit.gpuIdle();
      })
      .catch((e: unknown) => console.error('[renderer] warm-up priming failed', e))
      .then(() => {
        this.warmDone = true;
        this.warmUpMs = performance.now() - t0;
        times.idle = Math.round(this.warmUpMs);
        this.lastKey = null;
        console.info(`[renderer] shaders ready in ${Math.round(this.warmUpMs)} ms`, JSON.stringify(times));
      });
    return this.warming;
  }

  /** One 1x1 draw with every compiled renderer program (first-draw driver work happens now). */
  private prime(): void {
    const kit = this.kit;
    const gl = kit.gl;
    const tex = kit.texture({ width: 1, height: 1 });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, 1, 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cache.dummyTex());
    for (const [n, vs, fs] of RENDER_PROGRAMS) {
      if (!kit.isReady(n, vs, fs)) continue;
      gl.useProgram(kit.program(n, vs, fs).program);
      kit.drawQuad();
    }
    gl.useProgram(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
  }

  /** True when no warmUp is running (render() draws the real image). */
  get ready(): boolean {
    return !this.warming || this.warmDone;
  }

  private prog(name: string): Program {
    const [n, vs, fs] = PROG[name];
    return this.kit.program(n, vs, fs);
  }

  private paper(): WebGLTexture {
    if (!this.paperTexture) this.paperTexture = bakePaperTexture(this.kit, this.noise);
    return this.paperTexture;
  }

  private crumple(): WebGLTexture {
    if (!this.crumpleTexture) this.crumpleTexture = bakeCrumpleTexture(this.kit, this.noise);
    return this.crumpleTexture;
  }

  // ------------------------------------------------------------------ targets
  private makeFrame(w: number, h: number): Frame {
    const gl = this.kit.gl;
    const cf = this.floatTargets
      ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    const acc = this.kit.target(w, h, [cf, cf]);
    const hread = this.kit.target(w, h, [cf]);
    const out = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    const hw = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, hw);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, acc.textures[1], 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { w, h, acc, hw, hread, out, used: 0 };
  }

  private frameFor(w: number, h: number): Frame {
    let f = this.frames.find((x) => x.w === w && x.h === h);
    if (!f) {
      f = this.makeFrame(w, h);
      this.frames.push(f);
      if (this.frames.length > 2) {
        this.frames.sort((a, b) => b.used - a.used);
        for (const old of this.frames.splice(2)) this.disposeFrame(old);
      }
    }
    f.used = ++this.frameCounter;
    return f;
  }

  private disposeFrame(f: Frame): void {
    this.kit.gl.deleteFramebuffer(f.hw);
    f.acc.dispose();
    f.hread.dispose();
    f.out.dispose();
    f.cread?.dispose();
    f.cread = undefined;
  }

  // ------------------------------------------------------------------ public API
  render(input: RenderInput, scale: number): RenderResult {
    const t0 = performance.now();
    // quantise the viewport scale (1/4 octave) so zooming doesn't reallocate every frame
    const sq = Math.min(1, Math.pow(2, Math.ceil(Math.log2(Math.max(0.02, scale)) * 4 - 1e-6) / 4));
    const key = this.cacheKey(input, sq);
    if (this.lastResult && this.lastKey && sameKey(key, this.lastKey)) return this.lastResult;
    const rect = renderRect(input.project);
    const fullW = Math.max(1, Math.round((rect[2] - rect[0]) * sq));
    const fullH = Math.max(1, Math.round((rect[3] - rect[1]) * sq));
    const f = this.frameFor(fullW, fullH);
    const gl = this.kit.gl;
    if (!this.ready) {
      // still warming up (glue/tape programs included): a plain card of the background colour,
      // redrawn for real once every program is ready -- never block on a half-compiled program
      f.out.bind();
      const c = hexToRgb(input.project.background.color);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearColor(c[0], c[1], c[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      this.drawScene(input, { cx0: rect[0], cy0: rect[1], cx1: rect[2], cy1: rect[3], w: fullW, h: fullH, scale: fullW / (rect[2] - rect[0]), tileX: 0, tileY: 0, fullW, fullH }, f);
    }
    const tex = f.out.textures[0];
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastResult = { texture: tex, width: fullW, height: fullH, rect };
    this.lastKey = this.ready ? key : null;
    this.lastRenderMs = performance.now() - t0;
    return this.lastResult;
  }

  present(result: RenderResult, view: ViewState, input: RenderInput): void {
    const gl = this.kit.gl;
    const W = Math.max(1, Math.round(view.viewportW * view.dpr));
    const H = Math.max(1, Math.round(view.viewportH * view.dpr));
    const project = input.project;
    const { widthPx, heightPx, dpi } = project.canvas;
    const rect = result.rect ?? [0, 0, widthPx, heightPx];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    const showTable = project.finish.showSurface;
    const L = computeLight(project).dir;
    const ll = Math.hypot(L[0], L[1]) || 1;
    if (!this.ready && !this.kit.isReady('render-present', PRESENT_VS, PRESENT_FS)) {
      gl.clearColor(0.24, 0.22, 0.2, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const p = this.prog('render-present');
    p.use()
      .tex('u_tex', result.texture)
      .tex('u_noise', this.noise)
      .f('u_texRect', rect[0], rect[1], rect[2], rect[3])
      .f('u_pan', view.panX, view.panY)
      .f('u_zoom', view.zoom)
      .f('u_dpr', view.dpr)
      .f('u_vp', W, H)
      .f('u_cardSize', widthPx, heightPx)
      .f('u_pxPerMm', dpi / 25.4)
      .i('u_desk', showTable ? SURFACE_ID[project.background.surface] ?? 1 : SURFACE_ID[view.desk ?? 'cutting-mat'] ?? 2)
      .f('u_deskDim', showTable ? 0.8 : 0.82)
      .f('u_cardShadow', showTable ? 0 : 1)
      .f('u_shadowDir', -L[0] / ll, -L[1] / ll);
    this.kit.drawQuad();
  }

  renderToPixels(input: RenderInput, scale: number): { width: number; height: number; data: Uint8Array } {
    const gl = this.kit.gl;
    const rect = renderRect(input.project);
    const fullW = Math.max(1, Math.round((rect[2] - rect[0]) * scale));
    const fullH = Math.max(1, Math.round((rect[3] - rect[1]) * scale));
    const sx = fullW / (rect[2] - rect[0]);
    const sy = fullH / (rect[3] - rect[1]);
    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
    const single = fullW * fullH <= 4096 * 4096 && fullW <= maxTex && fullH <= maxTex;
    // tiles overlap by an apron so neighbourhood effects of the finish (blur, bloom, lens) are seamless
    const apron = single ? 0 : Math.min(256, Math.ceil(3.5 * (input.project.canvas.dpi / 25.4) * sx) + 8);
    const tile = single ? Math.max(fullW, fullH) : Math.min(4096, maxTex) - 2 * apron;
    const data = new Uint8Array(fullW * fullH * 4);
    for (let ty = 0; ty < fullH; ty += tile) {
      for (let tx = 0; tx < fullW; tx += tile) {
        const tw = Math.min(tile, fullW - tx);
        const th = Math.min(tile, fullH - ty);
        const fw = tw + 2 * apron;
        const fh = th + 2 * apron;
        const f = this.makeFrame(fw, fh);
        try {
          const ax = tx - apron;
          const ay = ty - apron;
          this.drawScene(
            input,
            { cx0: rect[0] + ax / sx, cy0: rect[1] + ay / sy, cx1: rect[0] + (ax + fw) / sx, cy1: rect[1] + (ay + fh) / sy, w: fw, h: fh, scale: sx, tileX: ax, tileY: ay, fullW, fullH },
            f,
          );
          f.out.bind();
          const buf = tw === fullW && apron === 0 ? new Uint8Array(data.buffer, (ty * fullW) * 4, tw * th * 4) : new Uint8Array(tw * th * 4);
          gl.readPixels(apron, apron, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          if (tw !== fullW || apron !== 0) for (let r = 0; r < th; r++) data.set(buf.subarray(r * tw * 4, (r + 1) * tw * 4), ((ty + r) * fullW + tx) * 4);
        } finally {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          this.disposeFrame(f);
        }
      }
    }
    this.lastKey = null;
    return { width: fullW, height: fullH, data };
  }

  /** Forces the next render() to redraw even if nothing changed (e.g. after async resources arrived). */
  invalidate(): void {
    this.lastKey = null;
  }

  /** Free textures of piece versions not in `keep`. */
  gc(keep: Set<string>): void {
    this.cache.gc(keep);
  }

  dispose(): void {
    const gl = this.kit.gl;
    this.cache.dispose();
    for (const f of this.frames) this.disposeFrame(f);
    this.frames = [];
    if (this.bg) gl.deleteTexture(this.bg.tex);
    this.bg = null;
    gl.deleteTexture(this.noise);
    if (this.paperTexture) gl.deleteTexture(this.paperTexture);
    if (this.crumpleTexture) gl.deleteTexture(this.crumpleTexture);
    this.paperTexture = null;
    this.crumpleTexture = null;
    this.lastResult = null;
    this.glue.dispose();
  }

  // ------------------------------------------------------------------ scene
  private cacheKey(input: RenderInput, scale: number): unknown[] {
    const k: unknown[] = [input.project, input.style, input.backgroundImage, scale, input.layers.length];
    for (const rl of input.layers) {
      k.push(rl.layer, rl.built, rl.baseHeightMm, rl.elevationMm);
      for (let i = 0; i < 9; i++) k.push(rl.layerMatrix[i]);
    }
    return k;
  }

  private bgTexture(bmp: ImageBitmap | null): { tex: WebGLTexture; w: number; h: number } | null {
    if (!bmp) return null;
    if (this.bg && this.bg.bmp === bmp) return this.bg;
    const gl = this.kit.gl;
    if (this.bg) gl.deleteTexture(this.bg.tex);
    const tex = this.kit.texture({ width: bmp.width, height: bmp.height, source: bmp, mipmap: true });
    this.bg = { bmp, tex, w: bmp.width, h: bmp.height };
    return this.bg;
  }

  private setLight(p: Program, li: LightInfo, cam: [number, number, number]): void {
    const amb = this.ambient;
    p.f('u_L', li.dir[0], li.dir[1], li.dir[2])
      .f('u_Lcol', li.color[0], li.color[1], li.color[2])
      .f('u_Acol', amb[0], amb[1], amb[2])
      .f('u_amb', li.ambient)
      .f('u_int', li.intensity)
      .f('u_soft', li.softness)
      .f('u_lnorm', lightNorm(li))
      .f('u_cam', cam[0], cam[1], cam[2]);
  }

  private setPaper(
    p: Program,
    paper: PaperType,
    pp: PaperParams,
    cut: { tool: CutToolId | 'clean'; skill: number; roughness: number },
    base: [number, number, number],
    print: Exclude<PrintModeId, 'auto'>,
  ): void {
    const surf = getPaperSurface(paper.id);
    const fs = paper.fiberScaleMm;
    const gloss = pp.gloss ?? paper.gloss;
    const core = hexToRgb(paper.coreColor);
    const back = hexToRgb(paper.backColor);
    // laminated foil is a slightly hazy mirror (rolled film), not optically flat
    const specRough = clamp(0.03 + (1 - gloss) * 0.8 + paper.roughness * 0.15, (paper.metallic ?? 0) > 0.5 ? 0.09 : 0.03, 1);
    p.f('u_base', base[0], base[1], base[2])
      .f('u_coreC', core[0], core[1], core[2])
      .f('u_backC', back[0], back[1], back[2])
      .f('u_thick', pp.thicknessMm ?? paper.thicknessMm)
      .f('u_gloss', gloss)
      .f('u_rough', specRough)
      .f('u_fibScale', fs)
      .f('u_transl', paper.translucency)
      .f('u_showThr', pp.showThrough ?? paper.showThrough)
      .f('u_inkAbs', paper.inkAbsorption)
      .f('u_tearFiber', paper.tearFiberMm)
      .f('u_tearCore', paper.tearCoreMm)
      .f('u_cockle', paper.cockle)
      .f('u_stiff', paper.stiffness)
      .f('u_metal', paper.metallic ?? 0)
      .f('u_sparkle', paper.sparkle ?? 0)
      .f('u_surfH', surf.bump[0] * fs * (0.5 + paper.roughness), surf.bump[1] * fs * (0.2 + 0.5 * paper.fiberStrength), surf.bump[2] * fs, surf.bump[3] * fs)
      .f('u_surfA', surf.albedo[0], surf.albedo[1] * (0.4 + paper.fiberStrength), surf.albedo[2], surf.albedo[3])
      .f('u_fibTint', surf.fibreTint[0], surf.fibreTint[1], surf.fibreTint[2])
      .f('u_fleckTint', surf.fleckTint[0], surf.fleckTint[1], surf.fleckTint[2])
      .f('u_crinkle', surf.crinkle)
      .i('u_backPrint', surf.backPrint)
      .i('u_print', PRINT_ID[print])
      .f('u_lpi', pp.halftoneLpi || 85)
      .f('u_wrinkle', clamp(pp.wrinkle, 0, 1))
      .f('u_aging', clamp(pp.aging, 0, 1))
      .i('u_tool', TOOL_ID[cut.tool] ?? 0)
      .f('u_skill', clamp(cut.skill, 0, 1))
      .f('u_cutRough', clamp(cut.roughness, 0, 1));
  }

  private drawScene(input: RenderInput, reg: Region, f: Frame): void {
    const kit = this.kit;
    const gl = kit.gl;
    const { project, style } = input;
    const W = project.canvas.widthPx;
    const H = project.canvas.heightPx;
    const pxPerMm = project.canvas.dpi / 25.4;
    const light = computeLight(project);
    const showTable = project.finish.showSurface;
    const cam = cameraFor(project);
    const cw = reg.cx1 - reg.cx0;
    const ch = reg.cy1 - reg.cy0;
    const view: Mat3 = mat3Mul(mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / cw, 2 / ch)), mat3Translate(-reg.cx0, -reg.cy0));
    const scale = reg.scale;
    const bgp = project.background;
    const cardPaper = getPaperType(bgp.paper.type);
    const cardThick = bgp.paper.thicknessMm ?? cardPaper.thicknessMm;
    const warmth = effectiveLighting(project).warmth;
    const amb = ambientColor(warmth);
    this.ambient = amb;
    const lz = light.intensity * light.dir[2];
    const tint: [number, number, number] = [0, 1, 2].map((i) => (light.color[i] * lz) / Math.max(1e-3, amb[i] * light.ambient + light.color[i] * lz)) as [number, number, number];
    // one-off bakes (they bind their own program / framebuffer): before any pass state is set up
    this.paper();
    this.crumple();

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    f.acc.bindDrawBuffers([true, true]);
    const bgc = hexToRgb(bgp.color);
    gl.clearBufferfv(gl.COLOR, 0, [bgc[0], bgc[1], bgc[2], 1]);
    // height: the table is 0, the card its thickness (a clear: every program here has ONE output,
    // see shaders/piece.ts HEIGHT_FS)
    const cardBox = [
      clamp(Math.floor((0 - reg.cx0) * scale), 0, reg.w),
      clamp(Math.floor((0 - reg.cy0) * scale), 0, reg.h),
      clamp(Math.ceil((W - reg.cx0) * scale), 0, reg.w),
      clamp(Math.ceil((H - reg.cy0) * scale), 0, reg.h),
    ];
    gl.clearBufferfv(gl.COLOR, 1, [showTable ? 0 : cardThick, 0, 0, 1]);
    if (showTable && cardBox[2] > cardBox[0] && cardBox[3] > cardBox[1]) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(cardBox[0], cardBox[1], cardBox[2] - cardBox[0], cardBox[3] - cardBox[1]);
      gl.clearBufferfv(gl.COLOR, 1, [cardThick, 0, 0, 1]);
      gl.disable(gl.SCISSOR_TEST);
    }
    f.acc.bindDrawBuffers([true, false]);

    // ---- table
    if (showTable) {
      const tp = this.prog('render-table');
      tp.use()
        .tex('u_noise', this.noise)
        .mat3('u_view', view)
        .f('u_rect', reg.cx0, reg.cy0, reg.cx1, reg.cy1)
        .i('u_surface', SURFACE_ID[bgp.surface] ?? 1)
        .f('u_cardSize', W, H)
        .f('u_pxPerMm', pxPerMm)
        .f('u_scale', scale)
        .f('u_cardH', cardThick + 1.2)
        .f('u_shadowStr', clamp(style.shadowStrength, 0, 2) * 0.85)
        .f('u_tint', tint[0], tint[1], tint[2]);
      this.setLight(tp, light, cam);
      kit.drawQuad();
    }

    // ---- background card (the piece program with u_card = 1)
    const pieceProg = this.prog('render-piece');
    {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const cp = pieceProg;
      const img = this.bgTexture(input.backgroundImage);
      let print = resolvePrintMode(bgp.paper, cardPaper);
      if (!img) print = 'none';
      else if (print === 'none') print = 'photo';
      let imgMap: [number, number, number, number] = [0, 0, 1, 1];
      if (img) {
        const s = Math.max(W / img.w, H / img.h);
        const dw = img.w * s;
        const dh = img.h * s;
        imgMap = [(W - dw) / 2, (H - dh) / 2, 1 / dw, 1 / dh];
      }
      const edge = showTable ? bgp.edge : 'clean';
      this.clip = [W, H, showTable ? 1 : 0, TOOL_ID[edge] ?? 8];
      const dummy = this.cache.dummyTex();
      cp.use()
        .tex('u_noise', this.noise)
        .tex('u_paperTex', this.paper())
        .tex('u_crumple', this.crumple())
        .tex('u_albedo', img ? img.tex : dummy)
        .tex('u_fields', dummy)
        .tex('u_glue', dummy)
        .tex('u_below', dummy)
        .tex('u_hread', dummy)
        .f('u_card', 1)
        .f('u_frost', 0)
        .f('u_hasGlue', 0)
        .f('u_wet', 0)
        .f('u_targetSize', reg.w, reg.h)
        .f('u_frostMax', FROST_MAX_MM)
        .mat3('u_view', view)
        .mat3('u_piece', mat3Translate(0, 0))
        .f('u_texSize', W, H)
        .f('u_quadMin', 0, 0)
        .f('u_quadMax', W, H)
        .f('u_pieceScale', 1)
        .f('u_pieceRotV', 1, 0, 0, 1)
        .f('u_pxPerMm', pxPerMm)
        .f('u_scale', scale)
        .f('u_seedOff', hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300)
        .f('u_baseH', 0)
        .f('u_liftMm', 0)
        .f('u_opacity', 1)
        .f('u_hasImg', img ? 1 : 0)
        .f('u_imgMap', imgMap[0], imgMap[1], imgMap[2], imgMap[3])
        .f('u_marginC', 0, 0, 0, 0)
        .f('u_clip', this.clip[0], this.clip[1], this.clip[2], this.clip[3]);
      this.setLight(cp, light, cam);
      const base = img ? hexToRgb(bgp.paper.tint ?? cardPaper.baseColor) : bgc;
      this.setPaper(cp, cardPaper, bgp.paper, { tool: edge, skill: 0.7, roughness: 0.2 }, base, print);
      kit.drawQuad();
    }
    this.copyHeight(f, null);

    const ctx: PassContext = {
      gl,
      kit,
      target: f.acc,
      view,
      scale,
      pxPerMm,
      light,
      heightTex: f.hread.textures[0],
      targetSize: [reg.w, reg.h],
      style,
      project,
      noiseTex: this.noise,
      camera: cam,
    };

    const shadowProg = this.prog('render-shadow');
    // Every draw into acc enables ONLY the colour attachment (the height has its own framebuffer,
    // f.hw): a draw with both enabled makes ANGLE/D3D11 recompile that program's pixel shader
    // synchronously (seconds for the big ones).
    const restore = () => {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      f.acc.bindDrawBuffers([true, false]);
    };

    // glue never ends up on the table: scissor glue passes to the card when the table is shown
    {
      const [sx0, sy0, sx1, sy1] = cardBox;
      this.cardScissor = showTable
        ? () => {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(sx0, sy0, Math.max(0, sx1 - sx0), Math.max(0, sy1 - sy0));
          }
        : () => {};
    }

    for (const rl of input.layers) {
      const layer = rl.layer;
      if (layer.kind === 'tape' || layer.kind === 'glue') {
        try {
          restore();
          if (layer.kind === 'tape') this.glue.drawTapeLayer(ctx, layer, rl);
          else {
            this.cardScissor();
            this.glue.drawGlueLayer(ctx, layer, rl);
          }
        } catch (e) {
          console.error('glue pass failed', e);
        }
        restore();
        this.copyHeight(f, null);
        continue;
      }
      if (!rl.built) continue;
      for (const piece of rl.built.pieces) {
        this.drawPiece(ctx, f, reg, rl, piece, shadowProg, pieceProg, light, cam, cardThick, tint, restore);
      }
    }

    // ---- finish
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    f.out.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    const fp = this.prog('render-finish');
    const mode = project.finish.mode === 'photo' ? 2 : project.finish.mode === 'scan' ? 1 : 0;
    const lc = lightColor(warmth);
    const wbK = mode === 2 ? 0.6 : 0;
    const wb = lc.map((c) => Math.pow(c, -wbK));
    const wl = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
    let maxH = cardThick;
    for (const rl of input.layers) if (rl.built) for (const p of rl.built.pieces) maxH = Math.max(maxH, cardThick + rl.baseHeightMm + rl.elevationMm + p.elevationMm + p.paper.thicknessMm);
    fp.use()
      .tex('u_src', f.acc.textures[0])
      .tex('u_height', f.acc.textures[1])
      .i('u_mode', mode)
      .f('u_vignette', clamp(project.finish.vignette, 0, 1))
      .f('u_grain', clamp(project.finish.grain, 0, 1))
      .f('u_scale', scale)
      .f('u_targetSize', reg.w, reg.h)
      .f('u_tileOrigin', reg.tileX, reg.tileY)
      .f('u_fullSize', reg.fullW, reg.fullH)
      .f('u_lampDir', light.dir[0], light.dir[1])
      .f('u_wb', wb[0] / wl, wb[1] / wl, wb[2] / wl)
      .f('u_maxH', maxH)
      .f('u_pxPerMm', pxPerMm)
      .f('u_seed', Math.floor(hash01(project.id, 'grain') * 65535));
    kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawPiece(
    ctx: PassContext,
    f: Frame,
    reg: Region,
    rl: RenderLayer,
    piece: BuiltPiece,
    shadowProg: Program,
    pieceProg: Program,
    light: LightInfo,
    cam: [number, number, number],
    cardThick: number,
    tint: [number, number, number],
    restore: () => void,
  ): void {
    const kit = this.kit;
    const gl = kit.gl;
    const { project, style } = ctx;
    const pxPerMm = ctx.pxPerMm;
    // shadow coverage border: wide enough for the penumbra of a piece ~40 mm above what it shades
    const tex = this.cache.get(piece, Math.min(320, Math.ceil(12 * pxPerMm)));
    const m = mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y));
    const gpu: PieceGpu = { albedo: tex.albedo, fields: tex.fields, glue: tex.glue, matrix: m, width: piece.width, height: piece.height };
    const look = piece.look;
    const paper = piece.paper;
    const ps = matScale(m);
    const rot = matRot(m);
    const mmPerTex = ps / pxPerMm;
    const thick = look.paper.thicknessMm ?? paper.thicknessMm;
    const underside = cardThick + rl.baseHeightMm + rl.elevationMm + piece.elevationMm;
    const top = underside + thick;
    const opacity = clamp(rl.layer.opacity ?? 1, 0, 1);
    if (opacity <= 0.001) return;

    // 1. glue on the surface below
    try {
      restore();
      this.cardScissor();
      this.glue.drawGlueUnderlay(ctx, piece, gpu, rl);
    } catch (e) {
      console.error('glue underlay failed', e);
    }

    // outline bbox (texels)
    const pad = Math.max(0, Math.min(piece.pad, Math.floor(Math.min(piece.width, piece.height) / 2) - 1));
    const bx0 = pad, by0 = pad, bx1 = piece.width - pad, by1 = piece.height - pad;

    // 2. shadow
    const L = light.dir;
    const dirX = L[0] / Math.max(L[2], 0.12);
    const dirY = L[1] / Math.max(L[2], 0.12);
    const softMul = clamp(style.shadowSoftness, 0.1, 4);
    const maxDh = top + LIFT_MM;
    const strength = clamp(style.shadowStrength, 0, 2) * (1 - paper.translucency * 0.6) * opacity;
    if (strength > 0.001) {
      // shadow lands at p = q - dir*dh (away from the light); expand quad that way
      const offC = [-dirX * maxDh * pxPerMm, -dirY * maxDh * pxPerMm];
      const offT = [(rot[0] * offC[0] + rot[1] * offC[1]) / ps, (rot[2] * offC[0] + rot[3] * offC[1]) / ps];
      const pen = ((0.12 + maxDh * 0.32 * softMul) * 1.4 + 0.12 + maxDh * 0.45) * pxPerMm / ps + 2;
      const qx0 = Math.min(bx0, bx0 + offT[0]) - pen;
      const qy0 = Math.min(by0, by0 + offT[1]) - pen;
      const qx1 = Math.max(bx1, bx1 + offT[0]) + pen;
      const qy1 = Math.max(by1, by1 + offT[1]) + pen;
      restore();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      shadowProg
        .use()
        .tex('u_cov', tex.cov)
        .tex('u_height', f.hread.textures[0])
        .mat3('u_view', ctx.view)
        .mat3('u_piece', m)
        .f('u_quadMin', qx0, qy0)
        .f('u_quadMax', qx1, qy1)
        .f('u_targetSize', reg.w, reg.h)
        .mat3('u_toTex', mat3Invert(m))
        .f('u_texSize', piece.width, piece.height)
        .f('u_pieceScale', ps)
        .f('u_pxPerMm', pxPerMm)
        .f('u_casterH', top)
        .f('u_liftMm', LIFT_MM)
        .f('u_L', L[0], L[1], L[2])
        .f('u_soft', light.softness)
        .f('u_strength', strength)
        .f('u_softMul', softMul)
        .f('u_tint', tint[0], tint[1], tint[2])
        .f('u_aoStrength', clamp(style.shadowStrength, 0, 2) * opacity)
        .f('u_covPad', tex.covPad)
        .f('u_maxLod', Math.max(0, Math.log2(Math.max(2, tex.covPad + pad)) - 1.1))
        .f('u_clip', this.clip[0], this.clip[1], this.clip[2]);
      kit.drawQuad();
    }

    // bbox of the piece in target px
    const corners = [mat3Apply(m, 0, 0), mat3Apply(m, piece.width, 0), mat3Apply(m, 0, piece.height), mat3Apply(m, piece.width, piece.height)];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [cx, cy] of corners) {
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
    }
    const tbox = (grow: number): [number, number, number, number] => [
      clamp(Math.floor((x0 - reg.cx0) * reg.scale) - 1 - grow, 0, reg.w),
      clamp(Math.floor((y0 - reg.cy0) * reg.scale) - 1 - grow, 0, reg.h),
      clamp(Math.ceil((x1 - reg.cx0) * reg.scale) + 1 + grow, 0, reg.w),
      clamp(Math.ceil((y1 - reg.cy0) * reg.scale) + 1 + grow, 0, reg.h),
    ];

    // 3. paper. Translucent papers (tissue, vellum, thin printer paper...) show what is below them
    // diffused by the sheet and filtered by its dye: they read a copy of the colour target.
    // (printer paper at 0.12 keeps the cheap alpha path: the difference is invisible there)
    const frost = paper.translucency >= 0.14;
    if (frost) {
      const b = tbox(Math.ceil(FROST_MAX_MM * pxPerMm * reg.scale) + 2);
      if (b[2] > b[0] && b[3] > b[1]) this.copyColor(f, b);
    }
    const prog = pieceProg;
    restore();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const print = resolvePrintMode(look.paper, paper);
    const tool = look.cut.tool;
    const reachMm = (tool === 'torn' ? paper.tearFiberMm + 0.3 : 0) + 0.6;
    const r = reachMm / mmPerTex + 2;
    const base = hexToRgb(look.paper.tint ?? paper.baseColor);
    const dummy = this.cache.dummyTex();
    prog
      .use()
      .tex('u_below', frost ? this.colorRead(f).textures[0] : dummy)
      .tex('u_hread', f.hread.textures[0])
      .f('u_frost', frost ? 1 : 0)
      .f('u_targetSize', reg.w, reg.h)
      .f('u_frostMax', FROST_MAX_MM)
      .f('u_card', 0)
      .f('u_hasImg', 1)
      .f('u_imgMap', 0, 0, 1 / piece.width, 1 / piece.height)
      .f('u_marginC', ...marginUniform(look.cut.marginFill, look.paper.tint ?? paper.baseColor, paper))
      .tex('u_noise', this.noise)
      .tex('u_paperTex', this.paper())
      .tex('u_crumple', this.crumple())
      .tex('u_albedo', tex.albedo)
      .tex('u_fields', tex.fields)
      .tex('u_glue', tex.glue ?? dummy)
      .f('u_hasGlue', tex.glue ? 1 : 0)
      .f('u_wet', tex.glue ? clamp(glueCockleFactor(look, paper), 0, 1.5) : 0)
      .mat3('u_view', ctx.view)
      .mat3('u_piece', m)
      .f('u_texSize', piece.width, piece.height)
      .f('u_quadMin', Math.max(0, bx0 - r), Math.max(0, by0 - r))
      .f('u_quadMax', Math.min(piece.width, bx1 + r), Math.min(piece.height, by1 + r))
      .f('u_pieceScale', ps)
      .f('u_pieceRotV', rot[0], rot[1], rot[2], rot[3])
      .f('u_pxPerMm', pxPerMm)
      .f('u_scale', ctx.scale)
      .f('u_seedOff', hash01(piece.seed, piece.key, 'x') * 400, hash01(piece.seed, piece.key, 'y') * 400)
      .f('u_baseH', underside)
      .f('u_liftMm', LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)))
      .f('u_opacity', opacity)
      .f('u_clip', this.clip[0], this.clip[1], this.clip[2], this.clip[3]);
    this.setLight(prog, light, cam);
    this.setPaper(prog, paper, look.paper, look.cut, base, print);
    kit.drawQuad();

    // 3b. its height (own single-attachment framebuffer on the height texture; same blend)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
    gl.viewport(0, 0, f.w, f.h);
    this.prog('render-height')
      .use()
      .tex('u_fields', tex.fields)
      .mat3('u_view', ctx.view)
      .mat3('u_piece', m)
      .f('u_texSize', piece.width, piece.height)
      .f('u_quadMin', Math.max(0, bx0 - 2), Math.max(0, by0 - 2))
      .f('u_quadMax', Math.min(piece.width, bx1 + 2), Math.min(piece.height, by1 + 2))
      .f('u_pieceScale', ps)
      .f('u_pxPerMm', pxPerMm)
      .f('u_scale', ctx.scale)
      .f('u_baseH', underside)
      .f('u_liftMm', LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)))
      .f('u_thick', thick)
      .f('u_clip', this.clip[0], this.clip[1], this.clip[2], this.clip[3]);
    kit.drawQuad();

    // 4. height copy for the next shadows
    const hb = tbox(0);
    if (hb[2] > hb[0] && hb[3] > hb[1]) this.copyHeight(f, hb);

    // 5. overlay (tape corners, glitter beads, hot glue over the edge)
    try {
      restore();
      this.cardScissor();
      this.glue.drawPieceOverlay(ctx, piece, gpu, rl);
    } catch (e) {
      console.error('glue overlay failed', e);
    }
    void project;
  }

  /** Lazily created read copy of the accumulation colour (for translucent papers). */
  private colorRead(f: Frame): RenderTarget {
    if (!f.cread) {
      const gl = this.kit.gl;
      const cf = this.floatTargets
        ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
        : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      f.cread = this.kit.target(f.w, f.h, [cf]);
    }
    return f.cread;
  }

  private copyColor(f: Frame, box: [number, number, number, number]): void {
    const gl = this.kit.gl;
    const dst = this.colorRead(f);
    const [x0, y0, x1, y1] = box;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
  }

  private copyHeight(f: Frame, box: [number, number, number, number] | null): void {
    const gl = this.kit.gl;
    const [x0, y0, x1, y1] = box ?? [0, 0, f.w, f.h];
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.hread.fbo);
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
  }
}

/** u_marginC: the albedo's flat margin fill (rgb, w = 1) or (0,0,0,0) when the margin shows the photo. */
function marginUniform(
  fill: 'source' | 'white' | 'paper' | undefined,
  paperColor: string,
  paper: PaperType,
): [number, number, number, number] {
  const m = marginFillRgb(fill, paperColor, paper);
  return m ? [m[0], m[1], m[2], 1] : [0, 0, 0, 0];
}

function sameKey(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
