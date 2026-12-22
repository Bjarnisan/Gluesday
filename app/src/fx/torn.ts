/**
 * Where a piece tears on its way off (tear.ts says whether). Worked out in the piece's own frame (not turned, not mirrored),
 * so that the animation on the card and the scrap on the desk get the very same shape.
 */
import { hashSeed, mulberry32 } from '../util/random';
import type { PaperFx } from './paperFx';
import { biteAt, ripToShare, ringBounds } from './rip';
import type { Corner, Pt } from './types';

/** A corner of the card's view as a corner of the piece's own frame. */
export const ownCorner = (corner: Corner, flipX: boolean): Corner => (flipX ? ([1, 0, 3, 2] as const)[corner] : corner);

export interface TornArgs {
  /** In the piece's own frame, mm. */
  rings: readonly (readonly Pt[])[];
  /** The corner it is pulled by, own frame. */
  corner: Corner;
  /** A small rip takes this share off at the opposite corner; 0 = it tears in half. */
  bite: number;
  grainAngle: number;
  paper: PaperFx;
  seed: number;
}

/** The torn edge, own frame. A bite is a closed ring; a tear in half runs right across the long side. */
export function tornPath(a: TornArgs): Pt[] {
  const seed = hashSeed(a.seed, 'torn', a.corner);
  const b = ringBounds(a.rings);
  const at = (k: Corner): Pt => [k === 0 || k === 3 ? b.x0 : b.x1, k < 2 ? b.y0 : b.y1];
  if (a.bite > 0) return biteAt({ rings: a.rings, at: at(((a.corner + 2) % 4) as Corner), share: a.bite, paper: a.paper, seed });
  // across the long side, starting at the end nearest the pulled corner
  const [x, y] = at(a.corner);
  const from: Pt = b.x1 - b.x0 >= b.y1 - b.y0 ? [x, (b.y0 + b.y1) / 2] : [(b.x0 + b.x1) / 2, y];
  return ripToShare({ rings: a.rings, from, share: 0.36 + 0.28 * mulberry32(seed)(), grainAngle: a.grainAngle, paper: a.paper, seed });
}
