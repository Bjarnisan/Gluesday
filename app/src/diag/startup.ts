/**
 * The startup recovery flow (crash-safe autosave brief, sections C and D):
 *
 *   previous session closed normally (or diagnostics not installed: the test bench)
 *       → today's corner note "Unsaved work found!" (restoreAutosaveIfAny), if there is unsaved work
 *   previous session crashed
 *       → step 1, the crash note, about the crashed window's OWN card (diag/crashCard.ts): restore
 *         the card / the earlier copy / start fresh (keeps the autosave) / throw it away (confirmed)
 *         / reopen the saved card by name (crashed while clean)
 *       → step 2, always: "Do you want to view the log file?" [View log] [Not now]
 *       → an unsaved card of another (older, or other-window) session is offered after that with
 *         the corner note, never named as "the card you were working on"
 *   the AI helper crashed last time (/api/health previous_crash, once per crash)
 *       → "The AI helper stopped unexpectedly last time." [View its log] [Not now], after the
 *         corner note is up (DiagHost shows it once that note is answered: one note at a time)
 *
 * Called once by installProjectLifecycle(). Resolves true when a card was restored.
 */
import { formatTs, log } from './log';
import { previousCrash, type CrashReport } from './session';
import { crashNoteCards } from './crashCard';
import { SAVED_CARD_PEEK_TIMEOUT_MS } from '../project/history/format';
import { claimRestoreOffer, confirmReplaceForRestore, discardRecovery, getRecoveryDetails, getRecoveryHistory, getRecoveryInfo, offerRestoreNote, restoreAutosaveIfAny, restoreRecoveryNow } from '../project/autosave';
import { fetchSavedCardBytes, loadProjectFromBackend, peekCardHistory, pickAndOpenProjectFile } from '../project/io';
import { armOpenGuard } from '../project/history/openGuard';
import { crashSubject } from '../project/history/plan';
import type { CrashContext, CrashSubject, RecoverySummary } from '../project/history/format';
import { useStore } from '../state/store';
import { buildCrashSteps, offsetFor, pickerRows, type CrashStepsResult } from './crashSteps';
import { askViewLog, openLogViewer, pickRecoveryStep, showCrashNote, type BackendCrashInfo, type CrashNoteChoice } from '../ui/diag';

export const BACKEND_CRASH_ACK_KEY = 'gluesday.backendCrashAck';

let flow: Promise<boolean> | null = null;

export function runStartupRecovery(): Promise<boolean> {
  if (!flow) flow = run();
  return flow;
}

async function run(): Promise<boolean> {
  let crash: CrashReport | null = null;
  try {
    crash = await previousCrash();
  } catch {
    crash = null;
  }
  if (!crash) {
    const restored = restoreAutosaveIfAny();
    // the corner note goes up first; the AI helper's note waits for it (DiagHost)
    void getRecoveryInfo()
      .catch(() => null)
      .then(() => offerBackendCrash());
    return restored;
  }
  // the crash note owns the restore offer: no corner note as well
  let done!: (v: boolean) => void;
  claimRestoreOffer(new Promise<boolean>((r) => (done = r)));
  try {
    const restored = await crashFlow(crash);
    done(restored);
    return restored;
  } catch (e) {
    log.error('app', 'the crash startup flow failed', e);
    done(false);
    return false;
  }
}

