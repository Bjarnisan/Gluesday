/**
 * The rim of a cut piece and the outside of a card's fold as paper has them, in a final picture (RND-227, cards with `Project.rimmedAs`).
 * Judges of our photos named one sign: a bright line of one width and one brightness all along every white edge.
 *
 * MEASURED on 7 photos of real cards and 1 of a scissor-cut white star: over its own face a real pale edge is 3 to 4 steps of lightness (of 100)
 * brighter where it is seen at all, on about half of its length, in runs of a millimetre or a few; elsewhere it is as light as the face. The
 * outer fold of a standing card: 0 to 6. Ours were 9 to 16, unbroken from end to end.
 *
 * Why: the side of a cut sheet stood square to the face and faced the lamp. A real one leans: the blade draws the fibres down, so most of it
 * takes the light as the face does; only where the blade rolled it over does it catch more. A fold is not one round either.
 */
import { fbm2D } from '../../geometry/noise';

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How much the blade rolled the rim over at a spot, 0..1: in runs of a few millimetres, most of an edge not at all, over softly. */
export const turnedAt = (x: number, y: number, seed: number): number => smooth(-0.04, 0.3, fbm2D(x, y, seed ^ 0x71d, 4.5, 2));

/** How far out the foot of a cut side runs for each mm of its height. (At 2.4 a white piece on black looked like a bevelled plaque.) */
export const LEAN_RUN = 0.5;
/** ... on printed paper, whose white core beside the print would show as a border if the side leant far. */
export const LEAN_PRINTED = 0.5;

/** How far the side looks from facing up where the blade rolled it over, degrees (a clumsy hand more). Elsewhere it takes the light as the face does. */
const ROLLED = 7, ROLLED_MORE = 6;

/** How far the side of a sheet looks from facing up at a spot, radians: 0 where it was left as it was cut. `mess` 0..1. */
export const tiltAt = (x: number, y: number, seed: number, mess: number): number => ((ROLLED + ROLLED_MORE * clamp(mess)) * turnedAt(x, y, seed) * Math.PI) / 180;
/** How deep the rim of the face is squeezed at a spot, against the mean squeeze of the blades (shape/life.ts): hardly at all off the turned runs. */
export const squeezeAt = (u: number, v: number, seed: number): number => 0.15 + turnedAt(u, v, seed);

/** The round of a standing card's outer fold, mm of arc: a scored fold in card is a tight one (its outer radius under half a millimetre). */
export const FOLD_ROUND_MM = 0.12;
/** How far a fold leaves that round, mm, here out and there in over a centimetre or so, and where across it. */
const CRUSH_MM = 0.006, CRUSH_AT = 0.08, CRUSH_WIDE = 0.09;

/** How a fold was pressed, mm outwards, at `along` it and `s` from its crease on the front. 0 on the crease itself, where the other page joins. */
export function crushedAt(along: number, s: number, seed: number, amount: number): number {
  if (s <= 0 || s > CRUSH_AT + 3 * CRUSH_WIDE) return 0;
  return CRUSH_MM * amount * 2 * fbm2D(along, 1.3, seed ^ 0x6e1, 11, 2) * Math.min(1, s / 0.05) * Math.exp(-(((s - CRUSH_AT) / CRUSH_WIDE) ** 2));
}

/** Where the middle of that round lies, mm from the crease, and how wide the band of crushed fibres on it is. */
export const CREST_AT = 0.065, CREST_WIDE = 0.2;
/** The share of the light the crushed fibres of a crest keep back, and how much it goes up and down along the fold. */
const CREST_DIM = 0.19, CREST_WANDER = 0.16;

/**
 * How much of the light the crest of a fold at `along` it keeps back, 0..1: the round of a fold faces the lamp where no page does, and on a
 * perfect round that was one bright line from end to end. Crushed fibres dull all of it, a little more or less from centimetre to centimetre,
 * and in a few short places hardly at all.
 */
export function crestDim(along: number, seed: number): number {
  const wander = CREST_WANDER * fbm2D(along, 5.3, seed ^ 0x1b7, 10, 2);
  return clamp(CREST_DIM + wander - 0.12 * smooth(0.2, 0.7, fbm2D(along, 9.1, seed ^ 0x4e, 5, 1)));
}
