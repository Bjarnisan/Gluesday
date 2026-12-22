/** The door wired to the app (App.tsx installs it once). */
import { engine } from '../engine/Engine';
import { useStore } from '../state/store';
import { useRenderMode } from '../state/renderMode';
import { useQuickEntry } from '../quick/entry';
import { useMenuUi } from '../ui/menus/menuStore';
import { prefersReducedMotion } from '../ui/kit/useExit';
import { showAliveNote } from '../ui/project/overlays';
import { checkpoint } from '../project/autosave';
import { blocked, catVisiting } from '../cat/install';
import { ALIVE_TEXT, onStage, useAlive } from './choice';
import { createDoor, PUT_BACK_GAP_MS, type Act, type Door } from './door';

export const NEXT_KEY = 'gluesday.aliveNext';

const say = (status: string): void => useStore.getState().setUi({ status });
const typing = (): boolean => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes((el as HTMLInputElement).type)));
};
const notBefore = {
  get: (): number => {
    try {
      return Number(localStorage.getItem(NEXT_KEY)) || 0;
    } catch {
      return 0;
    }
  },
  set: (t: number): void => {
    try {
      localStorage.setItem(NEXT_KEY, String(t));
    } catch {
      /* this session only */
    }
  },
};

function busy(invited: boolean): boolean {
  // (the cat's list: a dialog, a save, an export or a print being made, the card turned in space, the window hidden)
  if (blocked() || useQuickEntry.getState().view !== 'full') return true;
  // (never while the little sibling's hand is over the card)
  if (document.querySelector('[data-testid="sibling-hand"]')) return true;
  if (invited) return false;
  return !!useMenuUi.getState().openMenu || typing() || useRenderMode.getState().status.mode !== 'standard' || catVisiting();
}

/** The change the person finds, with the note that says so and takes it back. */
function keeper(change: import('./plan').Change, apply: typeof import('./plan').applyChange): () => void {
  return () => {
    const st = useStore.getState();
    if (!change.to.size) return say(ALIVE_TEXT.nothing);
    st.updateProject((d) => apply(d, change), { label: ALIVE_TEXT.step });
    const after = useStore.getState();
    const step = after.past[after.past.length - 1]?.id;
    const card = after.project;
    say(ALIVE_TEXT.note);
    let off: (() => void) | null = null;
    const close = showAliveNote((choice) => {
      off?.();
      if (choice !== 'back') return;
      const now = useStore.getState();
      if (now.past[now.past.length - 1]?.id !== step) return;
      now.undo();
      notBefore.set(Date.now() + PUT_BACK_GAP_MS);
      say(ALIVE_TEXT.putBack);
    });
    // worked on since (or undone from the menu): the note has had its say, Undo goes on from there
    off = useStore.subscribe((s) => {
      if (s.project === card) return;
      off?.();
      close();
    });
  };
}

async function open(invited: boolean, stillWanted: () => boolean): Promise<Act | 'nothing' | null> {
  const project = useStore.getState().project;
  if (useRenderMode.getState().status.mode !== 'standard') return null;
  const plan = await import('./plan');
  const change = plan.planChange(project, Math.floor(Math.random() * 1e9));
  if (!invited && !change.to.size) return 'nothing';
  if (!plan.piecesOf(project).length) return 'nothing';
  const keep = keeper(change, plan.applyChange);
  if (prefersReducedMotion()) return { show: null, keep };
  // the card as it is, written down before anything happens to it (and kept as the earlier copy)
  await checkpoint('before the card comes alive', { keepAsEarlier: true });
  const same = (): boolean => stillWanted() && useStore.getState().project === project;
  const { openShow } = await import('./show');
  if (!same()) return null;
  const show = await openShow(project, change, same);
  if (!show) return null;
  useStore.getState().select([]);
  return { show, keep };
}

let door: Door | null = null;

