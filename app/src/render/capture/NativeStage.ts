/**
 * [A8] The GL side of the native raster capture (CAPTURE design 2.2; 2000s digicam in phase A). OWNER: render agent.
 *
 *   scene     the Renderer draws the scene over raster.rect at native x supersample, in horizontal BANDS (each with
 *             the scene's own reach as apron) into one band frame kept here, outside the viewport's 2-frame LRU
 *   lin       render-raster 'downsample' per band: native RGBA16F, LINEAR rgb + height (mm) in alpha
 *   sens      render-raster 'sensor': -> encoded RGBA8 (white balance [RV4], optics, fringe, noise, clip)
 *   JPEG      render-video dctRow -> dctColQ -> idctCol -> idctRow: the chroma plane (half res, RG16F) first, then the
 *             luma plane (R16F), whose idctRow decodes Y'CbCr -> out (RGBA8, native)
 *   smooth    render-capture-native: out -> a frame / tile target (Catmull-Rom, global frame coordinates)
 *
 * The band layout, the seeds and the uniforms depend only on the raster and the project, never on the zoom or the
 * export tiling: the viewport (settled, full supersample) and every export see the same native image.
 */
import { GLKit, RenderTarget, type Program } from '../glkit';
import type { DigicamUniforms } from './native';

/**
 * Scene px per band when the scene is split (the band frame's VRAM: 28 B per px; gate G6: 5 MP = 2.7 MP at 1x was
 * 92 MB with 1.2e6 px bands). A scene up to NATIVE_ONE_BAND_PX is one band (the viewport's 1x draft of <= 2 MP).
 */
export const NATIVE_BAND_PX = 0.6e6;
export const NATIVE_ONE_BAND_PX = 1.5e6;

export interface NativeBand {
  /** Native rows [r0, r1) of this band. */
  r0: number;
  r1: number;
  /** Scene rows rendered: from r0 * ss - apron, height (r1 - r0) * ss + 2 apron. */
  apron: number;
  sceneH: number;
}

/** Bands of a native grid (pure: the same for the viewport and every export). */
export function nativeBands(nativeW: number, nativeH: number, ss: number, apronPx: number): NativeBand[] {
  const sw = nativeW * ss;
  if (sw * nativeH * ss <= NATIVE_ONE_BAND_PX) return [{ r0: 0, r1: nativeH, apron: 0, sceneH: nativeH * ss }];
  const apron = Math.ceil(apronPx / ss) * ss;
  // rows per band: a multiple of 16 native rows (whole JPEG MCUs; not required, but tidy)
  const rows = Math.max(16, Math.floor(NATIVE_BAND_PX / sw / ss / 16) * 16);
  const out: NativeBand[] = [];
  for (let r0 = 0; r0 < nativeH; r0 += rows) {
    const r1 = Math.min(nativeH, r0 + rows);
    out.push({ r0, r1, apron, sceneH: (r1 - r0) * ss + 2 * apron });
  }
  return out;
}

export class NativeCapture {
  private size: { w: number; h: number; float: boolean } | null = null;
  private lin: RenderTarget | null = null;
  private sens: RenderTarget | null = null;
  private yA: RenderTarget | null = null;
  private yB: RenderTarget | null = null;
  private cA: RenderTarget | null = null;
  private cB: RenderTarget | null = null;
  private outN: RenderTarget | null = null;
  /** What lin holds (scene key + supersample) and what out holds (develop key). */
  sceneKey: unknown[] | null = null;
  sceneSs = 0;
  devKey: string | null = null;
  lastDraws = 0;

  constructor(
    private kit: GLKit,
    private prog: (name: string) => Program,
    private float: boolean,
  ) {}

  /** Bytes of the native targets (VRAM gate G6). */
  bytes(): number {
    if (!this.size) return 0;
    const n = this.size.w * this.size.h;
    const c = Math.ceil(this.size.w / 2) * Math.ceil(this.size.h / 2);
    // float: lin RGBA16F, sens RGBA8 (also the output), yA / yB R16F; half-res cA / cB RG16F. Else lin + out RGBA8.
    return this.size.float ? n * (8 + 4 + 2 + 2) + c * (4 + 4) : n * (4 + 4);
  }

