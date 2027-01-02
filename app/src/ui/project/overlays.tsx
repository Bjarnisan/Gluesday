/**
 * Small self-contained overlays used by project IO (name prompt, confirm box, autosave-restore
 * note, toasts). They live in their own React root (mounted on first use) so saving/restoring
 * works from anywhere (menus, shortcuts, startup) without a slot in App.tsx. Styling comes from
 * the UI kit + theme CSS variables (themes set them on the document root).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { setClosing, useExitList } from '../kit/useExit';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { create } from 'zustand';
import { Button, Dialog, TextInput } from '../kit';
import { useStore } from '../../state/store';
import { useMenuUi } from '../menus/menuStore';
import { usePanelSlot } from '../panels/panelSlots';
import { NOTEPAD, PRINT_PAPER, PrintSheet } from './paper';
import './project.css';
import { noticeShown } from '../../fx/notices';
import { questionThere } from '../../project/onItsWay';
import { afterPaint } from '../../util/afterPaint';
import { ALIVE_TEXT } from '../../alive/choice';

type PromptOverlay = {
  id: number;
  kind: 'prompt';
  title: string;
  label: string;
  initial: string;
  confirmLabel: string;
  hint?: string;
  /** Names that already exist (shows an "overwrite" warning). */
  existing?: () => Promise<string[]>;
  validate?: (v: string) => string | null;
  resolve: (v: string | null) => void;
};
type ConfirmOverlay = {
  id: number;
  kind: 'confirm';
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  /** A third answer (between Cancel and the confirm button): runs `onPick`, then counts as a yes. */
  extra?: { label: string; onPick: () => void };
  resolve: (v: boolean) => void;
};
export type RestoreChoice = 'restore' | 'discard' | 'later';
type RestoreOverlay = {
  id: number;
  kind: 'restore';
  name: string;
  savedAt: number;
  layers: number;
  resolve: (v: RestoreChoice) => void;
};
/** An optional button on a toast, e.g. [View log]. Clicking it closes the toast. */
export interface ToastAction {
  label: string;
  onClick: () => void;
}
type ToastOverlay = { id: number; kind: 'toast'; text: string; tone: 'ok' | 'warn' | 'error'; ms: number; action?: ToastAction; title?: string; detail?: string; aside?: boolean };
type Overlay = PromptOverlay | ConfirmOverlay | RestoreOverlay | ToastOverlay | AliveOverlay;
type AliveOverlay = { id: number; kind: 'alive'; resolve: (v: 'back' | 'keep') => void };
type NewOverlay = Overlay extends infer O ? (O extends Overlay ? Omit<O, 'id'> : never) : never;

const useOverlays = create<{ list: Overlay[] }>(() => ({ list: [] }));
let nextId = 1;
let root: Root | null = null;

function ensureHost(): void {
  if (root || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'project-overlays';
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<OverlayHost />);
}

function push(o: NewOverlay): number {
  ensureHost();
  const id = nextId++;
  useOverlays.setState((s) => ({ list: [...s.list, { ...o, id } as Overlay] }));
  return id;
}
function remove(id: number): void {
  useOverlays.setState((s) => ({ list: s.list.filter((o) => o.id !== id) }));
}

/** Asks for a (project) name. Resolves null when cancelled. */
export function askText(opts: {
  title: string;
  label: string;
  initial?: string;
  confirmLabel?: string;
  hint?: string;
  existing?: () => Promise<string[]>;
  validate?: (v: string) => string | null;
}): Promise<string | null> {
  return new Promise((resolve) => {
    push({ kind: 'prompt', title: opts.title, label: opts.label, initial: opts.initial ?? '', confirmLabel: opts.confirmLabel ?? 'OK', hint: opts.hint, existing: opts.existing, validate: opts.validate, resolve });
  });
}

export function confirmBox(opts: { title: string; message: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; extra?: { label: string; onPick: () => void } }): Promise<boolean> {
  return new Promise((resolve) => {
    push({ kind: 'confirm', title: opts.title, message: opts.message, confirmLabel: opts.confirmLabel ?? 'OK', cancelLabel: opts.cancelLabel ?? 'Cancel', danger: opts.danger, extra: opts.extra, resolve });
  });
}