export function installAlive(): () => void {
  let guard = false;
  let anchor: [number, number] | null = null;
  let pointer: [number, number] | null = null;
  let since = 0;
  const mine = createDoor({
    now: () => Date.now(),
    welcome: () => useAlive.getState().welcome,
    reducedMotion: prefersReducedMotion,
    busy,
    notBefore,
    open,
    onStage: (on) => {
      onStage.alive = on;
      anchor = null;
      since = Date.now();
      if (on) say(ALIVE_TEXT.waking);
      else if (useStore.getState().ui.status === ALIVE_TEXT.waking) say('Ready');
    },
  });
  door = mine;

  /**
   * While the lamp is out, what wakes it does nothing else: the Ctrl+S or Ctrl+P of somebody who has not seen their card
   * yet must not reach it, nor may a click move a piece.
   */
  const swallow = (e: Event): void => {
    const playing = mine.state() === 'playing' || mine.state() === 'settling';
    if (playing) guard = true;
    if (!guard) return;
    // (the rest of the press that woke it goes no further either)
    if (!playing && (e.type === 'pointerdown' || e.type === 'keydown')) return void (guard = false);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!playing && (e.type === 'click' || e.type === 'keyup')) guard = false;
  };
  const pressed = (e: Event): void => {
    swallow(e);
    mine.input();
  };
  const moved = (ev: Event): void => {
    const e = ev as PointerEvent;
    const was = pointer;
    pointer = [e.clientX, e.clientY];
    if (mine.state() !== 'playing') {
      if (!was || Math.hypot(e.clientX - was[0], e.clientY - was[1]) > 2) mine.input();
      return;
    }
    // a real move, not a mouse that trembles; called from the menu, the hand is still on it: more, and not at once
    anchor ??= pointer;
    const far = Math.hypot(e.clientX - anchor[0], e.clientY - anchor[1]);
    if (mine.invited() ? Date.now() - since > 1500 && far > 160 : far > 12) mine.input();
    else if (mine.invited() && Date.now() - since <= 1500) anchor = pointer;
  };

  const heard: [string, (e: Event) => void][] = [
    ['keydown', pressed],
    ['pointerdown', pressed],
    ['wheel', pressed],
    ['dragenter', pressed],
    ['keyup', swallow],
    ['pointerup', swallow],
    ['mousedown', swallow],
    ['mouseup', swallow],
    ['click', swallow],
    ['dblclick', swallow],
    ['auxclick', swallow],
    ['contextmenu', swallow],
    ['pointermove', moved],
    ['beforeprint', () => mine.abort()],
  ];
  const how = { capture: true, passive: false } as const;
  heard.forEach(([type, f]) => window.addEventListener(type, f, how));
  // something that was not the person changed things under the show (a job that finished, a box that opened): leave it
  const offStore = useStore.subscribe((s, was) => {
    if (mine.state() !== 'playing') return;
    if (s.project !== was.project || (s.ui.dialog && !was.ui.dialog) || (s.ui.busy && !was.ui.busy)) mine.abort();
  });
  const offChoice = useAlive.subscribe(() => mine.arm());
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  calm?.addEventListener?.('change', mine.arm);
  mine.arm();
  // for tests and for looking at it: __gluesdayAlive.callNow() in a DEV build
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gluesdayAlive = mine;

  return () => {
    heard.forEach(([type, f]) => window.removeEventListener(type, f, how));
    offStore();
    offChoice();
    calm?.removeEventListener?.('change', mine.arm);
    mine.dispose();
    if (door === mine) door = null;
  };
}

/** View > Card comes alive > Let it come alive now. */
export async function callAlive(): Promise<void> {
  if (useRenderMode.getState().status.mode !== 'standard') return say(ALIVE_TEXT.standard);
  if (!engine.getView().zoom) return;
  const r = await door?.callNow();
  if (r === 'busy') say(ALIVE_TEXT.busy);
  else if (r === 'nothing') say(ALIVE_TEXT.empty);
  else if (r === 'failed') say(ALIVE_TEXT.failed);
}
