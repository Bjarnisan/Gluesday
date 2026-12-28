/**
 * GPU resources owned by the renderer: shared noise texture, baked paper micro-structure,
 * per-piece texture cache (by BuiltPiece.version). OWNER: renderer agent.
 */
import type { BuiltPiece } from '../build/types';
import type { GLKit } from './glkit';
import { mulberry32 } from '../util/random';
import { finish } from '../util/steps';
import { BAKE_FS, CRUMPLE_BAKE_FS, FULLSCREEN_VS, PAPER2_BAKE_FS } from './shaders/finish';
import { WEAR_BAKE_FS } from './shaders/imperfections';
import { layMap, packMap } from './shadowMap';

export interface PieceTextures {
  albedo: WebGLTexture;
  fields: WebGLTexture;
  glue: WebGLTexture | null;
  /** RG8 mipmapped: R = coverage, G = lift, carried outwards past the outline (for soft shadows: shadowMap.ts). Size (width + 2 covPad) x (height + 2 covPad). Null until a shadow is drawn with it. */
  cov: WebGLTexture | null;
  /** Empty border (texels) around the piece rect in `cov`. */
  covPad: number;
  /** Over how many texels the paper was said to bend by the first who asked for the piece. */
  bend: number;
  /** The largest lift (0..1) on the paper itself. */
  liftTop: number;
  width: number;
  height: number;
  bytes: number;
}

/** 256x256 RGBA white noise, REPEAT + LINEAR (the shared PassContext.noiseTex). */
export function createNoiseTexture(kit: GLKit): WebGLTexture {
  const gl = kit.gl;
  const rnd = mulberry32(0x5eed1234);
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
  return kit.texture({ width: 256, height: 256, data, wrap: gl.REPEAT, filter: gl.LINEAR });
}

/** Bakes the tileable 1024^2 paper texture (R tooth, G fibres, B flecks, A cells) with mipmaps. */
export function bakePaperTexture(kit: GLKit, noise: WebGLTexture): WebGLTexture {
  return bakeTileable(kit, 'render-paper-bake', BAKE_FS, noise);
}

/** Bakes the tileable 1024^2 formation texture (R flocs, G mottle, BA coating peel slope) with mipmaps. */
export function bakeFormationTexture(kit: GLKit, noise: WebGLTexture): WebGLTexture {
  return bakeTileable(kit, 'render-paper2-bake', PAPER2_BAKE_FS, noise);
}

/** Bakes the tileable 1024^2 wear texture (specks, micro-scratches, dent slopes) with mipmaps. */
export function bakeWearTexture(kit: GLKit, noise: WebGLTexture): WebGLTexture {
  return bakeTileable(kit, 'render-wear-bake', WEAR_BAKE_FS, noise);
}

/** Bakes the tileable 1024^2 crumple network (slope.xy, crease line) with mipmaps. */
export function bakeCrumpleTexture(kit: GLKit, noise: WebGLTexture): WebGLTexture {
  return bakeTileable(kit, 'render-crumple-bake', CRUMPLE_BAKE_FS, noise);
}

