/**
 * The startup / crash UI API (stable: the startup flow in diag/startup.ts and diag/install.ts call
 * these through ui/diag/index.ts; the UI can restyle or re-host everything behind them).
 */
import type { CrashNoteSteps } from '../../project/history/format';

export interface CrashNoteCard {
  name: string;
  layers: number;
  /** When it was autosaved (ms). */
  savedAt: number;
}

export interface CrashNoteInfo {
  /** When the crashed session stopped (ms): markCrashed() time, else its last heartbeat. */
  stoppedAt: number;
  /** It crashed < 90 s after restoring an autosave: "The card itself may be causing it." */
  loop: boolean;
  /** The autosave to restore ('recovery'), or null. */
  card: CrashNoteCard | null;
  /** The earlier copy ('recovery-prev'), or null. */
  earlier: CrashNoteCard | null;
  /**
   * The crashed session's card was saved and had nothing new (no card to restore): offer to open
   * this saved card again by name.
   */
  savedCard: string | null;
  /** The saved card had been changed again after the save and no autosave holds that: the note must not say nothing was lost. */
  unsaved?: boolean;
  /** What the crashed session was working on (from its marker), when known. */
  sessionCard?: { name: string; layers: number } | null;
  /**
   * The window had moved on to a new card, by this name, that was never autosaved (it closed within seconds): `card` is
   * the card before it. The note says so instead of calling `card` the one the user was working on.
   */
  lostCard?: string | null;
  /** The crash reason as recorded (may be technical). */
  reason?: string;
  /** What the note leads with and offers (planCrashRestore, from the step marker); absent = the plain note. */
  steps?: CrashNoteSteps | null;
}

/**
 *   restore          [Restore my card] / [Restore anyway]
 *   restore-earlier  "Restore the earlier copy (from 21:35)"
 *   fresh            [Start fresh] / [Start fresh (keep the autosave)] / Esc: keeps the autosave
 *   discard          "Throw the autosave away", AFTER the user confirmed it in the UI
 *   reopen-saved     [Open “Name” again] (savedCard)
 *   restore-without-last / open-without-last   the same without the user's last change (steps.without)
 *   choose-file      [Choose the file…]: the card was opened from a file on disk
 */
export type CrashNoteChoice =
  | 'restore'
  | 'restore-earlier'
  | 'fresh'
  | 'discard'
  | 'reopen-saved'
  | 'restore-without-last'
  | 'open-without-last'
  | 'choose-file'
  | 'choose-step'
  | 'open-choose-step'
  | 'restore-also';

/** 'choose-step' / 'open-choose-step': "Go back further…" (the picker, pickRecoveryStep); 'restore-also': "Restore the unsaved “X” instead". */
export interface StepPickerOptions {
  cardName: string;
  confirmLabel: string;
  /** Row key → a short tag shown beside the row. */
  tags?: Record<string, string>;
}

export interface BackendCrashInfo {
  /** When the AI helper crashed (as /api/health previous_crash.at reports it). */
  at: string | number;
  pid?: number;
}

export interface AskViewLogOptions {
  /** The app closed unexpectedly last time (step 2 of the crash note). */
  appCrash: boolean;
  /** The AI helper (backend) stopped unexpectedly last time. */
  backendCrash?: BackendCrashInfo | null;
}

/** 'app': [View log]; 'server': [View its log] (the AI helper's log); null: [Not now] / Esc. */
export type ViewLogChoice = 'app' | 'server' | null;

export interface ReportOptions {
  /** The session the report is about (default: this one, or the one that crashed when this one is fine). */
  session?: string;
}

export interface LogViewerOptions {
  /** Session to show first (default: the crashed session if any, else this session). */
  session?: string;
  /** Start on the AI helper's log instead. */
  which?: 'app' | 'server';
  /** The session that closed unexpectedly (labelled so in the picker). */
  crashedSession?: string | null;
}
