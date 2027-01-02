/**
 * How a glued sheet comes to lie on what is under it (Project.liesAs), in 3D paper and in photos alike: at every spot on what is there, on the lap of another
 * piece where it laps over it, and a few millimetres beside that down on the card, held by its glue. Before, a photo pressed it down only as far as it sagged by
 * itself: a strip held up along one edge stayed level with that edge, the next one lay on that, and the sixth band of a rainbow hung three millimetres over its card.
 * Pure; millimetres.
 */
import { fbmAt } from '../../geometry/noise';
import type { BuiltPiece } from '../../build/types';
import { DRAWS } from '../../glue/stuckDown';
import type { GlueTypeId } from '../../model/types';
import { drapeSteps, NONE, type Grid } from './heightfield';

/**
 * Tightest bend of a sheet that is stuck down on both sides of it, mm: beside another sheet tissue is down after about half a mm, construction paper after 1 or 2, card after 2 or 3. So the
 * rim of what lies under it shows as a soft step, as strong as that is thick: laid down without one a piece looks printed.
 */
const bendMm = (stiffness: number, glue: GlueTypeId): number => 1.6 * 9 ** Math.min(1, Math.max(0, stiffness)) * (DRAWS[glue] ?? 1);
/** Where it did not stick it spans so many times that, over spots of about this size (of the noise), mm; the worst hand leaves that much of it so. */
const SPANS = 6, SPOT_MM = 9, LEFT = 0.3;

/** Does it lie over anything at all: is there a step under it. */
export function laps(support: Grid): boolean {
  let low = Infinity, top = -Infinity;
  for (const v of support.z) if (v > NONE / 2) { if (v < low) low = v; if (v > top) top = v; }
  return top - low > 0.02;
}
/** So much of the waves and the bow it has of its own is left to a sheet that was pressed down over the edge of another and stuck there. */
export const PLAY = 0.5;

/** How well it was pressed down everywhere, 0..1: the ladder itself, no cutting table. */
export const handOf = (p: BuiltPiece): number => Math.min(1, Math.max(0, p.look.cut.skill));

/**
 * The steepest slope a sheet lies at where it was glued down over something. To go down into a hollow and up again it must be longer than the ground under it, by about half the square of
 * its slope, and paper gives little before it tears: tissue some 6 in a hundred, printer paper and construction paper about 4, card stock 2; crepe and felt, which are soft cloths of fibres, 15.
 * So 19 degrees for tissue, 17 and 16, 11, and 29. (Common figures for how far paper stretches, not measured on ours.) A step of one sheet's own thickness is flatter than that anyway.
 */
export const steepest = (stiffness: number, paper: string): number => Math.sqrt(2 * (paper === 'felt' || paper === 'crepe' ? 0.15 : 0.062 - 0.047 * Math.min(1, Math.max(0, stiffness))));
/** Lifts `b` where it goes down steeper than that, from what stands beside it. */
function notSteeper({ z, w, h, cell }: Grid, slope: number): void {
  const a = slope * cell, d = a * Math.SQRT2, from = (q: number, p: number, mm: number): void => { if (z[q] > NONE / 2 && z[p] - mm > z[q]) z[q] = z[p] - mm; };
  for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q++) { if (i) from(q, q - 1, a); if (j) { from(q, q - w, a); if (i) from(q, q - w - 1, d); if (i < w - 1) from(q, q - w + 1, d); } }
  for (let j = h - 1, q = w * h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, q--) { if (i < w - 1) from(q, q + 1, a); if (j < h - 1) { from(q, q + w, a); if (i) from(q, q + w - 1, d); if (i < w - 1) from(q, q + w + 1, d); } }
}

/** The underside of `piece` on `support` (drape()'s, with its `reachMm`). Where it did not stick is the same in every view. */
export function* lieDown(support: Grid, piece: BuiltPiece, stiffness: number, reachMm: number): Generator<void, Grid> {
  const r = bendMm(stiffness, piece.look.glue.type), tight = yield* drapeSteps(support, r, reachMm), poor = 1 - handOf(piece), left = LEFT * poor * poor;
  // (on a plain sheet there is nothing to come down from)
  if (!laps(support)) return tight;
  const slope = steepest(stiffness, piece.paper.id);
  if (left < 0.01) return notSteeper(tight, slope), tight;
  yield;
  const wide = yield* drapeSteps(support, SPANS * r, reachMm), spots = fbmAt(piece.seed ^ 0x3c91, SPOT_MM, 2), { w, h, x0, y0, cell } = support;
  // (the noise is about even between -0.5 and 0.5)
  const from = 0.5 - left;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    if (!(wide.z[k] > tight.z[k] + 1e-3)) continue;
    const t = Math.min(1, Math.max(0, (spots(x0 + i * cell, y0 + j * cell) - from + 0.2) / 0.4));
    if (t > 0) tight.z[k] += t * t * (3 - 2 * t) * (wide.z[k] - tight.z[k]);
  }
  notSteeper(tight, slope);
  return tight;
}
