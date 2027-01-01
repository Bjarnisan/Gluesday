/**
 * Many pieces that arrive at once (a paste) come into the list one picture after they are on the card (util/oneLater.ts). Their rows are the
 * largest part of what the browser lays out and paints then. What the list shows till then is the whole list as it was, its marks too, never
 * half of each.
 */
import type { ID } from '../../model/types';
import { useOneLater } from '../../util/oneLater';
import type { ListView } from './listView';

/** From this many new pieces on. Fewer are there at once. */
export const MANY_ROWS = 8;

/** Did many pieces join the ones that were there? (Another page or another card is no such thing: nothing of the old list may stay.) */
export function manyJoined(was: ListView, now: ListView): boolean {
  const more = now.layers.length - was.layers.length;
  if (more < MANY_ROWS) return false;
  const ids = new Set(now.layers.map((l) => l.id));
  return was.layers.length > 0 && was.layers.every((l) => ids.has(l.id));
}

/** The list and its picks as they are to be shown now; `catchUp`: at once, for a key that goes to a row that is not there yet. */
export function useListLater(view: ListView, selection: ID[]): { view: ListView; selection: ID[]; catchUp: () => void } {
  const { value, catchUp } = useOneLater({ view, selection }, (was, now) => was.view !== now.view && manyJoined(was.view, now.view));
  return { ...value, catchUp };
}