export function showRestoreNote(info: { name: string; savedAt: number; layers: number }): Promise<RestoreChoice> {
  return new Promise((resolve) => {
    push({ kind: 'restore', ...info, resolve });
  });
}

/** The note after the card came alive: it stays until it is answered, or taken away with the returned function. */
export function showAliveNote(onPick: (v: 'back' | 'keep') => void): () => void {
  const id = push({ kind: 'alive', resolve: onPick });
  return () => remove(id);
}

/**
 * A little paper label, bottom right. `action` adds a button (e.g. [View log]); a toast stays while
 * the pointer or the keyboard focus is on it. detail is a second, smaller line that is always shown (an error's own text).
 * `aside`: at the foot of the right panel, where there is one, not over the card.
 * Returns a function that takes it away early.
 */
export function toast(text: string, tone: 'ok' | 'warn' | 'error' = 'ok', ms = tone === 'ok' ? 2600 : 6000, action?: ToastAction, opts: { title?: string; detail?: string; aside?: boolean } = {}): () => void {
  if (tone !== 'ok') noticeShown();
  const id = push({ kind: 'toast', text, tone, ms, action, title: opts.title, detail: opts.detail, aside: opts.aside });
  return () => remove(id);
}

/** Whether a modal prompt / confirm of this host is open (other overlays wait for it). */
export function useOverlayModalOpen(): boolean {
  return useOverlays((s) => s.list.some((o) => o.kind === 'prompt' || o.kind === 'confirm'));
}

/** Whether the "Unsaved work found!" note is waiting for an answer (other corner notes wait for it). */
export function useRestoreNoteOpen(): boolean {
  return useOverlays((s) => s.list.some((o) => o.kind === 'restore'));
}

// ---------------------------------------------------------------------------

function OverlayHost() {
  const list = useOverlays((s) => s.list);
  // UI-31/33: an entry the store removes (answered, timed out, taken away early by a toast's cancel function) stays here for the
  // exit, closing=true: inert, playing its exit, then dropped. The answer / action has already run by then.
  const rendered = useExitList(list, (o) => o.id);
  const modal = rendered.filter((r) => r.item.kind === 'prompt' || r.item.kind === 'confirm');
  const liveModal = modal.filter((r) => !r.closing);
  const top = liveModal[liveModal.length - 1]?.item;
  // only the newest live prompt / confirm shows; the ones playing their exit stay until they are gone
  const shownModal = modal.filter((r) => r.closing || r.item === top);
  const restore = rendered.find((r) => r.item.kind === 'restore');
  const alive = rendered.find((r) => r.item.kind === 'alive');
  const toasts = rendered.filter((r) => r.item.kind === 'toast') as { item: ToastOverlay; closing: boolean }[];
  const place = usePanelSlot('note');
  const beside = toasts.filter((t) => place && t.item.aside), over = toasts.filter((t) => !beside.includes(t));
  const labels = (some: typeof toasts) => (
    <div className="pp-toasts" role="status" aria-live="polite">
      {some.map(({ item, closing }, i) => (
        <ToastItem key={item.id} t={item} i={i} closing={closing} />
      ))}
    </div>
  );
  return (
    <>
      {shownModal.map(({ item, closing }) =>
        item.kind === 'prompt' ? <PromptBox key={item.id} o={item} closing={closing} /> : item.kind === 'confirm' ? <ConfirmBox key={item.id} o={item} closing={closing} /> : null,
      )}
      {restore && <RestoreNote key={restore.item.id} o={restore.item as RestoreOverlay} covered={!!top} closing={restore.closing} />}
      {alive && <AliveNote key={alive.item.id} o={alive.item as AliveOverlay} covered={!!top} closing={alive.closing} />}
      {over.length > 0 && labels(over)}
      {place && beside.length > 0 && createPortal(labels(beside), place)}
    </>
  );
}

