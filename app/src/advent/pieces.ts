import { groupIndex } from '../model/groups';
import type { ImageLayer, Layer, Project } from '../model/types';

/** The pieces a person can put behind a door a second time. */
export const canGoBehind = (p: Project, l: Layer): boolean => (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && !(l.kind === 'shape' && l.window) && !l.behind && groupIndex(p).visible(l);

/** The pictures on the card that the program may print again behind a door. */
export const picturesOf = (p: Project): ImageLayer[] => p.layers.filter((l): l is ImageLayer => l.kind === 'image' && canGoBehind(p, l));