  ensure(w: number, h: number): void {
    if (this.size && this.size.w === w && this.size.h === h) return;
    this.free();
    const gl = this.kit.gl;
    const f = this.float;
    const rgba8 = { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST };
    this.lin = this.kit.target(w, h, [f ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR } : { ...rgba8, filter: gl.LINEAR }]);
    // the JPEG's last pass reads only the coefficient planes, so it writes the output over the sensor image (G6)
    if (f) this.sens = this.outN = this.kit.target(w, h, [rgba8]);
    else this.outN = this.kit.target(w, h, [rgba8]);
    if (f) {
      const r16 = { internalFormat: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.NEAREST };
      const cw = Math.ceil(w / 2);
      const ch = Math.ceil(h / 2);
      const rg16 = { internalFormat: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT, filter: gl.NEAREST };
      this.yA = this.kit.target(w, h, [r16]);
      this.yB = this.kit.target(w, h, [r16]);
      this.cA = this.kit.target(cw, ch, [rg16]);
      this.cB = this.kit.target(cw, ch, [{ ...rg16, filter: gl.LINEAR }]);
    }
    this.size = { w, h, float: f };
    this.sceneKey = null;
    this.devKey = null;
  }

  /** The final native image (encoded RGBA8). */
  output(): WebGLTexture {
    return this.outN!.textures[0];
  }

  /** The native linear image (harness dumps). */
  linTarget(): RenderTarget {
    return this.lin!;
  }

  outTarget(): RenderTarget {
    return this.outN!;
  }

  /** 'downsample' of one band: acc (band scene) -> lin rows [band.r0, band.r1). */
  downsample(acc: RenderTarget, band: NativeBand, ss: number): void {
    const gl = this.kit.gl;
    const L = this.lin!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, L.fbo);
    gl.viewport(0, band.r0, L.width, band.r1 - band.r0);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    const p = this.prog('render-raster').use();
    p.i('u_op', 0).tex('u_src', acc.textures[0]).tex('u_src2', acc.textures[1]).i('u_ss', ss).f('u_size', L.width, L.height);
    gl.uniform2i(p.loc('u_srcOff'), 0, band.apron - band.r0 * ss);
    this.kit.drawQuad();
    this.lastDraws++;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** sensor + JPEG: lin -> out (native, encoded RGBA8). */
  develop(u: DigicamUniforms, seed: number): void {
    const kit = this.kit;
    const gl = kit.gl;
    const L = this.lin!;
    const w = L.width;
    const h = L.height;
    this.lastDraws = 0;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    const jpeg = this.float && !!this.yA;
    const sensOut = jpeg ? this.sens! : this.outN!;
    sensOut.bind();
    const r = this.prog('render-raster').use();
    r.i('u_op', 1)
      .tex('u_src', L.textures[0])
      .tex('u_src2', L.textures[0])
      .f('u_size', w, h)
      .f('u_seed', seed)
      .f('u_wb', ...u.wb)
      .f('u_sens', ...u.sens)
      .f('u_sens2', ...u.sens2)
      .f('u_sens3', ...u.sens3);
    kit.drawQuad();
    this.lastDraws++;
    if (jpeg) {
      const v = this.prog('render-video');
      const pass = (op: number, chroma: number, src: RenderTarget, dst: RenderTarget, srcSize: [number, number], src2?: RenderTarget) => {
        dst.bind();
        v.use().i('u_op', op).i('u_chroma', chroma).tex('u_src', src.textures[0]).tex('u_src2', (src2 ?? src).textures[0]).fv('u_qY', u.qY).fv('u_qC', u.qC);
        gl.uniform2i(v.loc('u_srcSize'), srcSize[0], srcSize[1]);
        kit.drawQuad();
        this.lastDraws++;
      };
      const S = this.sens!;
      const cA = this.cA!;
      const cB = this.cB!;
      const cs: [number, number] = [cA.width, cA.height];
      // chroma plane (2 x 2 average, 8 x 8 blocks of the half-res plane = 16 x 16 px)
      pass(3, 1, S, cA, [w, h]);
      pass(4, 1, cA, cB, cs);
      pass(5, 1, cB, cA, cs);
      pass(6, 1, cA, cB, cs);
      // luma plane; its idctRow decodes with the chroma plane
      pass(3, 0, S, this.yA!, [w, h]);
      pass(4, 0, this.yA!, this.yB!, [w, h]);
      pass(5, 0, this.yB!, this.yA!, [w, h]);
      pass(6, 0, this.yA!, this.outN!, [w, h], cB);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** 'smooth': out -> `target` (a frame or export tile of size tw x th at frame px tileX, tileY of fullW x fullH). */
  smooth(target: RenderTarget, tileX: number, tileY: number, fullW: number, fullH: number): void {
    const kit = this.kit;
    const gl = kit.gl;
    target.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    const O = this.outN!;
    this.prog('render-capture-native')
      .use()
      .i('u_op', 0)
      .tex('u_src', O.textures[0])
      .f('u_tileOrigin', tileX, tileY)
      .f('u_fullSize', fullW, fullH)
      .f('u_size', O.width, O.height);
    kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private free(): void {
    for (const t of new Set([this.lin, this.sens, this.yA, this.yB, this.cA, this.cB, this.outN])) t?.dispose();
    this.lin = this.sens = this.yA = this.yB = this.cA = this.cB = this.outN = null;
    this.size = null;
  }

  dispose(): void {
    this.free();
    this.sceneKey = null;
    this.devKey = null;
  }
}
