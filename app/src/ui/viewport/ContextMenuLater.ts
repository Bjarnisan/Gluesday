/** The right-click menu, for the card view and the list of pieces: not read at the start, but before the other parts that come later (util/later.tsx). */
import { later } from '../../util/later';

export const ContextMenu = later(() => import('./ContextMenu').then((m) => m.ContextMenu), 'first');
