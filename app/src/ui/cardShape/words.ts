/**
 * What the interface says where a card with a shape, or pieces over its edge, is not drawn yet: there the card is its rectangle
 * (model/cardShapes.ts asRectangle). When a view has learnt it, its sentence goes.
 */
import { hasShapeOrOver } from '../../model/cardShapes';
import type { Project } from '../../model/types';

export const OVER_EDGE: { value: 'cut' | 'out'; label: string }[] = [
  { value: 'cut', label: 'Cut off at the card’s edge' },
  { value: 'out', label: 'Let them stick out' },
];
export const OVER_EDGE_ONE: typeof OVER_EDGE = [OVER_EDGE[0], { value: 'out', label: 'Let it stick out' }];

const what = (p: Project): string => (p.background.shape ? 'the shape' : 'what sticks out');

/** On screen, as it is drawn now. Null = it shows. */
export function notShown(p: Project): string | null {
  return hasShapeOrOver(p) && p.opening ? 'A card that opens stays a plain rectangle for now.' : null;
}

/** In the Export window. */
export function notExported(p: Project, how: 'print' | 'folded' | 'film' | 'picture'): string | null {
  if (!hasShapeOrOver(p)) return null;
  // (a flat card is printed in its shape, with a line to cut along)
  if (how === 'print') return null;
  if (how === 'folded') return p.background.shape && !p.opening ? 'For now a folded card is printed as the whole rectangle. A flat card is printed in its shape.' : 'On a folded card everything is cut off at its edge for now.';
  if (how === 'film') return `This does not show ${what(p)} yet: the card is a plain rectangle in it.`;
  return notShown(p);
}
