/**
 * The one place that says when paper keeps a bend. Bent, its outside is stretched and its inside squeezed by half its thickness over the radius. Beyond
 * about 0.8 % fibres slip and bonds between them break (paper breaks altogether at 2 to 4 %): that bend stays. So thick card is marked by a bend that
 * thin paper only leans into, and does it in few, wide, crude lines; thin paper takes many fine ones. Everything that is folded, dog-eared, dented,
 * peeled, crumpled or buckled goes by this.
 *
 * ESTIMATES: the share of stretch is what paper as a material is said to take before it yields (0.5 to 1 %), not measured here; the width of a crease
 * is by eye from photos without a scale (references 05-folds-creases: the line is about as wide as the sheet is thick, and more in board).
 */
export interface Paper { thicknessMm: number }

const STRETCH = 0.008;

export const YIELD = {
  /** Tightest bend that leaves nothing behind, 1/mm. */
  limit: (p: Paper): number => (2 * STRETCH) / Math.max(0.04, p.thicknessMm),
  /** Half the width of the line it breaks in, mm. */
  wide: (p: Paper): number => 0.1 + 0.8 * p.thicknessMm,
  /** How much of an angle stays when a crease is opened and laid flat, after it was folded `times` times. */
  stays: (angle: number, times = 1): number => Math.sign(angle) * Math.max(0, Math.abs(angle) - 0.12) * (0.1 + 0.05 * Math.min(4, times)),
  /** How broken the fibres are at a bend of `turn` radians in one line, 0..1: nothing below a few degrees, all of it when folded right over. */
  broken: (turn: number, times = 1): number => Math.min(1, Math.max(0, (Math.abs(turn) - 0.1) / 2.2) ** 0.7 * (0.8 + 0.2 * Math.min(4, times))),
  /** What a hand presses with, against the stiffness of the sheet (per mm3): a step of one card is spanned over about a centimetre by card, a few mm by thin paper. */
  press: (thicknessMm: number): number => 9e-4 * (0.3 / Math.max(0.05, thicknessMm)) ** 1.5,
  /** How hard glue holds what it touches (per mm4). */
  grip: 0.05,
};
