/**
 * What the crash note says and offers about the card's steps (pure, tested): the decision of planCrashRestore turned into
 * the note's CrashNoteSteps, for the card the note leads with (crashSubject).
 */
import { planCrashRestore } from '../project/history/plan';
import type { CrashContext, CrashNoteSteps, CrashRestorePlan, CrashSubject, MarkerStep, RecoverySummary } from '../project/history/format';

export interface CrashStepsResult {
  steps: CrashNoteSteps;
  plan: CrashRestorePlan;
}

/**
 * `summary`: the autosave record's steps ('record'), the saved card's steps ('saved', peeked within the timeout; null when
 * the fetch failed or the card has no saved steps). A card opened from a file ('file') cannot be read: no summary.
 */
export function buildCrashSteps(a: { subject: CrashSubject; marker: MarkerStep | null; summary: RecoverySummary | null; ctx: CrashContext; cardName: string }): CrashStepsResult | null {
  const { subject, marker, ctx } = a;
  if (subject.kind === 'none') return null;
  const summary = subject.kind === 'file' ? null : a.summary;
  const plan = planCrashRestore(marker, summary, ctx);
  const steps: CrashNoteSteps = {
    subject: subject.kind,
    cardName: a.cardName,
    fileName: subject.kind === 'file' ? subject.fileName : null,
    hasSavedSteps: subject.kind === 'file' ? (marker?.load?.steps ?? 0) > 0 : !!summary,
    last: plan.last,
    lastNotAutosaved: plan.lastNotAutosaved,
    without: plan.without ? { kind: plan.without.kind, label: plan.without.label, at: plan.without.at } : null,
    recent: plan.recent,
    justLoaded: plan.justLoaded,
    loadedAgoMs: plan.justLoaded && marker ? Math.max(0, ctx.stoppedAt - marker.did.t) : null,
    recommendWithout: plan.recommendWithout,
    canChoose: plan.canChoose,
    alsoRecord: null,
  };
  return { steps, plan };
}

/** The offset to restore / open at for each answer (undefined = the plain restore). */
export function offsetFor(choice: 'restore' | 'reopen-saved' | 'restore-without-last' | 'open-without-last', r: CrashStepsResult | null): number | undefined {
  if (!r) return undefined;
  if (choice === 'restore-without-last' || choice === 'open-without-last') return r.plan.without?.offset;
  return r.plan.markerMatched ? r.plan.restoreOffset : undefined;
}
