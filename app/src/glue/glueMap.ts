/**
 * Procedural glue maps. OWNER: glue/tape agent.
 * PLACEHOLDER: no glue. Replace with real glue-stick streaks, PVA beads, overspray, glitter...
 */
import type { CutResult } from '../build/types';
import type { PaperType, PieceLook } from '../model/types';

export interface GlueMapArgs {
  cut: CutResult;
  /** Texture rect origin in the cut's (mask px) coordinates, and its size. */
  rectX: number;
  rectY: number;
  width: number;
  height: number;
  look: PieceLook;
  paper: PaperType;
  pxPerMm: number;
  seed: number;
}

/**
 * Returns RGBA8 (width*height*4) or null when there's nothing to draw:
 *  R = adhesive under the piece, G = visible glue on the surface below (smear/overspray),
 *  B = bead/blob height, A = glitter/sparkle mask.
 */
export function buildGlueMap(args: GlueMapArgs): Uint8ClampedArray | null {
  void args;
  return null;
}
