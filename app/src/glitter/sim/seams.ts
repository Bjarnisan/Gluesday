/**
 * The seam rules of the blow (docs/GLITTER.md 1.5, "Seam rules"; the design's section 3.2 traps):
 *  - windward up-step: a flake sliding up the card against a step of height h (the edge of a piece lying on the card) is
 *    caught with p = clamp((h / L - 0.1) / 0.4) x seamCatch, L = the flake size; the catch is a small wedge of slots just
 *    below the edge that fills up, after which flakes ride over it. Fine flakes (L 0.2 mm) are caught by a 0.3 mm step
 *    with p = 1, chunky ones (L 1 mm) with 0.5, and a wedge holds many more of the fine ones per mm of edge;
 *  - lee band behind a down-step: within 5 h, a passing flake is caught with 0.12 x seamCatch, but only in pockets (a
 *    hashed 7.5 % of the slots), so the lee line is sparse and breaks into clumps and gaps;
 *  - a lifted edge is skipped in the slice.
 * All of it is arithmetic on numbers the caller passes in: no randomness here.
 */

/** Smallest step (0.01 mm units) that counts as a seam: 0.05 mm. */
export const STEP_MIN_CENTI = 5;
/** Lee: catch probability for a flake that crosses a down-step, the band width per mm of step, the share of pocket slots. */
export const LEE_TRAP_P = 0.12;
export const LEE_BAND_PER_MM = 5;
export const LEE_POCKET_FILL = 0.075;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Probability that a flake of size `flakeMm` sliding into an up-step of `hMm` is caught (before the wedge is full). */
export function catchWindward(hMm: number, flakeMm: number, seamCatch: number): number {
  return clamp01((hMm / flakeMm - 0.1) / 0.4) * seamCatch;
}

/** Slots deep the wedge of an up-step of `hMm` is for a lattice pitch `pitchMm` (about 1.5 x the step, at most 2 mm). */
export function wedgeDepth(hMm: number, pitchMm: number): number {
  return Math.max(1, Math.min(12, Math.ceil(Math.min(hMm * 1.5, 2) / pitchMm)));
}
