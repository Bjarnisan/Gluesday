/** Plain-words helpers for the crash note, the crash screen and the region patches (pure, tested). */
import type { CrashNoteInfo } from './types';

const p2 = (n: number) => String(n).padStart(2, '0');

/** "21:42" today, "17 Dec, 21:42" on another day. */
export function clockTime(t: number, now: number = Date.now()): string {
  const d = new Date(t);
  const n = new Date(now);
  const hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return hm;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${hm}`;
}

/** "21:42:10" */
export function clockTimeSeconds(t: number): string {
  const d = new Date(t);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

/** "6 seconds", "1 minute", "3 minutes", "2 hours", "3 days". */
export function spanText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (s < 60) return unit(Math.max(1, s), 'second');
  const m = Math.round(s / 60);
  if (m < 60) return unit(m, 'minute');
  const h = Math.round(m / 60);
  if (h < 48) return unit(h, 'hour');
  return unit(Math.round(h / 24), 'day');
}

/** "autosaved 6 seconds before that" / "autosaved just before that". */
export function autosavedBefore(savedAt: number, stoppedAt: number): string {
  const d = stoppedAt - savedAt;
  if (d < 1500) return 'autosaved just before that';
  return `autosaved ${spanText(d)} before that`;
}

export function pieces(n: number): string {
  return `${n} ${n === 1 ? 'piece' : 'pieces'}`;
}

/** “Name” with typographic quotes. */
export function quoted(name: string): string {
  return `“${name}”`;
}

// ---------------------------------------------------------------------------
// Crash note (step 1)
// ---------------------------------------------------------------------------

/**
 *   loop     it closed again soon after restoring the card: "The card itself may be causing it."
 *   card     an autosave to restore
 *   saved    the card was saved and had nothing new: offer to open it again
 *   earlier  only an earlier copy is left
 *   file     the card was opened from a file on disk: choose that file again
 */
export type CrashNoteVariant = 'loop' | 'card' | 'saved' | 'earlier' | 'file';

export function crashNoteVariant(info: CrashNoteInfo): CrashNoteVariant {
  if (!info.card && info.steps?.subject === 'file') return 'file';
  if (info.card && info.loop) return 'loop';
  if (info.card) return 'card';
  if (info.savedCard) return 'saved';
  return 'earlier';
}

export interface CrashNoteCopy {
  variant: CrashNoteVariant;
  title: string;
  text: string;
  /** "Restore the earlier copy (from 21:35)", '' when there is none. */
  earlierLabel: string;
  /** "The last thing you did was “Move”, 4 seconds before it closed." ('' when unknown). */
  detail: string;
  /** "Restore without the last change" / "Open … without the last change"; '' when not offered. */
  withoutLabel: string;
  /** Lead with the "without" button (crash loop, right after opening, a render error right after a change). */
  withoutLeads: boolean;
  /** The restore button's words when not "Restore my card" (the autosave is another card than the one the user was on). */
  restoreLabel?: string;
}

/** The "last thing you did" sentence of the crash note, only claims what the step marker knows. */
export function lastChangeText(info: CrashNoteInfo): string {
  const s = info.steps;
  if (!s) return '';
  if (s.justLoaded && s.loadedAgoMs != null) return `It closed ${spanText(s.loadedAgoMs)} after the card was opened.`;
  const l = s.last;
  if (!l || l.action === 'load') return '';
  const how = l.action === 'edit' ? 'The last thing you did was' : l.action === 'undo' ? 'The last thing you did was undo' : l.action === 'redo' ? 'The last thing you did was redo' : 'The last thing you did was go to';
  const when = info.stoppedAt >= l.t ? `, ${spanText(info.stoppedAt - l.t)} before it closed` : '';
  return l.label ? `${how} ${quoted(l.label)}${when}.` : `${how} a change${when}.`;
}

function withoutText(info: CrashNoteInfo): string {
  const s = info.steps;
  if (!s?.without) return '';
  const verb = s.subject === 'record' ? 'Restore' : 'Open';
  return `${verb} without the last change`;
}

/** The words of step 1 of the crash note. */
export function crashNoteCopy(info: CrashNoteInfo, now: number = Date.now()): CrashNoteCopy {
  const variant = crashNoteVariant(info);
  const at = clockTime(info.stoppedAt, now);
  const earlierLabel = info.earlier ? `Restore the earlier copy (from ${clockTime(info.earlier.savedAt, now)})` : '';
  const name = info.card?.name ?? info.sessionCard?.name ?? info.savedCard ?? info.earlier?.name ?? null;
  // the autosave is written 2.5 s after a change: the last change can be missing from the copy (and from the saved card)
  const notCopied = !!info.steps?.lastNotAutosaved;
  const changedAfterSave = info.unsaved ?? notCopied;
  const extra = { earlierLabel, detail: lastChangeText(info), withoutLabel: withoutText(info), withoutLeads: !!info.steps?.without && info.steps.recommendWithout };
  switch (variant) {
    case 'loop':
      return {
        variant,
        title: 'Gluesday closed again',
        text: `Gluesday closed again soon after restoring ${quoted(info.card!.name)}. The card itself may be causing it.`,
        ...extra,
      };
    case 'card':
      if (info.lostCard)
        return {
          variant,
          title: 'Gluesday closed unexpectedly',
          text: `Last time, Gluesday stopped at ${at} while you were working on ${quoted(info.lostCard)}, before it was autosaved. The autosave has the card you had open before it: ${quoted(info.card!.name)} (${pieces(info.card!.layers)}).`,
          ...extra,
          restoreLabel: `Restore ${quoted(info.card!.name)}`,
        };
      return {
        variant,
        title: 'Gluesday closed unexpectedly',
        text: `Last time, Gluesday stopped at ${at} while you were working on ${quoted(info.card!.name)}. Your card was ${autosavedBefore(info.card!.savedAt, info.stoppedAt)} (${pieces(info.card!.layers)}).${notCopied ? ' Your last change came after that and is not in it.' : ''}`,
        ...extra,
      };
    case 'saved':
      return {
        variant,
        title: 'Gluesday closed unexpectedly',
        text: `Last time, Gluesday stopped at ${at} while you were working on ${quoted(info.sessionCard?.name ?? info.savedCard!)}. ${changedAfterSave ? 'You changed it after saving, and those changes were not copied in time. The saved card is as you last saved it.' : 'It was saved, so nothing was lost.'}`,
        ...extra,
      };
    case 'file': {
      const s = info.steps!;
      return {
        variant,
        title: 'Gluesday closed unexpectedly',
        text: `Last time, Gluesday stopped at ${at} while you were working on ${quoted(s.cardName)}${s.fileName ? ` (the file ${s.fileName})` : ''}. It was opened from a file, so Gluesday can't open it again by itself: choose the file${s.without || s.hasSavedSteps ? ', and it can open without the last change' : ''}.`,
        ...extra,
      };
    }
    default:
      return {
        variant,
        title: 'Gluesday closed unexpectedly',
        text: `Last time, Gluesday stopped at ${at}${name ? ` while you were working on ${quoted(name)}` : ''}. An earlier autosave of the card was kept${info.earlier ? ` (${pieces(info.earlier.layers)})` : ''}.`,
        ...extra,
      };
  }
}

