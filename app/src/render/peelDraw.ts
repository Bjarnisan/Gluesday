/** Draws the baked peel marks (render/peelBake.ts) over the card, in the card's own paper colours. */
import type { PeelMark } from '../model/types';
import type { GLKit } from './glkit';
import { PeelBook, peelKey } from './peelBake';
import { PEEL_FS, PEEL_VS } from './shaders/peel';

export interface PeelTexture {
  key: string;
  /** Null: the marks cannot be seen. */
  tex: WebGLTexture | null;
  book: PeelBook;
  /** The marks it was made from. */
  peels: readonly PeelMark[];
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

/** Only some cards need it: render/rarePrograms.ts. */
export const PEEL = ['render-peel', PEEL_VS, PEEL_FS] as const;
/** A card with marks was opened: their program is made beside the page. */
export function peelsSoon(kit: GLKit): void {
  kit.programAsync(...PEEL).catch(() => {}); // (the draw that needs it says what is wrong)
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
    if (cache?.tex) gl.deleteTexture(cache.tex);
    return null;
  }
  const wMm = card.width / card.pxPerMm, hMm = card.height / card.pxPerMm;
  const key = cache?.peels === peels && cache.key.endsWith(`|${wMm}x${hMm}`) ? cache.key : `${peelKey(peels, wMm, hMm)}|${wMm}x${hMm}`;
  if (!cache || cache.key !== key) {
    const book = cache?.book ?? new PeelBook(), { bake, changed } = book.to(peels, wMm, hMm);
    let tex = cache?.tex ?? null;
    if (tex && (!bake || changed === 'all')) tex = (gl.deleteTexture(tex), null);
    if (bake && !tex) tex = kit.texture({ width: bake.width, height: bake.height, data: bake.data, mipmap: true });
    else if (tex && bake && changed && changed !== 'all' && changed[2] > changed[0] && changed[3] > changed[1]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, bake.width);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, changed[0], changed[1], changed[2] - changed[0], changed[3] - changed[1], gl.RGBA, gl.UNSIGNED_BYTE, bake.data, (changed[1] * bake.width + changed[0]) * 4);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    cache = { key, tex, book, peels };
  }
  if (!cache.tex) return cache;
  try {
    const p = kit.program(...PEEL);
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
