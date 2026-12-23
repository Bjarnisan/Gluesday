/**
 * What the interface says where a card with a shape, or pieces over its edge, is not drawn yet: there the card is its rectangle
 * (model/cardShapes.ts asRectangle). When a view has learnt it, its sentence goes.
 */
import type { RenderModeId } from '../../engine/renderModes';
import { hasShapeOrOver } from '../../model/cardShapes';
import type { Project } from '../../model/types';

export const OVER_EDGE: { value: 'cut' | 'out'; label: string }[] = [
  { value: 'cut', label: 'Cut off at the card’s edge' },
  { value: 'out', label: 'Let them stick out' },
];
export const OVER_EDGE_ONE: typeof OVER_EDGE = [OVER_EDGE[0], { value: 'out', label: 'Let it stick out' }];

const what = (p: Project): string => (p.background.shape ? 'the shape' : 'what sticks out');

/** On screen, as it is drawn now. Null = it shows. */
export function notShown(p: Project, mode: RenderModeId): string | null {
  if (!hasShapeOrOver(p)) return null;
  if (p.opening) return 'A card that opens stays a plain rectangle for now.';
  if (mode === 'standard') return null;
  return `${mode === 'raytrace' ? 'Ray traced' : '3D paper'} does not show ${what(p)} yet: here the card is a plain rectangle. Standard shows it.`;
}

/** In the Export window. */
export function notExported(p: Project, how: 'print' | 'film' | 'picture', mode: RenderModeId): string | null {
  if (!hasShapeOrOver(p)) return null;
  if (how === 'print') return p.background.shape && !p.opening ? 'For now the whole rectangle is printed. Cut the shape out yourself.' : 'For now everything is cut off at the edge of the card.';
  if (how === 'film') return `This does not show ${what(p)} yet: the card is a plain rectangle in it.`;
  return notShown(p, mode);
}