/** Step 2: the question, in the brief's words. */
export const ASK_LOG_QUESTION = 'Do you want to view the log file?';
export const ASK_LOG_WHY = 'It shows what happened, so the crash can be fixed.';
export const ASK_LOG_WHERE = 'You can always open it from Help → Crash log.';
/** The AI helper's corner note: its log is one click further. */
export const ASK_LOG_WHERE_SERVER = 'You can always open it from Help → Crash log, then AI helper log.';
export const BACKEND_CRASH_TEXT = 'The AI helper stopped unexpectedly last time.';
export const ERROR_TOAST_TEXT = "Something went wrong (it's in the log).";

// ---------------------------------------------------------------------------
// Crash screen
// ---------------------------------------------------------------------------

/** "Your work was autosaved at 21:42:10." and friends. */
export function autosaveLine(r: { pending: boolean; autosavedAt: number | null; savedNow: boolean }): string {
  if (r.pending) return 'Saving a copy of your card…';
  if (r.autosavedAt != null) return `Your work was autosaved at ${clockTimeSeconds(r.autosavedAt)}.`;
  return "Gluesday couldn't autosave your card this time. Anything you saved yourself is safe.";
}

/** The text [Copy error details] puts on the clipboard (no personal data: the log never holds any). */
export function errorDetailsText(d: {
  error: string;
  stack?: string | null;
  componentStack?: string | null;
  session: string | null;
  build: string;
  userAgent: string;
  at: number;
  page: string;
  logTail: string;
}): string {
  const out = [
    'Gluesday crash report',
    `When: ${new Date(d.at).toISOString()} (local ${clockTimeSeconds(d.at)})`,
    `Session: ${d.session ?? 'unknown'}`,
    `Build: ${d.build}`,
    `Browser: ${d.userAgent}`,
    `Page: ${d.page}`,
    '',
    `Error: ${d.error}`,
  ];
  const stack = d.stack?.trim();
  if (stack) out.push('', 'Stack:', ...stack.split(/\r?\n/).map((l) => `  ${l.trim()}`));
  const cs = d.componentStack?.trim();
  if (cs)
    out.push(
      '',
      'Component stack:',
      ...cs
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 30)
        .map((l) => `  ${l}`),
    );
  if (d.logTail.trim()) out.push('', 'Last log lines:', d.logTail);
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Region patches
// ---------------------------------------------------------------------------

export type RegionKind = 'toolbar' | 'viewport' | 'panel' | 'dialog';

/** "This panel came unglued." etc. `again`: it failed again after [Try again]. */
export function regionText(kind: RegionKind, again: boolean): { title: string; text: string } {
  const title = kind === 'dialog' ? 'This window came unglued.' : kind === 'viewport' ? 'The card view came unglued.' : kind === 'toolbar' ? 'The toolbar came unglued.' : 'This panel came unglued.';
  const text = again
    ? 'It came unglued again. Your card is autosaved; save it with Ctrl+S to be safe, then reload Gluesday.'
    : kind === 'viewport'
      ? 'Your card is safe. The rest of Gluesday keeps working.'
      : 'The rest of Gluesday keeps working.';
  return { title, text };
}
