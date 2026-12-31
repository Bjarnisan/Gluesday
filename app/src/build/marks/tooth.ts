/**
 * EXPERIMENT: the paper's own tooth on the CPU. The renderer's baked paper texture is baked once more in a small
 * private GL context and read back, then sampled exactly as paperSurf() does (render/shaders/paper.ts), so wax sits
 * on the very bumps the shader lights.
 */
import { releaseGpu } from '../../gpu/loss';
import { GLKit } from '../../render/glkit';
import { bakeFormationTexture, bakePaperTexture, createNoiseTexture } from '../../render/resources';

const RES = 1024;
let data: Uint8Array | null = null;

function bake(): Uint8Array {
  if (data) return data;
  const gl = new OffscreenCanvas(16, 16).getContext('webgl2')!;
  const kit = new GLKit(gl);
  const tex = bakePaperTexture(kit, createNoiseTexture(kit));
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const out = new Uint8Array(RES * RES * 4);
  gl.readPixels(0, 0, RES, RES, gl.RGBA, gl.UNSIGNED_BYTE, out);
  releaseGpu(gl.canvas);
  data = out;
  return out;
}

/** Bilinear, repeating; returns [tooth, fibL, fibD, cell] into o. */
function tap(d: Uint8Array, u: number, v: number, o: Float64Array): void {
  const x = u * RES - 0.5, y = v * RES - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const i0 = x0 & (RES - 1), i1 = (x0 + 1) & (RES - 1);
  const j0 = (y0 & (RES - 1)) * RES, j1 = ((y0 + 1) & (RES - 1)) * RES;
  for (let c = 0; c < 4; c++) {
    const a = d[(j0 + i0) * 4 + c], b = d[(j0 + i1) * 4 + c], e = d[(j1 + i0) * 4 + c], f = d[(j1 + i1) * 4 + c];
    o[c] = ((a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy) / 255;
  }
}

export interface ToothSample {
  tooth: number;
  fib: number;
  cell: number;
}

/** pmm = paper position (mm) as the piece shader computes it; grain = unit vector. */
export function toothSampler(fibScaleMm: number, grain: [number, number]): (px: number, py: number, o: ToothSample) => void {
  const d = bake();
  const tile = fibScaleMm * 48, tile2 = tile * 0.77;
  const a = new Float64Array(4), b = new Float64Array(4);
  return (px, py, o) => {
    const qx = px * grain[0] + py * grain[1];
    const qy = -px * grain[1] + py * grain[0];
    tap(d, qx / tile, qy / tile, a);
    // mat2(0.9945, 0.1045, -0.1045, 0.9945) * q  (column major)
    tap(d, (0.9945 * qx - 0.1045 * qy) / tile2 + 0.31, (0.1045 * qx + 0.9945 * qy) / tile2 + 0.57, b);
    o.tooth = a[0] + b[0] - 1;
    o.fib = Math.max(a[1], b[1] * 0.85) + Math.max(a[2], b[2] * 0.85);
    o.cell = (a[3] + b[3]) * 0.5;
  };
}

/** Standard's paper tile (1024 x 1024) and the slow wander its taps are slid by: the texture beside it at its sixth step down (16 x 16). RGBA8. */
export interface PaperData {
  tile: Uint8Array;
  warp: Uint8Array;
}
const WARP_LEVEL = 6;
let warp: Uint8Array | null = null;

/** For relief.ts. Made once; the ink worker makes it anyway and hands it on (inkClient.ts), so that the page need not. */
export function paperData(): PaperData {
  const tile = bake();
  if (!warp) {
    const gl = new OffscreenCanvas(16, 16).getContext('webgl2')!, kit = new GLKit(gl), n = RES >> WARP_LEVEL;
    const tex = bakeFormationTexture(kit, createNoiseTexture(kit));
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, WARP_LEVEL);
    const out = new Uint8Array(n * n * 4);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
    releaseGpu(gl.canvas);
    warp = out;
  }
  return { tile, warp };
}
export function givePaperData(d: PaperData): void {
  data ??= d.tile;
  warp ??= d.warp;
}