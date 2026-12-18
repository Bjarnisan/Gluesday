import type { CutToolDef, CutToolId } from './types';

export const CUT_TOOLS: CutToolDef[] = [
  { id: 'scissors', name: 'Scissors', description: 'Everyday scissors, cut snip by snip. Low skill cuts straight across notches with an uneven border; more skill follows the shape closely and cuts out smaller holes.', defaultMarginMm: 2.5, canCutHoles: true },
  { id: 'knife', name: 'Craft knife', description: 'Craft knife on a cutting mat: crisp, tight edges with small overcuts at corners.', defaultMarginMm: 0.6, canCutHoles: true },
  { id: 'torn', name: 'Torn by hand', description: 'Torn along the shape: rough fibrous edge with a white core band.', defaultMarginMm: 5, canCutHoles: false },
  { id: 'burned', name: 'Burned edge', description: 'Edges burned away with a flame: charred rim, brown scorch, irregular bites.', defaultMarginMm: 6, canCutHoles: false },
  { id: 'folded', name: 'Folded', description: 'No cutting: edges folded back along straight creases, with dog-eared corners.', defaultMarginMm: 4, canCutHoles: false },
  { id: 'pinking', name: 'Pinking shears', description: 'Zig-zag edge from pinking shears.', defaultMarginMm: 3, canCutHoles: false },
  { id: 'deckle', name: 'Deckle scissors', description: 'Decorative scallop / deckle craft scissors.', defaultMarginMm: 3, canCutHoles: false },
  { id: 'laser', name: 'Die / laser cut', description: 'Machine-perfect cut. Useful as a clean reference.', defaultMarginMm: 0.3, canCutHoles: true },
];

/**
 * Range of the cut margin (mm). A negative margin cuts INSIDE the subject's outline: the piece is
 * the subject shrunk by that much (trims a halo or a sloppy selection, or crops into the picture).
 * The sliders use both limits; cutPiece clamps to MARGIN_MIN_MM.
 */
export const MARGIN_MIN_MM = -5;
export const MARGIN_MAX_MM = 12;

/** Slider label for a margin: "2.5 mm", or "−1.5 mm" (true minus) when it cuts into the subject. */
export function formatMarginMm(v: number): string {
  const s = Math.abs(v).toFixed(1);
  return v < -0.05 ? `−${s} mm` : `${s} mm`;
}

/** Spoken margin value: "1.5 mm into the subject", "on the outline", "2.5 mm around the subject". */
export function marginValueText(v: number): string {
  if (Math.abs(v) < 0.05) return 'on the outline';
  return v < 0 ? `${Math.abs(v).toFixed(1)} mm into the subject` : `${v.toFixed(1)} mm around the subject`;
}

export function getCutTool(id: CutToolId): CutToolDef {
  return CUT_TOOLS.find((t) => t.id === id) ?? CUT_TOOLS[0];
}
