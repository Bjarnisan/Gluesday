/**
 * The rim of a cut piece and the outside of a card's fold as paper has them, in a final picture (RND-227, cards with `Project.rimmedAs`).
 * Judges of our photos named one sign: a bright line of one width and one brightness all along every white edge.
 *
 * MEASURED on 7 photos of real cards and 1 of a scissor-cut white star: over its own face a real pale edge is 3 to 4 steps of lightness (of 100)
 * brighter where it is seen at all, on about half of its length, in runs of a millimetre or a few; the outer fold of a standing card 0 to 6.
 * Ours were 9 to 16, unbroken from end to end.
 *
 * Why: the side of a cut sheet was one smooth wall as white as the face. A real one is cut fibres, which shade each other; only where the blade
 * rolled the rim over does it catch the light like the face, in long runs. A fold is not one round either: it was pressed harder here than there.
 */
import { fbm2D } from '../../geometry/noise';
import type { RtMesh } from '../scene';

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much the blade rolled the rim over at a spot, 0..1: in runs of a few millimetres, most of an edge not at all. */
export const turnedAt = (x: number, y: number, seed: number): number => smooth(0.02, 0.3, fbm2D(x, y, seed ^ 0x71d, 4.5, 2));

/** The light a dull stretch of a cut side gives back, against the face: a God-like hand and a sharp blade leave more. */
const DULL_BEST = 0.76, DULL_WORST = 0.56;
/** As many lightnesses as the side is made in. */
const LEVELS = 4;

/** The side of a sheet in parts by how light each stretch of it is; `tone` multiplies its colour. Together they are the whole side. `mess` 0..1. */
export function toned(side: RtMesh, mess: number, seed: number): { mesh: RtMesh; tone: number }[] {
  const { positions: P, indices: I } = side, dull = DULL_BEST + (DULL_WORST - DULL_BEST) * Math.min(1, Math.max(0, mess));
  const parts: number[][] = Array.from({ length: LEVELS }, () => []);
  for (let k = 0; k < I.length; k += 3) {
    let x = 0, y = 0;
    for (let q = 0; q < 3; q++) (x += P[3 * I[k + q]] / 3), (y += P[3 * I[k + q] + 1] / 3);
    // (on the turned runs as light as the face; off them dull, and a little more or less so from millimetre to millimetre)
    const light = turnedAt(x, y, seed) + 0.35 * fbm2D(x, y, seed ^ 0x2c9, 0.9, 2);
    parts[Math.round(Math.min(1, Math.max(0, light)) * (LEVELS - 1))].push(I[k], I[k + 1], I[k + 2]);
  }
  return parts.flatMap((list, n) => (list.length ? [{ mesh: { ...side, indices: Uint32Array.from(list) }, tone: dull + ((1 - dull) * n) / (LEVELS - 1) }] : []));
}

/** How deep the rim of the face is squeezed at a spot, against the mean squeeze of the blades (shape/life.ts): hardly at all off the turned runs. */
export const squeezeAt = (u: number, v: number, seed: number): number => 0.15 + 2 * turnedAt(u, v, seed);

/** The round of a standing card's outer fold, mm of arc: a scored fold in card is a tight one (its outer radius under half a millimetre). */
export const FOLD_ROUND_MM = 0.12;
/** How far the crushed places of a fold leave that round, mm, and where across it they lie. */
const CRUSH_MM = 0.022, CRUSH_AT = 0.08, CRUSH_WIDE = 0.09;

/** How a fold was pressed, mm outwards, at `along` it and `s` from its crease on the front. 0 on the crease itself, where the other page joins. */
export function crushedAt(along: number, s: number, seed: number, amount: number): number {
  if (s <= 0 || s > CRUSH_AT + 3 * CRUSH_WIDE) return 0;
  // (and see crestShade: what was crushed also gives less light back)
  const high = fbm2D(along, 1.3, seed ^ 0x6e1, 4, 2) + 0.6 * fbm2D(along, 7.7, seed ^ 0x3a5, 1.2, 2);
  return CRUSH_MM * amount * 2 * high * Math.min(1, s / 0.05) * Math.exp(-(((s - CRUSH_AT) / CRUSH_WIDE) ** 2));
}

/** Where the middle of that round lies, mm from the crease, and how wide the band of crushed fibres on it is. */
export const CREST_AT = 0.065, CREST_WIDE = 0.2;
/** How much darker than the face fully crushed fibres are, and the most of a fold's crest that they cover. */
export const CREST_INK = 0.56;
const CREST_MOST = 0.92;

/**
 * How much of the crest of a fold at `along` it is crushed fibres, 0..1: the round of a fold faces the lamp where no page does, and on a
 * perfect round that was one bright line from end to end. A real one catches the light in stretches only.
 */
export const crestShade = (along: number, seed: number, amount: number): number =>
  Math.min(1, Math.max(0, CREST_MOST * (1 - 0.9 * turnedAt(along, 3.1, seed ^ 0x4e)) + 0.5 * fbm2D(along, 5.3, seed ^ 0x1b7, 0.8, 2))) * (0.55 + 0.45 * amount);