import type { Layer } from '../model/types';

/** The pieces a person can put behind a door a second time. */
export const canGoBehind = (l: Layer): boolean => (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && !(l.kind === 'shape' && l.window) && !l.behind && l.visible;
