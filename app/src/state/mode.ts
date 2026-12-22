/**
 * The editing mode of a card (docs/REQUIREMENTS.md DOC-079..092): what moving a stuck piece does. Pure; imports no store.
 * On screen: "Moving a stuck piece: leaves no mark / leaves a mark / not allowed". In code and in older documents they are
 * Dry fit ('dry-fit'), Stuck down ('stuck') and For keeps ('keeps').
 *
 *  - Dry fit   : moving never leaves a peel mark (everything behaves as loose).
 *  - Stuck down: moving a glued piece leaves peel marks (the behaviour before modes existed).
 *  - For keeps : stuck-down pieces are locked in place; an attempt to move one is refused with a status line (the "tug"
 *                warning). Removing one still works and leaves its marks.
 *
 * `Project.editMode` is optional. Absent = derived as before from the pieces' glue (ui/panels/holdState.ts cardMode), so a
 * card that never uses the switch behaves exactly as it did.
 */
import type { Project } from '../model/types';

export type EditMode = 'dry-fit' | 'stuck' | 'keeps';
export const EDIT_MODES: readonly EditMode[] = ['dry-fit', 'stuck', 'keeps'];

/** The question the three modes answer, written out where they are chosen. */
export const MOVE_QUESTION = 'Moving a stuck piece:';
/** The three answers (the ids are what a card file holds; only the words are for people). */
export const EDIT_MODE_NAME: Record<EditMode, string> = { 'dry-fit': 'leaves no mark', stuck: 'leaves a mark', keeps: 'not allowed' };
/** Question and answer as one sentence, without the full stop (undo steps, notes). */
export const moveSentence = (m: EditMode): string => `Moving a stuck piece ${m === 'keeps' ? 'is not allowed' : EDIT_MODE_NAME[m]}`;
export const EDIT_MODE_TIP: Record<EditMode, string> = {
  'dry-fit': 'Moving a stuck piece leaves no mark: try things out as much as you like.',
  stuck: 'Moving a stuck piece leaves a mark: it peels off and marks show where it was.',
  keeps: 'Moving a stuck piece is not allowed: what is stuck stays where it is.',
};

/** Only a known mode counts; anything else (a bad file) is treated as absent. */
export const isEditMode = (v: unknown): v is EditMode => v === 'dry-fit' || v === 'stuck' || v === 'keeps';

/** The mode stored on the card, or undefined when it never chose one (the mode is then derived from the glue). */
export const storedMode = (project: Pick<Project, 'editMode'>): EditMode | undefined => (isEditMode(project.editMode) ? project.editMode : undefined);

// ---- "New cards start in" (DOC-090): an app preference, kept in localStorage; default Dry fit ----------------------------

export const NEW_CARD_MODE_KEY = 'gluesday.newCardsStartIn';
let memoryNewMode: EditMode | null = null;

export function getNewCardMode(): EditMode {
  if (memoryNewMode) return memoryNewMode;
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(NEW_CARD_MODE_KEY) : null;
    return isEditMode(v) ? v : 'dry-fit';
  } catch {
    return 'dry-fit';
  }
}
export function setNewCardMode(m: EditMode): void {
  if (!isEditMode(m)) return;
  memoryNewMode = m;
  try {
    localStorage.setItem(NEW_CARD_MODE_KEY, m);
  } catch {
    /* kept for this session */
  }
}

// ---- the "tug" warning: a move was refused ---------------------------------------------------------------------

export const TUG_MESSAGE = 'That piece is stuck, and moving a stuck piece is not allowed on this card. Change that at the bottom to move it.';

export const TAPE_TUG_MESSAGE = 'Tape holds that piece to the card, so it does not slide. Lift the tape to move it.';

/** `tapes`: the strips that held it (empty when it was glue and the card does not allow the move). */
type Listener = (count: number, tapes: readonly string[]) => void;
const listeners = new Set<Listener>();
let tugCount = 0;

/** Subscribe to refused moves (the status bar sets its status line from this). Returns the unsubscribe. */
export function onTug(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Refused moves so far this session. */
export const tugs = (): number => tugCount;
export function reportTug(tapes: readonly string[] = []): void {
  tugCount++;
  listeners.forEach((f) => f(tugCount, tapes));
}