function bakeTileable(kit: GLKit, name: string, fs: string, noise: WebGLTexture): WebGLTexture {
  const gl = kit.gl;
  const res = 1024;
  const tex = kit.texture({ width: res, height: res, wrap: gl.REPEAT, filter: gl.LINEAR });
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.viewport(0, 0, res, res);
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
  const p = kit.program(name, FULLSCREEN_VS, fs);
  p.use().f('u_res', res).tex('u_noise', noise);
  kit.drawQuad();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  // (GLKit enabled the extension up front: enabling it now would stall on the compiles in flight)
  const aniso = kit.aniso === undefined ? gl.getExtension('EXT_texture_filter_anisotropic') : kit.aniso;
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

function setMips(gl: WebGL2RenderingContext, tex: WebGLTexture): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

export class PieceCache {
  private map = new Map<string, PieceTextures>();
  /** Pieces being uploaded a texture at a time (ahead). */
  private making = new Map<string, Generator<void, unknown>>();
  private dummy: WebGLTexture | null = null;
  constructor(private kit: GLKit) {}

  /** 1x1 black texture bound where a piece has no glue map. */
  dummyTex(): WebGLTexture {
    if (!this.dummy) this.dummy = this.kit.texture({ width: 1, height: 1, data: new Uint8Array([0, 0, 0, 0]) });
    return this.dummy;
  }

  /** covPad: empty border (texels) added around the shadow coverage texture (fixed per piece version); bend: over how many texels its paper bends. */
  get(p: BuiltPiece, covPad = 0, bend = 0): PieceTextures & { cov: WebGLTexture } {
    const t = this.bare(p, covPad, bend);
    if (!t.cov) finish(this.making.get(p.version) ?? this.shade(p, t));
    return t as PieceTextures & { cov: WebGLTexture };
  }

  /** The same without the map for its shadow (`cov`), for those who draw none: 3D paper, Ray traced, candlelight. */
  bare(p: BuiltPiece, covPad = 0, bend = 0): PieceTextures {
    const steps = this.map.has(p.version) ? null : (this.making.get(p.version) ?? this.upload(p, covPad, bend));
    for (;;) {
      const t = this.map.get(p.version);
      if (t) return t;
      steps!.next();
    }
  }

  /** The same as get, with a pause after each texture; a get in between does the rest at once. The version must be kept by gc() meanwhile. */
  *ahead(p: BuiltPiece, covPad = 0, bend = 0): Generator<void, void> {
    const t = this.map.get(p.version);
    if (t?.cov || this.making.has(p.version)) return;
    const steps = this.whole(p, t, covPad, bend);
    this.making.set(p.version, steps);
    while (this.making.get(p.version) === steps && !steps.next().done) yield;
  }

  private *whole(p: BuiltPiece, t: PieceTextures | undefined, covPad: number, bend: number): Generator<void, void> {
    try {
      yield* this.shade(p, t ?? (yield* this.upload(p, covPad, bend)));
    } finally {
      this.making.delete(p.version);
    }
  }

  private *upload(p: BuiltPiece, covPad: number, bend: number): Generator<void, PieceTextures> {
    const kit = this.kit;
    const gl = kit.gl;
    const made: WebGLTexture[] = [];
    let done = false;
    try {
      const w = p.width;
      const h = p.height;
      const a = p.albedo.data;
      const albedo = kit.texture({ width: w, height: h, data: new Uint8Array(a.buffer, a.byteOffset, a.byteLength) });
      made.push(albedo);
      setMips(gl, albedo);
      yield;
      const fields = kit.texture({ width: w, height: h, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: p.fields });
      made.push(fields);
      if (kit.colorBufferFloat) setMips(gl, fields);
      yield;
      let glue: WebGLTexture | null = null;
      if (p.glue) {
        glue = kit.texture({ width: w, height: h, data: new Uint8Array(p.glue.buffer, p.glue.byteOffset, p.glue.byteLength) });
        made.push(glue);
        setMips(gl, glue);
        yield;
      }
      const t: PieceTextures = { albedo, fields, glue, cov: null, covPad: Math.max(0, Math.round(covPad)), bend, liftTop: 0, width: w, height: h, bytes: w * h * (4 + 8 + (glue ? 4 : 0)) };
      this.map.set(p.version, t);
      done = true;
      return t;
    } finally {
      if (!done) for (const x of made) gl.deleteTexture(x);
    }
  }

  /**
   * Coverage + lift for shadows, with an extra empty border of covPad texels so that the high mip levels used for wide penumbrae never
   * hit the texture edge (no clipped/ghosted shadows). What is slow of it came with the piece from the worker, unless something was put on it since.
   */
  private *shade(p: BuiltPiece, t: PieceTextures): Generator<void, void> {
    const { gl } = this.kit, { width: w, height: h, covPad, bend } = t, own = p.shade;
    const map = own && own.of === p.fields && own.pad === covPad && own.bend === bend ? own : packMap(p.fields, w, h, covPad, bend);
    if (map !== own) yield;
    const cov = layMap(map, w, h);
    yield;
    const cw = w + 2 * covPad, ch = h + 2 * covPad;
    t.cov = this.kit.texture({ width: cw, height: ch, internalFormat: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, data: cov });
    setMips(gl, t.cov);
    t.liftTop = map.liftTop;
    t.bytes += cw * ch * 2;
  }

  gc(keep: Set<string>): void {
    const gl = this.kit.gl;
    for (const [v, steps] of [...this.making]) if (!keep.has(v)) steps.return(undefined as never);
    for (const [v, t] of this.map) {
      if (keep.has(v)) continue;
      gl.deleteTexture(t.albedo);
      gl.deleteTexture(t.fields);
      if (t.cov) gl.deleteTexture(t.cov);
      if (t.glue) gl.deleteTexture(t.glue);
      this.map.delete(v);
    }
  }

  dispose(): void {
    this.gc(new Set());
    if (this.dummy) this.kit.gl.deleteTexture(this.dummy);
    this.dummy = null;
  }
}
