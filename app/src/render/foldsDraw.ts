/** Standard view: a sheet's folds (sheet/folds.ts) for the piece program (shaders/folds.ts). */
import { waitFor } from '../crumple/maps';
import type { PaperParams } from '../model/types';
import { smoothedPicture, smoothedReady } from '../raytrace/smoothed';
import { foldAmount, hasFolds } from '../sheet/folds';
import type { GLKit, Program } from './glkit';

let loaded = false;
export const foldsReady = (): boolean => loaded;
/** Fetched at once: a picture that is made before it has come waits for it as it waits for creases (crumple/maps.ts). */
if (typeof createImageBitmap === 'function') waitFor(smoothedReady().then(() => void (loaded = true)));

const textures = new WeakMap<GLKit, { tex: WebGLTexture; loaded: boolean }>();
function texture(kit: GLKit): WebGLTexture {
  const had = textures.get(kit);
  // (a restarted graphics card gets a new kit; asking it for each piece whether the picture is still there made every frame wait)
  if (had && had.loaded === loaded) return had.tex;
  const { gl } = kit;
  if (had) gl.deleteTexture(had.tex);
  const tex = kit.texture({ width: 1024, height: 1024, data: smoothedPicture(), filter: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE, mipmap: true });
  textures.set(kit, { tex, loaded });
  return tex;
}

/** The renderer goes, the graphics context lives on: its picture is freed. */
export function dropFolds(kit: GLKit): void {
  const had = textures.get(kit);
  if (had) kit.gl.deleteTexture(had.tex);
  textures.delete(kit);
}

/** Sets what the piece program reads; returns the u_wrinkle left for the older crumple code (0 when the sheet has folds). */
export function setFolds(p: Program, kit: GLKit, paper: string, pp: PaperParams): number {
  const on = hasFolds(paper, pp), a = foldAmount(on ? pp.wrinkle : 0);
  p.tex('u_folds', texture(kit)).f('u_foldAmt', a.slope, a.fine, a.torn).f('u_foldMarks', on && pp.folds === 2 ? 1 : 0);
  return on ? 0 : Math.min(1, Math.max(0, pp.wrinkle));
}
