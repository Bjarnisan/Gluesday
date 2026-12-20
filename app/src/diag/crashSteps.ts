/**
 * What the crash note says and offers about the card's steps (pure, tested): the decision of planCrashRestore turned into
 * the note's CrashNoteSteps, for the card the note leads with (crashSubject).
 */
import { planCrashRestore } from '../project/history/plan';
import { historyRows, originLabel } from '../project/history/nav';
import type { CrashContext, CrashNoteSteps, CrashRestorePlan, CrashSubject, HistoryRow, MarkerStep, RecoverySummary } from '../project/history/format';

export interface CrashStepsResult {
  steps: CrashNoteSteps;
  plan: CrashRestorePlan;
}

/**
 * `summary`: the autosave record's steps ('record'), the saved card's steps ('saved', peeked within the timeout; null when
 * the fetch failed or the card has no saved steps). A card opened from a file ('file') cannot be read: no summary.
 */
export function buildCrashSteps(a: {
  subject: CrashSubject;
  marker: MarkerStep | null;
  summary: RecoverySummary | null;
  ctx: CrashContext;
  cardName: string;
  /** An unsaved autosave of another card / session exists next to this saved card (DOC-020: "Restore the unsaved X instead"). */
  alsoRecord?: { name: string; savedAt: number } | null;
}): CrashStepsResult | null {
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
    // only next to a saved card / file: for an autosave-led note the other card is offered later, with the corner note
    alsoRecord: subject.kind === 'record' ? null : (a.alsoRecord ?? null),
  };
  return { steps, plan };
}

/**
 * The rows of 'Go back further…' (DOC-023): only the steps BEFORE the suspected crashing step. The crashing step is the one
 * the marker says the card was at (restoreOffset), so only offsets below it are listed: it and everything later (redo)
 * have no row, so previewing them cannot crash again. Newest first.
 */
export function pickerRows(summary: RecoverySummary | null, plan: CrashRestorePlan): HistoryRow[] {
  if (!summary) return [];
  const origin = { label: originLabel(summary.left), at: null };
  return historyRows([...summary.undo].reverse(), summary.redo, origin).filter((r) => r.offset < plan.restoreOffset).map((r) => ({ ...r, state: 'done' as const }));
}

/** The offset to restore / open at for each answer (undefined = the plain restore). */
export function offsetFor(choice: 'restore' | 'reopen-saved' | 'restore-without-last' | 'open-without-last', r: CrashStepsResult | null): number | undefined {
  // (the step picker's own offset comes from the picked row)
  if (!r) return undefined;
  if (choice === 'restore-without-last' || choice === 'open-without-last') return r.plan.without?.offset;
  return r.plan.markerMatched ? r.plan.restoreOffset : undefined;
}
