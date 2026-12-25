/**
 * The crash step marker: what the user did last (edit / undo / redo / jump / load) and where the card's history
 * stands, written into this session's marker (SessionRecord.step, localStorage: synchronous, so it survives a
 * crash). The next start reads it for the crash note (planCrashRestore) and for the open guard.
 *
 * nextMarker is pure (tests); installStepMarker subscribes it to the store. Coalesced edits (a slider drag) do not
 * touch the marker: the head and the redo list do not change, so a drag costs nothing.
 */
import { useStore, type AppState } from '../state/store';
import type { MarkerStep, StepAction } from '../project/history/format';
import { updateSession } from './session';

type S = Pick<AppState, 'project' | 'past' | 'future' | 'savedName' | 'loaded' | 'dirty'>;

const topId = (s: S): string | null => s.past[s.past.length - 1]?.id ?? null;

function headOf(s: S): MarkerStep['head'] {
  const top = s.past[s.past.length - 1];
  return { id: top?.id ?? null, label: top?.label ?? null, at: top?.at || null, depth: s.past.length, redo: s.future.length };
}

/** The same load record (by value: the store keeps the object, a test may not). */
function sameLoad(a: S['loaded'], b: S['loaded']): boolean {
  return a === b || (a.seq === b.seq && a.at === b.at && a.kind === b.kind && a.fileName === b.fileName && a.offset === b.offset && a.steps === b.steps);
}

function classify(prev: S, next: S): { action: StepAction; label: string | null } | null {
  const top = next.past[next.past.length - 1];
  // no steps before or after (new arrays, e.g. installHistory of a card without steps): nothing was done
  if (!prev.past.length && !prev.future.length && !next.past.length && !next.future.length) return null;
  // the same steps: a coalesced edit, or no edit at all (a selection, the view); only a cleared redo list is a new edit.
  // (comparing lengths only, any store update while Redo held steps read as an edit "now": after an undo, the crash
  // note then said the user had just made the change they had undone)
  if (next.past === prev.past) return next.future === prev.future || (next.future.length === 0 && prev.future.length === 0) ? null : { action: 'edit', label: top?.label ?? null };
  const pl = prev.past.length;
  const sameBase = pl === 0 || next.past[pl - 1] === prev.past[pl - 1];
  // (a redo is checked first: its step id is already in the redo list, a new edit's never is)
  if (next.past.length === pl + 1 && next.past[pl]?.id !== undefined && next.past[pl].id === prev.future[0]?.id) return { action: 'redo', label: top?.label ?? null };
  if (next.past.length === pl + 1 && sameBase && next.future.length === 0) return { action: 'edit', label: top?.label ?? null };
  if (next.past.length === pl - 1 && next.future[0]?.id !== undefined && next.future[0].id === prev.past[pl - 1]?.id) return { action: 'undo', label: next.future[0].label };

  return { action: 'jump', label: top?.label ?? null };
}

/** The marker after the store went from `prev` to `next` (null = nothing to write). `old` is the marker written so far. */
export function nextMarker(prev: S | null, next: S, old: MarkerStep | null, now: number): MarkerStep | null {
  const card = { card: next.project.id, name: next.project.name, savedName: next.savedName, fileName: next.savedName ? null : next.loaded.fileName, unsaved: next.dirty };
  // installHistory (open / restore with steps) sets the store twice: setProject (seq + 1, no steps yet), then the steps
  // with a new `loaded` of the same seq (offset, steps). Both are the load: the second must not read as a jump from the
  // empty history, or the crash note says "go to …" and "without the last change" goes back to the very start.
  const reloaded = !!prev && !sameLoad(next.loaded, prev.loaded);
  const isLoad = !prev || reloaded || next.project.id !== prev.project.id;
  if (isLoad) {
    const t = next.loaded.at || now;
    const fresh = !prev || reloaded;
    const kind = fresh ? next.loaded.kind : 'open';
    return {
      ...card,
      head: headOf(next),
      did: { action: 'load', label: null, t: prev ? t : now },
      load: { kind, t, offset: fresh ? next.loaded.offset : 0, steps: fresh ? next.loaded.steps : next.past.length + next.future.length },
    };
  }
  const c = classify(prev!, next);
  if (!c) {
    // a save or rename changes where the card lives, not the steps; unsaved also flips on an edit that only grows the
    // last step (a drag right after a save), which the crash note must not call saved
    if (old && (old.savedName !== card.savedName || old.name !== card.name || old.unsaved !== card.unsaved)) return { ...old, ...card };
    return null;
  }
  return { ...card, head: headOf(next), did: { action: c.action, label: c.label, t: now, from: topId(prev!) }, load: old?.load ?? null };
}

let installed = false;
let last: MarkerStep | null = null;

/** Starts writing the marker (once). A no-op before startSession (tests, the bench page). */
export function installStepMarker(): void {
  if (installed) return;
  installed = true;
  const write = (m: MarkerStep | null) => {
    if (!m) return;
    last = m;
    updateSession({ step: m });
  };
  write(nextMarker(null, useStore.getState(), null, Date.now()));
  useStore.subscribe((s, p) => write(nextMarker(p, s, last, Date.now())));
}

/** For tests. */
export function _resetStepMarkerForTests(): void {
  installed = false;
  last = null;
}
