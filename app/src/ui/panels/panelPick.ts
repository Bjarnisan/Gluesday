/**
 * What the properties on the right are about. Making them for another piece takes many times as long as drawing the outline round it,
 * so a pick shows its outline first, and the properties follow one frame later.
 *
 * Until then they still show the piece before, whole and as it was. Nobody can work on that one by mistake: as soon as the pointer, a
 * key or the focus gets there, they catch up first (`onEvent`). A piece that is no longer on the card is never waited with.
 *
 * While a hand holds something on the card (`handOnCard`) they wait until it rests or lets go: the browser paints the page on the same
 * thread that shows the card's pictures, so a panel painted at the press and at every move holds up the drag itself. The mark in the
 * list of pieces waits with them (`useListPick`); else it comes at once.
 *
 * So with a hand in the panel itself: a key in the text of a lettering piece and every step of a knob changed the card and then had all of
 * the panel made anew in the same breath, a swatch for each letter with it. On a slow computer that took longer than the time to the next
 * key, and nothing else got its turn, not even the letters on the card, until the hand rested. Now the card has the change at once, the field
 * or the knob shows it itself (ui/kit/ownValue.ts), and the rest of the panel comes after the picture, for what is there by then.
 */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { ID, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { afterPaint } from '../../util/afterPaint';
import { setBehind, tellingControl } from '../kit/ownValue';
import { useToolPrefs } from './toolPrefs';

export interface PanelView {
  project: Project;
  selection: ID[];
}

const latest = (): PanelView => {
  const { project, selection } = useStore.getState();
  return { project, selection };
};
let view = latest();
/** Calls off the wait, while the panel is behind. */
let wait: (() => void) | null = null;
/** A hand holds something on the card. */
let held = false;
/** A hand that has changed nothing for so long rests (ms). */
const REST_MS = 200;
const listeners = new Set<() => void>();
/** The field or knob in the panel that the panel is behind for. */
let own: Element | null = null;
setBehind(() => own !== null);

/** Those that only wait under a hand. */
const listListeners = new Set<() => void>();

const tellAll = (): void => {
  listeners.forEach((tell) => tell());
  listListeners.forEach((tell) => tell());
};
function show(): void {
  view = latest();
  tellAll();
}

/**
 * What the panel took the last time it followed a hand in it, its picture too, and when that was done. After a key or a click Chrome holds every
 * other task of the page back for 50 ms; on a slow computer a few milliseconds are then left until the next key, and the first in line gets
 * them: that was the panel, and the letters that came back cut waited behind it until the hand rested. So where it takes long it is the panel
 * that waits for the hand to rest, or for a good while. Where it is quick it follows picture by picture.
 */
let took = 0, done = -Infinity;
const LONG_MS = 40, SHARE = 8;
/** Follows a hand in the panel; told again at each of its changes. */
function followOwn(): void {
  const begin = (): void => {
    const from = performance.now();
    catchUpPanel();
    afterPaint(() => ((done = performance.now()), (took = done - from)));
  };
  if (took < LONG_MS) return void (wait ??= afterPaint(begin));
  wait?.();
  let off = (): void => {};
  const timer = setTimeout(() => (off = whenNothingWaits(begin)), Math.max(0, Math.min(REST_MS, done + SHARE * took - performance.now())));
  wait = () => (clearTimeout(timer), off());
}
/** In a task behind all others of the page, but within a second; where there is no such thing, now. Returns how to call it off. */
function whenNothingWaits(fn: () => void): () => void {
  const post = (globalThis as { scheduler?: { postTask?(fn: () => void, o: { priority: string; signal: AbortSignal }): Promise<unknown> } }).scheduler?.postTask;
  if (!post) return fn(), () => {};
  const stop = new AbortController(), timer = setTimeout(() => go(), 1000);
  const go = (): void => {
    if (stop.signal.aborted) return;
    clearTimeout(timer);
    stop.abort();
    fn();
  };
  post.call((globalThis as { scheduler?: unknown }).scheduler, go, { priority: 'background', signal: stop.signal }).catch(() => {});
  return () => (clearTimeout(timer), stop.abort());
}

/** Follows after the next frame; under a hand on the card once that rests. */
function follow(): void {
  if (own && !held) return followOwn();
  wait?.();
  if (!held) return void (wait = afterPaint(catchUpPanel));
  const timer = setTimeout(catchUpPanel, REST_MS);
  wait = () => clearTimeout(timer);
}

/** Shows what is picked now, if the panel is behind. */
export function catchUpPanel(): void {
  if (!wait) return;
  wait();
  wait = own = null;
  listen(false);
  show();
}

useStore.subscribe((s) => {
  if (s.project === view.project && s.selection === view.selection) return catchUpPanel(); // (picked back before the panel had followed)
  if (s.selection === view.selection && !wait && !held) {
    const by = tellingControl();
    if (!by?.closest?.('.rp-props') || !listeners.size) return show();
    own = by;
  }
  if (!listeners.size || view.selection.some((id) => !s.project.layers.some((l) => l.id === id))) return wait ? catchUpPanel() : show();
  if (wait && !held && !own) return;
  if (!wait) listen(true);
  follow();
});

/** (written out: some versions of Node, which the tests run in, take nothing away again when told `true`; to a browser it is the same) */
const CAPTURE = { capture: true } as const;
const LET_GO = ['pointerup', 'pointercancel', 'blur'] as const;

function letGo(): void {
  held = false;
  for (const type of LET_GO) window.removeEventListener(type, letGo, CAPTURE);
  if (wait) follow();
}

/** A press on the card, told before it does anything: until the hand lets go (wherever that is) the properties wait for it to rest. */
export function handOnCard(): void {
  if (held || typeof window === 'undefined') return;
  held = true;
  for (const type of LET_GO) window.addEventListener(type, letGo, CAPTURE);
}
// the text box is asked for by a number that goes up: the panel that hears it must be that of the piece picked
useToolPrefs.subscribe((s, was) => {
  if (s.focusTextReq !== was.focusTextReq) catchUpPanel();
});

const warmed = new Set<string>();
/**
 * Makes the properties of one kind of piece once and takes them away again in the same task (nothing is painted between), so that the
 * first click on such a piece does not wait for everything that is only slow the first time. Only while nothing is picked. False: there
 * is nothing left to make ready.
 */
export function warmPanel(): boolean {
  const { project, selection } = useStore.getState();
  const next = [...project.layers].reverse().find((l) => (l.kind === 'image' || l.kind === 'shape' || l.kind === 'text') && !warmed.has(l.kind));
  if (!next || selection.length || wait || !listeners.size) return false;
  warmed.add(next.kind);
  view = { project, selection: [next.id] };
  flushSync(tellAll);
  flushSync(show);
  return true;
}

// (not pointerover: the browser sends one by itself when something closes under a hand that lies still)
const EVENTS = ['pointermove', 'pointerdown', 'mousedown', 'keydown', 'focusin', 'wheel'] as const;

function listen(on: boolean): void {
  if (typeof window === 'undefined') return;
  for (const type of EVENTS) {
    if (on) window.addEventListener(type, onEvent, CAPTURE);
    else window.removeEventListener(type, onEvent, CAPTURE);
  }
}

/** What the panel is about: one piece, several, or none. */
const about = (selection: ID[]): string => (selection.length === 1 ? selection[0] : selection.length ? 'several' : '');

function onEvent(e: Event): void {
  const at = e.target as Element | null;
  // (Tab from anywhere: it may lead into the panel)
  const tab = e.type === 'keydown' && (e as KeyboardEvent).key === 'Tab';
  if (!tab && !at?.closest?.('.rp-props')) return;
  // (the hand goes on with the very field or knob it is waiting for: that one is not behind)
  if (own && at === own && !tab) return;
  const was = about(view.selection);
  flushSync(catchUpPanel);
  // (much of the panel stays for the next piece, but what was done to it was done with the piece before in sight)
  if (at?.isConnected && (about(view.selection) === was || !at.closest('.pp'))) return;
  // what it was meant for went with the piece before: nothing may happen to that one. A key goes where the keyboard is now
  e.stopImmediatePropagation();
  if (e.type !== 'keydown') return;
  if (!(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', e as KeyboardEvent))) e.preventDefault();
}

/** Tells when the properties are to be made anew (and with that they are shown somewhere). */
export function onPanelView(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const panelView = (): PanelView => view;

/** The pieces marked in the list. */
export const listPick = (): ID[] => (held && wait ? view.selection : useStore.getState().selection);
function onListPick(fn: () => void): () => void {
  listListeners.add(fn);
  const off = useStore.subscribe(fn);
  return () => {
    listListeners.delete(fn);
    off();
  };
}
export const useListPick = (): ID[] => useSyncExternalStore(onListPick, listPick, listPick);

export const usePanelView = (): PanelView => useSyncExternalStore(onPanelView, panelView, panelView);
