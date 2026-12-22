/** Draws the baked peel marks (render/peelBake.ts) over the card, in the card's own paper colours. */
import type { PeelMark } from '../model/types';
import type { GLKit } from './glkit';
import { bakePeelMarks, peelKey } from './peelBake';
import { PEEL_FS, PEEL_VS } from './shaders/peel';

export interface PeelTexture {
  key: string;
  tex: WebGLTexture;
}

export interface PeelCard {
  /** Card size, canvas px. */
  width: number;
  height: number;
  pxPerMm: number;
  view: Float32Array;
  /** Card colour (sRGB 0..1). */
  base: readonly number[];
  /** The paper's core colour (sRGB 0..1) and whether it is dyed through. */
  core: readonly number[];
  dyedThrough: boolean;
  /** Unit vector towards the key light. */
  light: readonly number[];
  /** The card's picture and its placing (the piece program's u_imgMap), if it has one. */
  image: WebGLTexture | null;
  imgMap: readonly number[];
}

/**
 * Updates the cached texture and draws; returns the cache (null = no marks). No marks = nothing drawn (bit-identical
 * frame). Leaves the blend function at premultiplied over.
 */
export function drawPeels(
  kit: GLKit,
  peels: readonly PeelMark[] | undefined,
  cache: PeelTexture | null,
  card: PeelCard,
  dummy: WebGLTexture,
): PeelTexture | null {
  const gl = kit.gl;
  if (!peels || peels.length === 0) {
    if (cache) gl.deleteTexture(cache.tex);
    return null;
  }
  const wMm = card.width / card.pxPerMm, hMm = card.height / card.pxPerMm;
  const key = peelKey(peels, wMm, hMm);
  if (!cache || cache.key !== key) {
    if (cache) gl.deleteTexture(cache.tex);
    const bake = bakePeelMarks(peels, wMm, hMm);
    cache = bake ? { key, tex: kit.texture({ width: bake.width, height: bake.height, data: bake.data, mipmap: true }) } : null;
  }
  if (!cache) return null;
  try {
    const p = kit.program('render-peel', PEEL_VS, PEEL_FS);
    p.use()
      .tex('u_peel', cache.tex)
      .tex('u_image', card.image ?? dummy)
      .f('u_hasImage', card.image ? 1 : 0)
      .f('u_imgMap', card.imgMap[0], card.imgMap[1], card.imgMap[2], card.imgMap[3])
      .mat3('u_view', card.view)
      .f('u_size', card.width, card.height)
      .f('u_sizeMm', wMm, hMm)
      .f('u_base', card.base[0], card.base[1], card.base[2])
      .f('u_core', card.core[0], card.core[1], card.core[2], card.dyedThrough ? 1 : 0)
      .f('u_light', card.light[0], card.light[1], card.light[2]);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.f('u_add', 0);
    kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE);
    p.f('u_add', 1);
    kit.drawQuad();
  } catch (e) {
    console.error('peel marks failed', e);
  } finally {
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  return cache;
}