function ToastItem({ t, i, closing }: { t: ToastOverlay; i: number; closing: boolean }) {
  // the toast goes after `ms`; hovering or focusing it holds it (so its button can be reached)
  const [held, setHeld] = useState(false);
  const [extra, setExtra] = useState(0);
  // UI-31/33: when its time is up (or its button is pressed, or it is taken away early) it leaves the store at once and the host
  // keeps it for the exit: inert, playing the exit
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setClosing(ref.current, closing);
  }, [closing]);
  useEffect(() => {
    if (held || closing) return;
    const timer = window.setTimeout(() => remove(t.id), extra ? 3000 : t.ms);
    return () => window.clearTimeout(timer);
  }, [held, extra, closing, t.id, t.ms]);
  const hold = (on: boolean) => {
    setHeld(on);
    if (!on) setExtra((n) => n + 1);
  };
  return (
    <div
      ref={ref}
      className={`pp-toast pp-sheeted pp-toast-${t.tone} ${t.action ? 'pp-toast-has-action' : ''}`}
      style={{ ['--r' as string]: `${(((t.id * 37) % 5) - 2) * 0.6}deg`, ['--i' as string]: i } as React.CSSProperties}
      title={t.title}
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && hold(false)}
    >
      <PrintSheet seed={`toast-${t.id}`} color={t.tone === 'warn' ? 'var(--ui-note)' : t.tone === 'error' ? '#f4d6cf' : PRINT_PAPER} />
      <span className="pp-toast-text">
        {t.text}
        {t.detail && <span className="pp-toast-detail">{t.detail}</span>}
      </span>
      {t.action && (
        <Button
          size="sm"
          className="pp-toast-action"
          onClick={() => {
            t.action?.onClick(); // the action first, then the toast leaves
            remove(t.id);
          }}
        >
          {t.action.label}
        </Button>
      )}
    </div>
  );
}

function PromptBox({ o, closing }: { o: PromptOverlay; closing: boolean }) {
  const closingRef = useRef(closing);
  closingRef.current = closing;
  const [value, setValue] = useState(o.initial);
  const [existing, setExisting] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    o.existing?.().then((n) => alive && setExisting(n), () => {});
    return () => {
      alive = false;
    };
  }, [o]);
  const error = o.validate?.(value) ?? null;
  const clash = !error && existing.some((n) => n.toLowerCase() === value.trim().toLowerCase());
  const finish = (v: string | null) => {
    if (closingRef.current) return; // already answered; this sheet is only playing its exit
    remove(o.id);
    o.resolve(v);
  };
  const ok = () => {
    if (!error && value.trim()) finish(value.trim());
  };
  // Escape closes only this prompt, not the dialog underneath: the capture phase on
  // window runs before every kit Dialog's own (bubble) Escape listener
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || closingRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      finish(null);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Dialog
      title={o.title}
      onClose={() => finish(null)}
      onCloseStart={() => finish(null)}
      closing={closing}
      width={440}
      className="pp-prompt"
      footer={
        <>
          <Button variant="plain" onClick={() => finish(null)}>
            Cancel
          </Button>
          <Button variant={clash ? 'danger' : 'primary'} icon="save" onClick={ok} disabled={!!error || !value.trim()}>
            {clash ? 'Replace' : o.confirmLabel}
          </Button>
        </>
      }
    >
      <label className="pp-prompt-label">
        <span>{o.label}</span>
        <TextInput value={value} onChange={setValue} onEnter={ok} autoFocus />
      </label>
      {o.hint && <p className="pp-hint">{o.hint}</p>}
      {error && value.trim() && <p className="pp-warn">{error}</p>}
      {clash && <p className="pp-warn">A saved card called “{value.trim()}” already exists — saving will replace it.</p>}
    </Dialog>
  );
}

