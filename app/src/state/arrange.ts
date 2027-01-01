/**
 * The "Arrange" command: one press, one undo step. Pressing again gives another arrangement OF THE SAME CARD: while the card
 * is exactly as Arrange left it, the next one is worked out from the pieces as they were before the first press, so nothing
 * shrinks or drifts over many presses.
 */
import { storedMode } from './mode';
import { resolveLook } from '../model/look';
import { groupIndex } from '../model/groups';
import { tapedSets } from '../model/tapeHold';
import type { ID, Project, Transform } from '../model/types';
import { laterCode } from '../util/later';

export interface ArrangeMove { id: ID; from: Transform; to: Transform }

/**
 * The one hook for a placing animation: called right after the pieces have their new places, with where each came from.
 * The card is already final; an animation only shows the way there.
 */
let listener: ((moves: readonly ArrangeMove[]) => void) | null = null;
export const onArrange = (f: typeof listener): void => { listener = f; };
export const arranged = (moves: readonly ArrangeMove[]): void => listener?.(moves);

export const ARRANGE_HINT = 'Moves, turns and resizes the pieces into a new layout. Colours and words stay. Press again for another one. Ctrl+Z puts it back.';

/** Is there a piece on the card that could be moved at all? */
export function canArrange(project: Project): boolean {
  const gi = groupIndex(project);
  return project.layers.some((l) => (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && gi.visible(l) && !gi.locked(l));
}

/**
 * What cannot be moved: stuck down on a card made for keeps, or held to the card by tape. `tied`: pieces joined by tape move as one.
 * `peel`: the tape may be lifted and pressed down again with its pieces (a card made for keeps stays as it is all the same).
 */
export function heldDown(project: Project, peel = false): { stuck: Set<ID>; tied: ID[][]; held: number } {
  // For keeps: what is stuck down stays, and counts as something to arrange round
  const stuck = new Set(storedMode(project) === 'keeps' ? project.layers.filter((l) => l.kind !== 'glitter' && (l.kind === 'tape' || l.kind === 'glue' || resolveLook(project, l).glue.type !== 'none')).map((l) => l.id) : []);
  // tape: what it holds to the card stays too; the rest of a taped set moves as one
  const taped = tapedSets(project);
  const tied = taped.map((s) => [...s.pieces, ...s.tapes].map((l) => l.id));
  let held = 0;
  for (const s of taped) {
    if (!s.anchors.length || peel) continue;
    held += s.pieces.length;
    for (const l of [...s.pieces, ...s.tapes]) stuck.add(l.id);
  }
  return { stuck, tied, held };
}

const now = laterCode(() => import('./arrangeNow'));
export const arrangeCard = async (): Promise<ArrangeMove[]> => (await now()).arrangeCard();
