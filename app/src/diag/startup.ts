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
import { claimRestoreOffer, confirmReplaceForRestore, discardRecovery, getRecoveryDetails, getRecoveryInfo, offerRestoreNote, restoreAutosaveIfAny, restoreRecoveryNow } from '../project/autosave';
import { loadProjectFromBackend } from '../project/io';
import { askViewLog, openLogViewer, showCrashNote, type BackendCrashInfo, type CrashNoteChoice } from '../ui/diag';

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
  const { card, earlier, savedCard, unrelated } = crashNoteCards(details, s);
  const sp = s.project;
  let restored = false;
  if (card || earlier || savedCard) {
    for (;;) {
      const choice: CrashNoteChoice = await showCrashNote({
        stoppedAt: crash.stoppedAt,
        loop: crash.loop && !!card,
        card: card ? { name: card.name, layers: card.layers, savedAt: card.savedAt } : null,
        earlier: earlier ? { name: earlier.name, layers: earlier.layers, savedAt: earlier.savedAt } : null,
        savedCard,
        sessionCard: sp ? { name: sp.name, layers: sp.layers } : null,
        reason: crash.reason,
      });
      log.info('app', `crash note answered: ${choice}`);
      if (choice === 'restore' || choice === 'restore-earlier') {
        if (!(await confirmReplaceForRestore())) continue; // keep the current card: ask again
        restored = await restoreRecoveryNow(choice === 'restore' ? 'recovery' : 'recovery-prev');
      } else if (choice === 'discard') {
        await discardRecovery();
      } else if (choice === 'reopen-saved' && savedCard) {
        try {
          await loadProjectFromBackend(savedCard, { skipConfirm: true });
        } catch {
          /* loadProjectFromBackend already told the user */
        }
      }
      break;
    }
  } else if (unrelated) {
    log.info('app', `the crashed session left no card to restore; an unsaved card of another session (${details.card?.name ?? details.earlier?.name}) is offered with the corner note`);
  }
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
