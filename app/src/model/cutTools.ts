import type { CutToolDef, CutToolId } from './types';

export const CUT_TOOLS: CutToolDef[] = [
  { id: 'scissors', name: 'Scissors', description: 'Everyday scissors. Low skill leaves chunky facets, notches and an uneven border.', defaultMarginMm: 2.5, canCutHoles: false },
  { id: 'knife', name: 'Craft knife', description: 'X-Acto knife on a cutting mat: crisp, tight edges with small overcuts at corners.', defaultMarginMm: 0.6, canCutHoles: true },
  { id: 'torn', name: 'Torn by hand', description: 'Torn along the shape: rough fibrous edge with a white core band.', defaultMarginMm: 5, canCutHoles: false },
  { id: 'burned', name: 'Burned edge', description: 'Edges burned away with a flame: charred rim, brown scorch, irregular bites.', defaultMarginMm: 6, canCutHoles: false },
  { id: 'folded', name: 'Folded', description: 'No cutting: edges folded back along straight creases, with dog-eared corners.', defaultMarginMm: 4, canCutHoles: false },
  { id: 'pinking', name: 'Pinking shears', description: 'Zig-zag edge from pinking shears.', defaultMarginMm: 3, canCutHoles: false },
  { id: 'deckle', name: 'Deckle scissors', description: 'Decorative scallop / deckle craft scissors.', defaultMarginMm: 3, canCutHoles: false },
  { id: 'laser', name: 'Die / laser cut', description: 'Machine-perfect cut. Useful as a clean reference.', defaultMarginMm: 0.3, canCutHoles: true },
];

export function getCutTool(id: CutToolId): CutToolDef {
  return CUT_TOOLS.find((t) => t.id === id) ?? CUT_TOOLS[0];
}
