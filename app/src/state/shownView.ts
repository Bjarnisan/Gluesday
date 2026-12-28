/**
 * The view of the picture that is on the screen now (NFR-189). The mat and the card are one picture from the graphics card, and it comes a
 * frame after the wheel turned, later when the chip is behind. What the page itself lays over that picture (scraps on the desk, outlines,
 * handmade sheets) takes its place from here, not from `ui.zoom` / `ui.panX`: those say where the view is going, and whatever follows them
 * slides over the mat until the picture catches up.
 *
 * The engine tells the view as it draws (Engine.drawing), so both are on the screen in the same frame. While it cannot draw (its programs
 * are being made, no graphics card) this is the view of the store.
 */
import { useSyncExternalStore } from 'react';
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

/** `v` is being drawn now. */
export function viewDrawn(v: ShownView): void {
  const was = shown;
  take(v);
  if (same(shown, useStore.getState().ui)) clearTimeout(timer);
  if (shown !== was) listeners.forEach((f) => f());
}

/** The engine was asked for a picture of the store's view. */
export function viewAsked(): void {
  clearTimeout(timer);
  if (!same(shown, useStore.getState().ui)) timer = setTimeout(() => viewDrawn(useStore.getState().ui), NO_PICTURE_MS);
}

/** The card view is there: `can` says whether pictures come. Returns the way out. */
export function followPictures(can: () => boolean): () => void {
  take(useStore.getState().ui);
  draws = can;
  return () => {
    clearTimeout(timer);
    if (draws === can) draws = null;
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
