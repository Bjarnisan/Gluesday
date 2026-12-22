/**
 * What just happened to the card, read from the store before and after (DOC-173, 176, 181, 182). Pure.
 *  - 'delete': a new undo step that takes pieces away on purpose (Delete, a group delete, Remove glitter / picture).
 *  - 'undo' / 'redo': one step back or forward with the Undo and Redo commands.
 *  - 'jump': a click in the History list. 'load': another card was opened or started. 'edit': everything else.
 */
import type { AppState } from '../state/store';
import type { ID, Layer } from '../model/types';

export interface CardChange {
  kind: 'delete' | 'edit' | 'undo' | 'redo' | 'jump' | 'load';
  /** The step made, undone or redone; '' when there is none. */
  stepId: string;
  /** Pieces that left, bottom to top, with their place in the stack. */
  gone: { layer: Layer; z: number }[];
  back: ID[];
}
export type HistoryView = Pick<AppState, 'project' | 'past' | 'future' | 'loaded'> & { ui: Pick<AppState['ui'], 'status'> };

export const REMOVES = /^(Delete|Remove)\b/;
/** The status line of store.ts jumpBy (undo and redo write "Undid" / "Redid"). */
const JUMPED = /^Went (back|forward) to/;

/** null when the card itself did not change. */
export function cardChange(prev: HistoryView, next: HistoryView): CardChange | null {
  if (prev.project === next.project) return null;
  const after = new Set(next.project.layers.map((l) => l.id));
  const before = new Set(prev.project.layers.map((l) => l.id));
  const diff = { gone: prev.project.layers.map((layer, z) => ({ layer, z })).filter((g) => !after.has(g.layer.id)), back: next.project.layers.filter((l) => !before.has(l.id)).map((l) => l.id) };
  if (prev.loaded.seq !== next.loaded.seq || prev.project.id !== next.project.id) return { kind: 'load', stepId: '', gone: [], back: [] };
  // a page turned, or pieces sent to another page: nothing left the card, so there is nothing to throw away or bring back
  if (prev.project.opening !== next.project.opening) return null;
  const top = prev.past[prev.past.length - 1], nTop = next.past[next.past.length - 1];
  const jumped = next.ui.status !== prev.ui.status && JUMPED.test(next.ui.status);
  if (jumped) return { kind: 'jump', stepId: '', ...diff };
  if (top && next.project === top.project && next.future[0]?.id === top.id && next.future.length === prev.future.length + 1) return { kind: 'undo', stepId: top.id ?? '', ...diff };
  const redo = prev.future[0];
  if (redo && next.project === redo.project && nTop?.id === redo.id && next.future.length === prev.future.length - 1) return { kind: 'redo', stepId: redo.id ?? '', ...diff };
  const isNew = !!nTop && nTop.id !== top?.id && nTop.project === prev.project;
  if (isNew) return { kind: diff.gone.length && REMOVES.test(nTop.label) ? 'delete' : 'edit', stepId: nTop.id ?? '', ...diff };
  return { kind: 'edit', stepId: '', ...diff };
}
