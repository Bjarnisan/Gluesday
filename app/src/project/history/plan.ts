/**
 * Crash restore decisions (pure): which card the crash note leads with (crashSubject) and what it
 * offers for it (planCrashRestore), against the autosave record OR a saved file's history.
 *
 * Rules: "without the last change" is the state BEFORE the user's last action; claims are only made
 * when they are known (a trimmed summary's origin is not the user's origin; "after the autosave"
 * needs the clock to say so); "without" leads after a crash loop, right after loading the card, or
 * after a render error with a recent action.
 */
import {
  CRASH_LOOP_MS,
  RECENT_CHANGE_MS,
  type CrashContext,
  type CrashRestorePlan,
  type CrashSubject,
  type MarkerStep,
  type RecoverySummary,
  type StepMeta,
  type WithoutKind,
} from './format';

/**
 * The crash note's decision. `marker` is the crashed session's step marker, `rec` the summary of
 * what will be restored or opened: the autosave record, or the saved file. Offsets are relative to
 * that summary's own state.
 */
export function planCrashRestore(marker: MarkerStep | null | undefined, rec: RecoverySummary | null, ctx: CrashContext): CrashRestorePlan {
  const same = !!marker && !!rec && marker.card === rec.card;
  const last = marker && (!rec || same) ? { action: marker.did.action, label: marker.did.label, t: marker.did.t } : null;
  const since = marker ? ctx.stoppedAt - marker.did.t : Infinity;
  const recent = since >= 0 && since <= RECENT_CHANGE_MS;
  const justLoaded = !!marker && marker.did.action === 'load' && since >= 0 && since < CRASH_LOOP_MS;
  const base: CrashRestorePlan = { restoreOffset: 0, without: null, lastNotAutosaved: null, last, recent, justLoaded, recommendWithout: false, canChoose: false, markerMatched: false };
  if (!rec) return base;
  const canChoose = rec.undo.length + rec.redo.length > 0;
  if (!same || !marker) return { ...base, canChoose };
  const trimmedUndo = (rec.left?.undo ?? 0) > 0;
  // offset of "after step id" relative to the summary's head; null = not in it / unknown
  const locate = (id: string | null | undefined): number | null => {
    if (id === undefined) return null;
    if (id === null) return trimmedUndo ? null : rec.undo.length ? -rec.undo.length : 0;
    const i = rec.undo.findIndex((s) => s.id === id);
    if (i >= 0) return i ? -i : 0;
    const j = rec.redo.findIndex((s) => s.id === id);
    return j >= 0 ? j + 1 : null;
  };
  const stepAt = (o: number): StepMeta | undefined => (o <= 0 ? rec.undo[-o] : rec.redo[o - 1]);
  const cur = locate(marker.head.id);
  if (cur === null) {
    // not found: only claim "after the autosave / save" when the clock says so (a trimmed or cut summary is NOT that)
    const after = marker.did.t > rec.savedAt;
    return { ...base, canChoose, lastNotAutosaved: after ? { action: marker.did.action, label: marker.did.label, at: marker.did.t } : null };
  }
  const a = marker.did.action;
  let target: number | null = null;
  if (a === 'edit' || a === 'redo' || a === 'load') target = cur - 1;
  else {
    const from = locate(marker.did.from);
    target = from !== null && from !== cur ? from : null;
  }
  let without: CrashRestorePlan['without'] = null;
  if (target !== null && target >= -rec.undo.length && target <= rec.redo.length) {
    const kind: WithoutKind = a === 'undo' ? 'before-undo' : a === 'jump' ? 'before-jump' : a === 'load' ? 'step-back' : 'last-change';
    const step = target < cur ? stepAt(cur) : stepAt(target);
    without = { offset: target, kind, label: step?.label ?? null, at: step?.at ?? null };
  }
  return {
    restoreOffset: cur,
    without,
    lastNotAutosaved: null,
    last,
    recent,
    justLoaded,
    recommendWithout: !!without && (ctx.loop || justLoaded || (ctx.crashKind === 'render' && recent)),
    canChoose,
    markerMatched: true,
  };
}

/**
 * Which card the crash note leads with. The step marker is written synchronously at every load and
 * step, so it knows the card even when the crash came before the first autosave of a just-opened
 * card (session.project and the 'autosave' record then still describe the previous card).
 *   1. marker card = record card, and the record was written by the crashed session (or by an
 *      older build that did not say)                                   -> record
 *   2. marker: saved in the projects folder -> saved; opened from a disk file -> file;
 *      otherwise (a new card that was never saved) the record if any   -> record | none
 *   3. no marker (older build, no storage): the record if any, else a clean session's saved
 *      card by name (today's "Open “Name” again")                     -> record | saved | none
 */
export function crashSubject(
  marker: MarkerStep | null | undefined,
  rec: { card: string; session?: string } | null,
  crashedSessionId: string,
  sessionProject: { name: string; savedName: string | null; dirty: boolean } | null | undefined,
): CrashSubject {
  if (marker) {
    if (rec && marker.card === rec.card && (rec.session === undefined || rec.session === crashedSessionId)) return { kind: 'record' };
    if (marker.savedName) return { kind: 'saved', card: marker.card, savedName: marker.savedName, name: marker.name };
    if (marker.fileName) return { kind: 'file', card: marker.card, fileName: marker.fileName, name: marker.name, steps: marker.load?.steps ?? 0 };
    return rec ? { kind: 'record' } : { kind: 'none' };
  }
  if (rec) return { kind: 'record' };
  if (sessionProject && sessionProject.savedName && !sessionProject.dirty) return { kind: 'saved', card: null, savedName: sessionProject.savedName, name: sessionProject.name };
  return { kind: 'none' };
}