async function crashFlow(crash: CrashReport): Promise<boolean> {
  const s = crash.session;
  log.warn(
    'app',
    `The last session (${s.id}) closed unexpectedly at ${formatTs(crash.stoppedAt).slice(0, 19)}${crash.loop ? ', soon after restoring a card (a crash loop)' : ''}: ${crash.reason}`,
    { lastAutosaveAt: s.lastAutosaveAt ? formatTs(s.lastAutosaveAt).slice(0, 19) : null, project: s.project ?? null, lastError: s.lastError ?? null, others: crash.others },
  );
  const details = await getRecoveryDetails();
  const { card, earlier, unrelated } = crashNoteCards(details, s);
  let { savedCard } = crashNoteCards(details, s);
  const sp = s.project;
  let restored = false;
  // the card the note leads with, and what can be done to it without the last change (planCrashRestore)
  const marker = s.step ?? null;
  const ctx: CrashContext = { loop: crash.loop, stoppedAt: crash.stoppedAt, crashKind: typeof s.crashedAt === 'number' ? 'render' : 'process' };
  const recSummary = card ? await getRecoveryHistory('recovery') : null;
  const subject: CrashSubject = crashSubject(marker, recSummary, s.id, sp);
  // an unsaved autosave of another card / session sits next to the saved card the note leads with: "Restore the unsaved X instead"
  const other = unrelated ? (details.card ?? details.earlier) : null;
  const alsoRecord = other ? { name: other.name, savedAt: other.savedAt } : null;
  let savedBytes: Uint8Array | undefined;
  let summary: RecoverySummary | null = recSummary;
  let cardName = card?.name ?? marker?.name ?? sp?.name ?? '';
  let result: CrashStepsResult | null = null;
  if (subject.kind === 'saved' && !card) {
    savedCard = subject.savedName;
    cardName = subject.name;
    summary = null;
    try {
      savedBytes = await fetchSavedCardBytes(subject.savedName, { timeoutMs: SAVED_CARD_PEEK_TIMEOUT_MS });
      summary = peekCardHistory(savedBytes);
    } catch (e) {
      log.info('app', `the saved card could not be read for the crash note (${(e as Error).message}); offering to open it as saved`);
      savedBytes = undefined;
    }
    result = buildCrashSteps({ subject, marker, summary, ctx, cardName, alsoRecord });
  } else if (subject.kind === 'file' && !card && !earlier) {
    cardName = subject.name;
    result = buildCrashSteps({ subject, marker, summary: null, ctx, cardName, alsoRecord });
  } else if (subject.kind === 'record' && card) {
    result = buildCrashSteps({ subject, marker, summary, ctx, cardName });
  }
  const opensFromNote = subject.kind === 'file' && !!result;
  let handled = false; // the user restored or opened the card from the note: the open guard stays off
  if (card || earlier || savedCard || opensFromNote) {
    for (;;) {
      const choice: CrashNoteChoice = await showCrashNote({
        stoppedAt: crash.stoppedAt,
        loop: crash.loop && !!card,
        card: card ? { name: card.name, layers: card.layers, savedAt: card.savedAt } : null,
        earlier: earlier ? { name: earlier.name, layers: earlier.layers, savedAt: earlier.savedAt } : null,
        savedCard,
        sessionCard: sp ? { name: sp.name, layers: sp.layers } : null,
        reason: crash.reason,
        steps: result?.steps ?? null,
      });
      log.info('app', `crash note answered: ${choice}`);
      if (choice === 'restore' || choice === 'restore-earlier' || choice === 'restore-without-last') {
        if (!(await confirmReplaceForRestore())) continue; // keep the current card: ask again
        const offset = choice === 'restore-earlier' ? undefined : offsetFor(choice, result);
        restored = await restoreRecoveryNow(choice === 'restore-earlier' ? 'recovery-prev' : 'recovery', { offset });
        handled = restored;
      } else if (choice === 'choose-step' || choice === 'open-choose-step') {
        // "Go back further…": only steps before the suspected crashing step; Back / Esc returns to the note
        const rows = result ? pickerRows(summary, result.plan) : [];
        const offset = await pickRecoveryStep(rows, { cardName, confirmLabel: choice === 'choose-step' ? 'Restore this step' : 'Open this step' });
        if (offset === null) continue;
        log.info('app', `crash note: going back to step offset ${offset}`);
        if (choice === 'choose-step') {
          if (!(await confirmReplaceForRestore())) continue;
          restored = await restoreRecoveryNow('recovery', { offset });
          handled = restored;
        } else if (savedCard) {
          try {
            await loadProjectFromBackend(savedCard, { skipConfirm: true, bytes: savedBytes, offset });
            handled = true;
          } catch {
            /* loadProjectFromBackend already told the user */
          }
        }
      } else if (choice === 'restore-also') {
        // the unsaved card of another session instead of the saved card: the saved card's open guard stays armed
        if (!(await confirmReplaceForRestore())) continue;
        restored = await restoreRecoveryNow('recovery');
      } else if (choice === 'discard') {
        await discardRecovery();
      } else if ((choice === 'reopen-saved' || choice === 'open-without-last') && savedCard) {
        try {
          await loadProjectFromBackend(savedCard, { skipConfirm: true, bytes: savedBytes, offset: offsetFor(choice, result) });
          handled = true;
        } catch {
          /* loadProjectFromBackend already told the user */
        }
      } else if (choice === 'choose-file' && subject.kind === 'file') {
        // the file picker is the only way to a disk file: the guard asks "Open without the last change?" once it is read
        armOpenGuard({ card: subject.card, marker: marker!, ctx });
        const seq = useStore.getState().loaded.seq;
        await pickAndOpenProjectFile();
        restored = useStore.getState().loaded.seq !== seq;
        handled = restored;
      }
      break;
    }
  } else if (unrelated) {
    log.info('app', `the crashed session left no card to restore; an unsaved card of another session (${details.card?.name ?? details.earlier?.name}) is offered with the corner note`);
  }
  // not restored or opened from the note: the next open of that card in this session asks about its last change (DOC-022)
  if (!handled && marker && (marker.savedName || marker.fileName)) armOpenGuard({ card: marker.card, marker, ctx });
  const backend = await backendCrash();
  const which = await askViewLog({ appCrash: true, backendCrash: backend });
  log.info('app', `"view the log?" answered: ${which ?? 'not now'}`);
  if (backend) ackBackendCrash(backend);
  if (which === 'app') openLogViewer({ session: s.id, crashedSession: s.id });
  else if (which === 'server') openLogViewer({ which: 'server', crashedSession: s.id });
  // another session's unsaved card: the ordinary corner note (after the viewer, if it was opened)
  if (!restored && unrelated) restored = await offerRestoreNote();
  return restored;
}

/** The AI helper's unacknowledged previous crash from /api/health, or null (never throws). */
export async function backendCrash(): Promise<BackendCrashInfo | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) return null;
    const j = (await r.json()) as { previous_crash?: { at?: unknown; pid?: unknown } | null };
    const pc = j?.previous_crash;
    if (!pc || typeof pc !== 'object' || pc.at == null) return null;
    const at = typeof pc.at === 'number' || typeof pc.at === 'string' ? pc.at : String(pc.at);
    try {
      if (localStorage.getItem(BACKEND_CRASH_ACK_KEY) === String(at)) return null;
    } catch {
      /* no storage: show it */
    }
    return { at, pid: typeof pc.pid === 'number' ? pc.pid : undefined };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function ackBackendCrash(b: BackendCrashInfo): void {
  try {
    localStorage.setItem(BACKEND_CRASH_ACK_KEY, String(b.at));
  } catch {
    /* ignore */
  }
}

async function offerBackendCrash(): Promise<void> {
  const b = await backendCrash();
  if (!b) return;
  const at = typeof b.at === 'number' ? formatTs(b.at).slice(0, 19) : String(b.at);
  log.warn('ai', `The AI helper stopped unexpectedly last time (${at}${b.pid ? `, pid ${b.pid}` : ''})`);
  const which = await askViewLog({ appCrash: false, backendCrash: b });
  ackBackendCrash(b);
  if (which === 'server') openLogViewer({ which: 'server' });
}
