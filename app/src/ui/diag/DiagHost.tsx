/**
 * Host of the crash / log UI: its own React root (#diag-overlays, like the project overlays), so
 * the startup flow (diag/startup.ts), the error handlers (diag/install.ts) and the menus reach it
 * from anywhere. The API below is re-exported by ./index.ts; call sites never change.
 *
 *   showCrashNote(info)   step 1 of the crash note           (./CrashNote.tsx)
 *   askViewLog(opts)      step 2 / the AI helper's crash      (./CrashNote.tsx)
 *   openLogViewer(opts)   the Crash log dialog                (./LogViewer.tsx)
 *   showErrorToast(...)   "Something went wrong (it's in the log)." + [View log] (a project toast)
 *
 * The notes wait while another dialog, a menu dialog, a prompt or the viewer is open, and while
 * the viewport's first-start card ("Mixing the paste…") is still up, so they never overlap; the
 * AI helper's corner note also waits for the "Unsaved work found!" note. While a modal note is up,
 * body[data-diag-note] hides the viewport's empty-card hint behind it (diag.css).
 * Keys typed in here never reach the app's shortcuts (Delete must not delete a piece behind the
 * log viewer); Esc still reaches the dialogs' own handlers.
 */
import { useEffect, useMemo, useState } from 'react';
import { useExitList } from '../kit/useExit';
import { createRoot, type Root } from 'react-dom/client';
import { create } from 'zustand';
import { useStore } from '../../state/store';
import { useMenuUi } from '../menus/menuStore';
import { toast, useOverlayModalOpen, useRestoreNoteOpen } from '../project/overlays';
import { AskLogCard, CrashNoteCard, StepPickerCard } from './CrashNote';
import type { HistoryRow } from '../../project/history/format';
import { LogViewer } from './LogViewer';
import { useDiagEscape } from './escape';
import { ERROR_TOAST_TEXT } from './text';
import type { AskViewLogOptions, CrashNoteChoice, CrashNoteInfo, LogViewerOptions, ReportOptions, StepPickerOptions, ViewLogChoice } from './types';
import { ReportDialog } from './ReportDialog';
import '../project/project.css';
import './diag.css';

type Item =
  | { id: number; kind: 'crash'; info: CrashNoteInfo; resolve: (c: CrashNoteChoice) => void }
  | { id: number; kind: 'pick'; rows: HistoryRow[]; opts: StepPickerOptions; resolve: (o: number | null) => void }
  | { id: number; kind: 'ask'; opts: AskViewLogOptions; resolve: (c: ViewLogChoice) => void }
  | { id: number; kind: 'viewer'; opts: LogViewerOptions }
  | { id: number; kind: 'report'; opts: ReportOptions };
type NewItem = Item extends infer I ? (I extends Item ? Omit<I, 'id'> : never) : never;

const useDiagUi = create<{ list: Item[] }>(() => ({ list: [] }));
let nextId = 1;
let root: Root | null = null;

function ensureHost(): void {
  if (root || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'diag-overlays';
  // keys typed in the notes / the viewer stay here (React has already handled them on this root):
  // Delete must not delete a piece behind the log viewer
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') e.stopPropagation();
  });
  el.addEventListener('keyup', (e) => {
    if (e.key !== 'Escape') e.stopPropagation();
  });
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<DiagHost />);
}

function push(i: NewItem): number {
  ensureHost();
  const id = nextId++;
  useDiagUi.setState((s) => ({ list: [...s.list, { ...i, id } as Item] }));
  return id;
}

function remove(id: number): void {
  useDiagUi.setState((s) => ({ list: s.list.filter((o) => o.id !== id) }));
}

// ---------------------------------------------------------------------------
// API (re-exported by ./index.ts)
// ---------------------------------------------------------------------------

/** The crash note (step 1). Resolves once with the user's choice ('discard' only after they confirmed). */
export function showCrashNote(info: CrashNoteInfo): Promise<CrashNoteChoice> {
  return new Promise((resolve) => void push({ kind: 'crash', info, resolve }));
}

/**
 * "Go back further…": the steps to continue from (rows newest first; the caller passes only steps before the suspected
 * crashing step). Resolves with the picked row's offset, or null (Back / Esc).
 */
export function pickRecoveryStep(rows: HistoryRow[], opts: StepPickerOptions): Promise<number | null> {
  if (!rows.length) return Promise.resolve(null);
  return new Promise((resolve) => void push({ kind: 'pick', rows, opts, resolve }));
}

/** "Do you want to view the log file?" (step 2), and the AI helper's crash note. */
export function askViewLog(opts: AskViewLogOptions): Promise<ViewLogChoice> {
  return new Promise((resolve) => void push({ kind: 'ask', opts, resolve }));
}

/** Opens the Crash log viewer (Help → Crash log…, the notes, the toast). One at a time. */
export function openLogViewer(opts: LogViewerOptions = {}): void {
  const open = useDiagUi.getState().list.find((o) => o.kind === 'viewer');
  if (open) remove(open.id);
  push({ kind: 'viewer', opts });
}

