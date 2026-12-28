/**
 * The glitter layer's draw (docs/GLITTER.md 1.8): the `glitter-slots` program, one R8 presence texture per lattice (per
 * ink and flake size of a deposit), and `draw`, which gluePass.drawGlitterLayer delegates to.
 *
 * - Textures: one byte per slot, uploaded with UNPACK_ALIGNMENT 1 (525 is not a multiple of 4), NEAREST, read with
 *   texelFetch. Keyed by deposit id + lattice key (the id is a content hash, so a key never goes stale); an LRU keeps at
 *   most MAX_TEXTURES, and `dispose` frees them. A lattice wider than the GL limit is skipped (it draws nothing).
 * - The deposit is decoded elsewhere (glitter/deposit/cache.ts). A layer whose deposit is not decoded yet draws nothing
 *   and asks for the decode; the decode's completion bumps `glitterEpoch()`, which the Renderer's scene key carries.
 * - The quad covers only the occupied slots of the lattice (plus a margin), so a lettering-sized deposit costs a small
 *   rectangle, not the card.
 * - Render view off (the project's lighting is the working view's WORK_LIGHTING): `u_flat`.
 * - No height is written and no backdrop is read: the shader outputs premultiplied colour for the pass's standard blend.
 */
import { charTexture } from '../../burn/charTex';
import { WORK_LIGHTING } from '../../engine/workingView';
import { getAssetBlob } from '../../assets/assetStore';
import type { PassContext, RenderLayer } from '../../render/contracts';
import { inPicture, pictureOf } from '../../render/inPicture';
import { mat3Mul, type GLKit, type Program } from '../../render/glkit';
import { affDet, isIdentity } from '../follow';
import type { GlitterLayer } from '../../model/types';
import { depositCache, startDecode } from '../deposit/cache';
import { liveDepositOf } from '../deposit/live';
import type { Lattice } from '../deposit/format';
import { GLITTER_SLOTS_FS, GLITTER_SLOTS_VS } from './shaders';
import { hexRgb, latticeSalt, occupiedBox, presenceTexels, sheenOf, sizeClass, toLinear } from './look';

export const GLITTER_PROGRAM = 'glitter-slots';
/** Lattice textures kept (an LRU); a deposit has at most 8 lattices. */
export const MAX_TEXTURES = 32;

export interface GlitterPassDeps {
  /** Binds the accumulation target (colour only) and sets the pass's blend (ONE, ONE_MINUS_SRC_ALPHA). */
  restore(ctx: PassContext): void;
  /** The pass's light and camera uniforms (u_L, u_Lcol, u_Acol, u_amb, u_int, u_soft, u_lnorm, u_cam). */
  setLight(p: Program, ctx: PassContext): void;
  /** Target px per canvas px. */
  targetPxPerCanvasPx(ctx: PassContext): number;
  /** The program, compiled on first use (gluePass times it with its other lazy GPU resources). */
  program(name: string, vs: string, fs: string): Program;
}

interface TexEntry {
  tex: WebGLTexture;
  w: number;
  h: number;
  box: [number, number, number, number] | null;
  used: number;
  /** A lattice that is being blown (deposit/live.ts): the version of the bytes that were uploaded. */
  version?: number;
}

export interface GlitterPass {
  /** [name, vs, fs, layout] for the glue warm-up (layout 2 = the accumulation target). */
  programList(): [string, string, string, 2][];
  draw(ctx: PassContext, layer: GlitterLayer, rl: RenderLayer): void;
  /** Number of lattice textures alive (tests, diagnostics). */
  textureCount(): number;
  dispose(): void;
}

