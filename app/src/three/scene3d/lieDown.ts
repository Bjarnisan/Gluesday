/**
 * How a glued sheet comes to lie on what is under it (Project.liesAs), in 3D paper and in photos alike: at every spot on what is there, on the lap of another
 * piece where it laps over it, and a few millimetres beside that down on the card, held by its glue. Before, a photo pressed it down only as far as it sagged by
 * itself: a strip held up along one edge stayed level with that edge, the next one lay on that, and the sixth band of a rainbow hung three millimetres over its card.
 * Pure; millimetres.
 */
import type { BuiltPiece } from '../../build/types';
import { DRAWS } from '../../glue/stuckDown';
import type { GlueTypeId } from '../../model/types';
import { drapeSteps, maxFilter, NONE, soften, type Grid } from './heightfield';

/**
 * Tightest bend of a sheet that is stuck down on both sides of it, mm: beside another sheet tissue is down after about half a mm, construction paper after 1 or 2, card after 2 or 3. So the
 * rim of what lies under it shows as a soft step, as strong as that is thick: laid down without one a piece looks printed.
 */
const bendMm = (stiffness: number, glue: GlueTypeId): number => 1.6 * 9 ** Math.min(1, Math.max(0, stiffness)) * (DRAWS[glue] ?? 1);
/** Does it lie over anything at all: is there a step under it. */
export function laps(support: Grid): boolean {
  let low = Infinity, top = -Infinity;
  for (const v of support.z) if (v > NONE / 2) { if (v < low) low = v; if (v > top) top = v; }
  return top - low > 0.02;
}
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

/** The underside of `piece` on `support` (drape()'s, with its `reachMm`): close beside every step under it. */
export function* lieDown(support: Grid, piece: BuiltPiece, stiffness: number, reachMm: number): Generator<void, Grid> {
  const b = yield* drapeSteps(support, bendMm(stiffness, piece.look.glue.type), reachMm);
  // (on a plain sheet there is nothing to come down from)
  if (laps(support)) notSteeper(b, steepest(stiffness, piece.paper.id));
  return b;
}

/**
 * Paper bends one way at a time. Over a straight edge lieDown() gives one bend, which costs the sheet nothing; where edges meet, or a snippet lies under it, it went down between them in soft round
 * hollows, as cloth or soft plastic does ("This looks too wavy. Paper can't stretch like that": owner, 2 Jan 2027). There it takes the shape of `plate`, the same sheet laid by the sum that lets it
 * bend one way only (raytrace/shape/plate.ts): flat faces and straight bends. That one alone made every step under it too soft to see. In place, in `b`.
 * TWO_WAYS: from so much bending in both directions at once (the root of its Gaussian curvature, 1/mm) on; WIDE_MM: looked at over so much of it; AROUND_MM, BY_MM: so far round such a place, going over in so much.
 */
const TWO_WAYS = 0.008, WIDE_MM = 2.9, AROUND_MM = 4, BY_MM = 6, RIM_MM = 2.6;
export function* oneWay(b: Grid, plate: Grid, support: Grid, from = TWO_WAYS): Generator<void, void> {
  const { w, h, cell } = b, n = w * h, d = Math.max(1, Math.round(1 / cell)), e = Math.round(RIM_MM / cell), dd = (d * cell) ** 2, on = (k: number): boolean => support.z[k] > NONE / 2, z = Float32Array.from(b.z, (v, k) => (on(k) ? v : 0)), much = new Float32Array(n);
  soften(z, support, WIDE_MM);
  yield;
  let any = false;
  for (let j = e; j < h - e; j++) for (let i = e; i < w - e; i++) {
    const k = j * w + i, u = d * w;
    // (the mean above is not to be trusted right at the rim)
    if (!on(k - e) || !on(k + e) || !on(k - e * w) || !on(k + e * w)) continue;
    if (!on(k) || !on(k - d) || !on(k + d) || !on(k - u) || !on(k + u) || !on(k - u - d) || !on(k - u + d) || !on(k + u - d) || !on(k + u + d)) continue;
    const xx = (z[k - d] + z[k + d] - 2 * z[k]) / dd, yy = (z[k - u] + z[k + u] - 2 * z[k]) / dd, xy = (z[k + u + d] - z[k + u - d] - z[k - u + d] + z[k - u - d]) / (4 * dd), t = Math.sqrt(Math.abs(xx * yy - xy * xy)) / from - 1;
    if (t > 0) (much[k] = Math.min(1, t)), (any = true);
  }
  if (!any) return;
  yield;
  maxFilter(much, w, h, Math.round(AROUND_MM / cell));
  yield;
  soften(much, support, BY_MM);
  for (let k = 0; k < n; k++) if (on(k)) b.z[k] += Math.min(1, much[k]) * (plate.z[k] - b.z[k]);
}
/** How much harder than a hand usually presses a sheet it was rubbed down on what it was glued over, for that sum. */
export const RUBBED_DOWN = 30;
