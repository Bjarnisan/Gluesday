/**
 * What the interface says where a card with a shape, or pieces over its edge, is not drawn yet: there the card is its rectangle
 * (model/cardShapes.ts asRectangle). When a view has learnt it, its sentence goes.
 */
import { hasShapeOrOver, stickOutPx } from '../../model/cardShapes';
import type { Project } from '../../model/types';

export const OVER_EDGE: { value: 'cut' | 'out'; label: string }[] = [
  { value: 'out', label: 'Sticks out' },
  { value: 'cut', label: 'Trim at the edge' },
];
export const OVER_EDGE_ONE: typeof OVER_EDGE = OVER_EDGE;

const what = (p: Project): string => (p.background.shape ? 'the shape' : 'what sticks out');

/** On screen, as it is drawn now. Null = it shows. */
export function notShown(p: Project): string | null {
  return p.opening && stickOutPx(p) > 0 ? CUT_ANYWAY : null;
}
/** (it could not be shut) */
const CUT_ANYWAY = 'On a card that opens, pieces are always trimmed at its edge.';

/** In the Export window. `flat`: what still takes the card for a rectangle. */
export function notExported(p: Project, how: 'print' | 'folded' | 'film' | 'flat' | 'picture'): string | null {
  // (only what is really there: a new card lets pieces stick out, and none need to)
  const over = stickOutPx(p) > 0;
  if (!hasShapeOrOver(p) || (!p.background.shape && !over)) return null;
  // (a flat card is printed in its shape, with a line to cut along)
  if (how === 'print') return null;
  if (how === 'folded') return over ? CUT_ANYWAY : null;
  if (how === 'film') return over ? 'Here the pieces are trimmed at the card’s edge.' : null;
  if (how === 'flat') return `This does not show ${what(p)} yet: the card is a plain rectangle in it.`;
  return notShown(p);
}