function ConfirmBox({ o, closing }: { o: ConfirmOverlay; closing: boolean }) {
  const closingRef = useRef(closing);
  closingRef.current = closing;
  const finish = (v: boolean) => {
    if (closingRef.current) return; // already answered; this sheet is only playing its exit
    remove(o.id);
    o.resolve(v);
  };
  useEffect(() => {
    // capture phase: this sheet is on top, so it answers Escape / Enter before the dialog underneath
    const k = (e: KeyboardEvent) => {
      if (closingRef.current) return;
      if (e.key === 'Enter') {
        // Enter on one of this sheet's own buttons presses that button (Cancel stays Cancel)
        const t = e.target as HTMLElement | null;
        if (t?.closest?.('.pp-confirm button')) return;
        e.preventDefault();
        // a held-down Enter must not answer the question, and a dangerous one (discard) is only ever answered by a button
        if (e.repeat || o.danger) {
          e.stopPropagation();
          return;
        }
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Dialog
      title={o.title}
      onClose={() => finish(false)}
      onCloseStart={() => finish(false)}
      closing={closing}
      width={440}
      className="pp-confirm"
      footer={
        <>
          <Button variant="plain" autoFocus={o.danger} onClick={() => finish(false)}>
            {o.cancelLabel}
          </Button>
          {o.extra && (
            <Button
              variant="plain"
              onClick={() => {
                o.extra!.onPick();
                finish(true);
              }}
            >
              {o.extra.label}
            </Button>
          )}
          <Button variant={o.danger ? 'danger' : 'primary'} onClick={() => finish(true)}>
            {o.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="pp-confirm-msg">{o.message}</div>
    </Dialog>
  );
}

function RestoreNote({ o, covered, closing }: { o: RestoreOverlay; covered: boolean; closing: boolean }) {
  // the note waits (hidden) while any dialog is open: it must never float over a modal sheet
  const appDialog = useStore((s) => s.ui.dialog);
  const menuDialog = useMenuUi((s) => s.local);
  const ref = useRef<HTMLDivElement>(null);
  // UI-31/33: answered = gone from the store at once (the answer has run); the host keeps it for the exit, inert
  useLayoutEffect(() => {
    setClosing(ref.current, closing);
  });
  useEffect(() => afterPaint(questionThere), []); // (the card view goes on)
  const finish = (v: RestoreChoice) => {
    if (closing) return;
    remove(o.id);
    o.resolve(v);
  };
  if ((covered && !closing) || appDialog || menuDialog) return null;
  return (
    <div ref={ref} className="pp-restore pp-sheeted" role="alertdialog" aria-label="Restore unsaved work">
      <PrintSheet seed="restore-note" color="var(--ui-note)" edges={NOTEPAD} tape="corners" curl />
      <div className="pp-restore-text">
        <strong>Unsaved work found!</strong>
        <span>
          “{o.name}” — {o.layers} {o.layers === 1 ? 'piece' : 'pieces'}, autosaved {timeAgo(o.savedAt)}.
        </span>
      </div>
      <div className="pp-restore-actions">
        <Button variant="primary" icon="refresh" onClick={() => finish('restore')}>
          Restore
        </Button>
        <Button variant="plain" onClick={() => finish('discard')} title="Throw the autosave away">
          Discard
        </Button>
        <button type="button" className="pp-x" aria-label="Decide later" title="Decide later" onClick={() => finish('later')}>
          ×
        </button>
      </div>
    </div>
  );
}

function AliveNote({ o, covered, closing }: { o: AliveOverlay; covered: boolean; closing: boolean }) {
  const appDialog = useStore((s) => s.ui.dialog);
  const menuDialog = useMenuUi((s) => s.local);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setClosing(ref.current, closing);
  });
  const finish = (v: 'back' | 'keep') => {
    if (closing) return;
    remove(o.id);
    o.resolve(v);
  };
  if ((covered && !closing) || appDialog || menuDialog) return null;
  return (
    <div ref={ref} className="pp-restore pp-alive pp-sheeted" role="alertdialog" aria-label={ALIVE_TEXT.noteTitle}>
      <PrintSheet seed="alive-note" color="var(--ui-note)" edges={NOTEPAD} tape="corners" curl />
      <div className="pp-restore-text">
        <strong>{ALIVE_TEXT.noteTitle}</strong>
        <span>{ALIVE_TEXT.note}</span>
      </div>
      <div className="pp-restore-actions">
        <Button variant="primary" icon="refresh" onClick={() => finish('back')}>
          {ALIVE_TEXT.back}
        </Button>
        <Button variant="plain" onClick={() => finish('keep')}>
          {ALIVE_TEXT.keep}
        </Button>
      </div>
    </div>
  );
}

export function timeAgo(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 50) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 && new Date(t).getDate() === new Date().getDate()) return `today ${new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
