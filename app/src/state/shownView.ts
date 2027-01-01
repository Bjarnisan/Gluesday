/**
 * The view of the picture that is on the screen now (NFR-189). The mat and the card are one picture from the graphics card, and it comes a
 * frame after the wheel turned, later when the chip is behind. What the page itself lays over that picture (scraps on the desk, outlines,
 * handmade sheets) takes its place from here, not from `ui.zoom` / `ui.panX`: those say where the view is going, and whatever follows them
 * slides over the mat until the picture catches up.
 *
 * The engine tells the view as it draws (Engine.drawing), so both are on the screen in the same frame. While it cannot draw (its programs
 * are being made, no graphics card) this is the view of the store.
 *
 * The same for where the pieces lie (`shownProject`): in a drag the outline and the handles go with the piece in the picture, not with the
 * pointer, which is a picture ahead of it.
 */
import { useSyncExternalStore } from 'react';
import type { Layer, Project } from '../model/types';
import { useStore } from './store';

export interface ShownView {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

/** No picture for this long (longer than the engine ever waits for the chip): the page's own layers go on without it. */
export const NO_PICTURE_MS = 1200;

const listeners = new Set<() => void>();
let shown: ShownView = { zoom: 1, panX: 0, panY: 0 };
let draws: (() => boolean) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const same = (a: ShownView, b: ShownView): boolean => a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY;
const take = ({ zoom, panX, panY }: ShownView): ShownView => (same(shown, { zoom, panX, panY }) ? shown : (shown = { zoom, panX, panY }));

export function shownView(): ShownView {
  return draws?.() ? shown : take(useStore.getState().ui);
}

/** Do the same pieces lie on both cards, only somewhere else, turned or larger? */
function onlyMoved(a: Project, b: Project): boolean {
  if (a.id !== b.id || a.canvas !== b.canvas || a.groups !== b.groups || a.opening !== b.opening || a.layers.length !== b.layers.length) return false;
  return b.layers.every((l, i) => {
    const o = a.layers[i];
    if (o === l) return true;
    const keys = new Set([...Object.keys(o), ...Object.keys(l)]) as Set<keyof Layer>;
    return o.id === l.id && [...keys].every((k) => k === 'transform' || k === 'cutScale' || o[k] === l[k]);
  });
}
/** The card in the picture on the screen, and what was last compared with it. */
let drawn: Project | null = null, held: { now: Project; drawn: Project; waits: boolean } | null = null;
/** The card as it lies in the picture. Only the places of its pieces wait for the picture: whatever else changed (a new piece, another cut) is said at once. */
export function shownProject(): Project {
  const now = useStore.getState().project;
  if (!drawn || drawn === now || !draws?.()) return now;
  if (held?.now !== now || held.drawn !== drawn) held = { now, drawn, waits: onlyMoved(drawn, now) };
  return held.waits ? drawn : now;
}

const caughtUp = (): boolean => same(shown, useStore.getState().ui) && (!drawn || shownProject() === useStore.getState().project);

/** `v` is being drawn now, of this card. */
export function viewDrawn(v: ShownView, of?: Project | null): void {
  const was = shown, before = shownProject();
  take(v);
  if (of) drawn = of;
  if (caughtUp()) clearTimeout(timer);
  if (shown !== was || shownProject() !== before) listeners.forEach((f) => f());
}

/** The engine was asked for a picture of the store's view and card. */
export function viewAsked(): void {
  clearTimeout(timer);
  if (!caughtUp()) timer = setTimeout(() => viewDrawn(useStore.getState().ui, useStore.getState().project), NO_PICTURE_MS);
}

/** The card view is there: `can` says whether pictures come. Returns the way out. */
export function followPictures(can: () => boolean): () => void {
  take(useStore.getState().ui);
  drawn = null;
  draws = can;
  return () => {
    clearTimeout(timer);
    if (draws === can) draws = drawn = null;
  };
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  const off = useStore.subscribe(f);
  return () => {
    listeners.delete(f);
    off();
  };
}

export const useShownView = (): ShownView => useSyncExternalStore(subscribe, shownView, shownView);
export const useShownProject = (): Project => useSyncExternalStore(subscribe, shownProject, shownProject);