/** Opens "Send error report" (Help, the Crash log). One at a time. */
export function openReport(opts: ReportOptions = {}): void {
  const open = useDiagUi.getState().list.find((o) => o.kind === 'report');
  if (open) remove(open.id);
  push({ kind: 'report', opts });
}

/** Whether the Crash log viewer is open. */
export function isLogViewerOpen(): boolean {
  return useDiagUi.getState().list.some((o) => o.kind === 'viewer');
}

/**
 * "Something went wrong (it's in the log)." with [View log] (a project toast). The caller rate-limits
 * it (diag/install: at most one per 60 s). The technical message sits under it, in a smaller line, and in the tooltip.
 */
export function showErrorToast(opts: { message: string }): void {
  toast(ERROR_TOAST_TEXT, 'error', 12_000, { label: 'View log', onClick: () => openLogViewer({}) }, { title: opts.message, detail: opts.message });
}

// ---------------------------------------------------------------------------

/** The viewport's first-start card ("Mixing the paste…") is up: wait for it (at most `capMs`). */
const WARMUP_SELECTOR = '.vp-warm';
const WARMUP_CAP_MS = 12_000;
/** The page must be clear of it this long (it can appear a moment after the app starts). */
const CLEAR_FOR_MS = 600;

function useWarmupClear(active: boolean): boolean {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!active || clear) return;
    const t0 = performance.now();
    let clearSince = -1;
    const tick = () => {
      const now = performance.now();
      const busy = !!document.querySelector(WARMUP_SELECTOR);
      if (busy) clearSince = -1;
      else if (clearSince < 0) clearSince = now;
      if ((clearSince >= 0 && now - clearSince >= CLEAR_FOR_MS) || now - t0 > WARMUP_CAP_MS) setClear(true);
    };
    tick();
    const timer = window.setInterval(tick, 150);
    return () => window.clearInterval(timer);
  }, [active, clear]);
  return clear;
}

function DiagHost() {
  const list = useDiagUi((s) => s.list);
  const appDialog = useStore((s) => s.ui.dialog);
  const menuDialog = useMenuUi((s) => s.local);
  const promptOpen = useOverlayModalOpen();
  const restoreOpen = useRestoreNoteOpen();
  const viewer = list.find((o) => o.kind === 'viewer') as Extract<Item, { kind: 'viewer' }> | undefined;
  const report = list.find((o) => o.kind === 'report') as Extract<Item, { kind: 'report' }> | undefined;
  const note = list.find((o) => o.kind === 'crash' || o.kind === 'ask' || o.kind === 'pick') as Extract<Item, { kind: 'crash' | 'ask' | 'pick' }> | undefined;
  const ready = useWarmupClear(!!note);
  const corner = note?.kind === 'ask' && !note.opts.appCrash;
  // a note waits (hidden) while a dialog, a prompt or the viewer is open; the AI helper's corner
  // note also waits for "Unsaved work found!" (they share the same spot): one note at a time
  const covered = !!viewer || !!report || !!appDialog || !!menuDialog || promptOpen || (corner && restoreOpen);
  const showing = !!note && ready && !covered;
  // a modal note is up: the viewport's empty-card hint must not peek out around it (diag.css)
  const modalUp = showing && !corner;
  useEffect(() => {
    if (!modalUp) return;
    document.body.dataset.diagNote = '';
    return () => {
      delete document.body.dataset.diagNote;
    };
  }, [modalUp]);
  const finish = <T,>(item: { id: number; resolve: (c: T) => void }, c: T) => {
    remove(item.id);
    item.resolve(c);
  };
  // UI-31/33: an answered note leaves the store at once (the answer has run) and stays for the exit, inert (closing)
  const shownNotes = useMemo(() => (note && showing ? [note] : []), [note, showing]);
  const notes = useExitList(shownNotes, (n) => n.id);
  return (
    <>
      {viewer && <ViewerSlot key={viewer.id} item={viewer} />}
      {report && <ReportSlot key={report.id} item={report} />}
      {notes.map(({ item: n, closing }) =>
        n.kind === 'crash' ? (
          <CrashNoteCard key={n.id} info={n.info} closing={closing} onAnswer={(c) => finish(n, c)} />
        ) : n.kind === 'pick' ? (
          <StepPickerCard key={n.id} rows={n.rows} opts={n.opts} closing={closing} onAnswer={(o) => finish(n, o)} />
        ) : (
          <AskLogCard key={n.id} opts={n.opts} closing={closing} onAnswer={(c) => finish(n, c)} />
        ),
      )}
    </>
  );
}

function ReportSlot({ item }: { item: Extract<Item, { kind: 'report' }> }) {
  const close = () => remove(item.id);
  useDiagEscape(() => {
    close();
    return true;
  });
  return <ReportDialog opts={item.opts} onClose={close} />;
}

function ViewerSlot({ item }: { item: Extract<Item, { kind: 'viewer' }> }) {
  const close = () => remove(item.id);
  useDiagEscape(() => {
    close();
    return true;
  });
  return <LogViewer opts={item.opts} onClose={close} />;
}