export function createGlitterPass(kit: GLKit, deps: GlitterPassDeps): GlitterPass {
  const gl = kit.gl;
  const textures = new Map<string, TexEntry>();
  let serial = 0;
  let maxSize = 0;

  function texFor(id: string, lat: Lattice): TexEntry | null {
    const key = `${id}|${lat.key}`;
    let e = textures.get(key);
    if (!e) {
      if (!maxSize) maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      if (lat.w > maxSize || lat.h > maxSize || lat.data.length < lat.w * lat.h) return null;
      const box = occupiedBox(lat.data, lat.w, lat.h);
      const tex = kit.texture({
        width: lat.w,
        height: lat.h,
        internalFormat: gl.RG8,
        format: gl.RG,
        type: gl.UNSIGNED_BYTE,
        data: presenceTexels(lat.data, lat.w * lat.h),
        filter: gl.NEAREST,
        mipmap: true,
      });      e = { tex, w: lat.w, h: lat.h, box, used: 0 };
      textures.set(key, e);
      if (textures.size > MAX_TEXTURES) {
        const old = [...textures.entries()].sort((a, b) => a[1].used - b[1].used).slice(0, textures.size - MAX_TEXTURES);
        for (const [k, v] of old) {
          gl.deleteTexture(v.tex);
          textures.delete(k);
        }
      }
    }
    e.used = ++serial;
    return e;
  }

  /** The texture of a lattice that changes while a blow is shown: uploaded again whenever its version moved on. */
  function liveTexFor(layerId: string, lat: Lattice, version: number): TexEntry | null {
    const key = `live:${layerId}|${lat.key}`;
    const old = textures.get(key);
    if (old && (old.w !== lat.w || old.h !== lat.h)) {
      gl.deleteTexture(old.tex);
      textures.delete(key);
    }
    const e = texFor(`live:${layerId}`, lat);
    if (!e) return null;
    if (e.version !== version) {
      if (e.version !== undefined) {
        gl.bindTexture(gl.TEXTURE_2D, e.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, lat.w, lat.h, gl.RG, gl.UNSIGNED_BYTE, presenceTexels(lat.data, lat.w * lat.h));
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      e.version = version;
      // flakes come down anywhere: the whole lattice is drawn
      e.box = [0, 0, lat.w - 1, lat.h - 1];
    }
    return e;
  }

  return {
    programList: () => [[GLITTER_PROGRAM, GLITTER_SLOTS_VS, GLITTER_SLOTS_FS, 2]],

    draw(ctx, layer, _rl) {
      const id = layer.depositId;
      if (!id) return;
      const blown = liveDepositOf(layer.id);
      const dep = blown ? blown.deposit : depositCache.get(id);
      if (!dep) {
        // not decoded yet: ask for it (a no-op when it is decoding or known bad); the epoch redraws the frame when done
        const blob = getAssetBlob(id);
        if (blob) void startDecode(id, blob);
        return;
      }
      if (!dep.lattices.length) return;
      deps.restore(ctx);
      // glitter that follows its glue (glitter/follow.ts): the lattice is placed through the layer's map, so the view matrix
      // takes it first; a scale in the map scales the flakes' pixel size with it
      const fm = blown ? undefined : layer.follow?.m;
      const seen = pictureOf(ctx);
      const view = fm && !isIdentity(fm) ? mat3Mul(seen.view, new Float32Array([fm[0], fm[1], 0, fm[2], fm[3], 0, fm[4], fm[5], 1])) : seen.view;
      const tpmm = deps.targetPxPerCanvasPx(seen) * ctx.pxPerMm * (fm && !isIdentity(fm) ? Math.sqrt(Math.abs(affDet(fm))) : 1);
      const flat = ctx.project.lighting === (WORK_LIGHTING as unknown) ? 1 : 0;
      const opacity = Math.max(0, Math.min(1, layer.opacity));
      for (const lat of dep.lattices) {
        const e = blown ? liveTexFor(layer.id, lat, blown.version) : texFor(id, lat);
        if (!e || !e.box) continue;
        const sh = sheenOf(lat.ink, layer.metal);
        const glint = hexRgb(sh.glint).map(toLinear);
        const body = hexRgb(sh.body).map(toLinear);
        const [x0, y0, x1, y1] = e.box;
        const p = deps.program(GLITTER_PROGRAM, GLITTER_SLOTS_VS, GLITTER_SLOTS_FS);
        p.use()
          .mat3('u_view', view)
          .f('u_box', x0 - 1.5, y0 - 1.5, x1 + 1.5, y1 + 1.5)
          .f('u_pitch', lat.pitchMm)
          .f('u_pxPerMm', ctx.pxPerMm)
          .tex('u_lat', e.tex)
          .f('u_tpmm', tpmm)
          .f('u_glint', glint[0], glint[1], glint[2])
          .f('u_body', body[0], body[1], body[2])
          // (by layer, not by deposit: a blow or one more pour must not make the flakes that stay sparkle differently)
          .f('u_salt', latticeSalt(layer.id, lat.key))
          .f('u_chunk', sizeClass(lat.pitchMm))
          .f('u_flat', flat)
          .f('u_holo', lat.ink === 'holo' ? 1 : 0)
          .f('u_new', layer.metal === 2 ? 1 : 0)
          .f('u_opacity', opacity);
        const char = charTexture(gl, ctx.project.burn);
        p.tex('u_char', char.tex).f('u_charRect', ...char.rect);
        const ld = p.loc('u_dim');
        if (ld) gl.uniform2i(ld, e.w, e.h);
        deps.setLight(p, ctx);
        inPicture(gl, ctx, () => kit.drawQuad());
      }
    },

    textureCount: () => textures.size,

    dispose() {
      for (const e of textures.values()) gl.deleteTexture(e.tex);
      textures.clear();
    },
  };
}
