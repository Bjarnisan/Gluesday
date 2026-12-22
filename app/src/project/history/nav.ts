/**
 * History navigation (pure): offsets, n-step shifts exactly as the store's undo()/redo() would do
 * them, the History list rows, the origin row's label, and the clean rule.
 *
 * Used by the store (role H2: jumpBy / jumpTo / installHistory / dirty), io.ts and autosave.ts
 * (open or restore at an offset, before anything renders) and the crash note's step picker.
 * Depends on nothing but the history types.
 */
import type { CleanMark, HistoryEntryV2, HistoryLeftOut, HistoryRow, HistoryTarget, RedoStep, StepMeta } from './format';

/** The clean rule: the state AND the redo list equal what was saved / opened (null mark = unknown = not clean). */
export function isCleanState<P>(project: P, future: readonly RedoStep<P>[], clean: CleanMark<P> | null): boolean {
  if (!clean || project !== clean.project) return false;
  const redo = clean.redo;
  return !redo || (future.length === redo.length && future.every((e, i) => e.id === redo[i].id && e.project === redo[i].project));
}

/** Offset of a target from the current state, or null if the step is not in the history. pastIds oldest first, futureIds nearest first. */
export function offsetOf(pastIds: readonly string[], futureIds: readonly string[], target: HistoryTarget): number | null {
  if (target.kind === 'origin') return pastIds.length ? -pastIds.length : 0;
  const i = pastIds.lastIndexOf(target.stepId);
  if (i >= 0) return i - (pastIds.length - 1);
  const j = futureIds.indexOf(target.stepId);
  if (j >= 0) return j + 1;
  return null;
}

/** n undos (offset < 0) or n redos (offset > 0) at once, exactly as store undo()/redo() would. null if out of range. */
export function shiftHistory<P>(
  past: readonly HistoryEntryV2<P>[],
  future: readonly HistoryEntryV2<P>[],
  project: P,
  offset: number,
): { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; project: P } | null {
  if (!Number.isInteger(offset) || offset < -past.length || offset > future.length) return null;
  const p = past.slice();
  const f = future.slice();
  let cur = project;
  const moved: HistoryEntryV2<P>[] = [];
  for (let k = 0; k < -offset; k++) {
    const e = p.pop() as HistoryEntryV2<P>;
    moved.push({ ...e, project: cur });
    cur = e.project;
  }
  if (moved.length) f.unshift(...moved.reverse());
  for (let k = 0; k < offset; k++) {
    const e = f.shift() as HistoryEntryV2<P>;
    p.push({ ...e, project: cur });
    cur = e.project;
  }
  return { past: p, future: f, project: cur };
}

/** shiftHistory with the offset clamped into range (restoring a record / file whose far steps could not be read). */
export function shiftHistoryClamped<P>(
  past: readonly HistoryEntryV2<P>[],
  future: readonly HistoryEntryV2<P>[],
  project: P,
  offset: number,
): { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; project: P; offset: number; clamped: boolean } {
  const o = Number.isInteger(offset) ? Math.max(-past.length, Math.min(future.length, offset)) || 0 : 0;
  const r = shiftHistory(past, future, project, o) as { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; project: P };
  return { ...r, offset: o, clamped: o !== offset };
}

/** Rows for the History list and the crash step picker, newest first (undone steps on top). */
export function historyRows(past: readonly StepMeta[], future: readonly StepMeta[], origin: { label: string; at: number | null }): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (let j = future.length - 1; j >= 0; j--) rows.push({ key: `f:${future[j].id}`, offset: j + 1, label: future[j].label, at: future[j].at || null, state: 'undone' });
  for (let i = past.length - 1; i >= 0; i--)
    rows.push({ key: `p:${past[i].id}`, offset: i - (past.length - 1), label: past[i].label, at: past[i].at || null, state: i === past.length - 1 ? 'current' : 'done' });
  rows.push({ key: 'origin', offset: past.length ? -past.length : 0, label: origin.label, at: origin.at, state: past.length === 0 ? 'current' : 'origin' });
  return rows;
}

/**
 * The plain status line after a save that left steps out (null = nothing was left out). `kept` is how many undo steps went
 * into the file. Only the saved copy is trimmed, oldest first; undo in the open session still has every step.
 */
export function trimNotice(left: HistoryLeftOut | null | undefined, kept: number): string | null {
  if (!left || left.undo <= 0) return null;
  const steps = (n: number): string => `${n} ${n === 1 ? 'step' : 'steps'}`;
  const why = left.reason === 'bytes' ? 'were too big to keep' : left.reason === 'pictures' ? 'need a photo you removed' : 'were over the limit';
  return `Saved the last ${steps(kept)} of undo. ${steps(left.undo)} before that ${why}. Undo in this window still has them all.`;
}

/** The origin row's label: a trimmed history says so. */
export function originLabel(left: HistoryLeftOut | null | undefined): string {
  if (!left || left.undo <= 0) return 'Start of the undo history';
  return left.reason === 'pictures' ? 'Older steps need a photo you removed, so they weren’t saved' : 'Older steps weren’t saved with the card';
}
