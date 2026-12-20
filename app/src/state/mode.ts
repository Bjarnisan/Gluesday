/**
 * The editing mode of a card (docs/REQUIREMENTS.md DOC-079..092): Dry fit, Stuck down, For keeps. Pure; imports no store.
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

export const EDIT_MODE_NAME: Record<EditMode, string> = { 'dry-fit': 'Dry fit', stuck: 'Stuck down', keeps: 'For keeps' };
export const EDIT_MODE_TIP: Record<EditMode, string> = {
  'dry-fit': 'Dry fit: pieces are just laid down. Moving them never leaves a mark.',
  stuck: 'Stuck down: moving a glued piece peels it off and leaves peel marks where it was.',
  keeps: 'For keeps: stuck-down pieces are locked in place. Switch to Stuck down or Dry fit to move them.',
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

// ---- the "tug" warning: For keeps refused a move ---------------------------------------------------------------------

export const TUG_MESSAGE = 'For keeps: that piece is stuck down for good. Switch to Stuck down or Dry fit to move it.';

type Listener = (count: number) => void;
const listeners = new Set<Listener>();
let tugCount = 0;

/** Subscribe to refused moves (the status bar sets its status line from this). Returns the unsubscribe. */
export function onTug(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Refused moves so far this session. */
export const tugs = (): number => tugCount;
export function reportTug(): void {
  tugCount++;
  listeners.forEach((f) => f(tugCount));
}
