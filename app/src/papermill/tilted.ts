/** Handmade paper in the tilted view: which sheet is seen at a place on screen, and the menu of the one that was clicked. */
import { create } from 'zustand';
import { sheetUnder, type Lying } from '../desk/top';
import { useStore } from '../state/store';
import { eyeNow, seenNow } from '../ui/pages/card3d/cardView';
import { hides, tableUnder } from '../ui/pages/card3d/project';

export const useTiltPick = create<{ menu: { id: string; x: number; y: number } | null }>(() => ({ menu: null }));

/** The sheets as the renderer was given them (desk/ui/useTiltedDesk.ts): what is picked is what is seen. */
let laid: readonly Lying[] = [];
export const setLaid = (list: readonly Lying[]): void => void (laid = list);

/** The point of the desk (card mm, y down) seen at x, y (CSS px in the viewport `el`); null: none, or the card is in front of it. */
export function deskSeenAt(x: number, y: number, el: { clientWidth: number; clientHeight: number }): [number, number] | null {
  const eye = eyeNow(useStore.getState().project, el.clientWidth, el.clientHeight), posed = seenNow();
  const hit = eye && tableUnder(eye, x, y);
  if (!hit || posed?.card.some((m) => hides(m, hit.from, hit.at))) return null;
  const [dx, dy] = posed?.desk ?? [0, 0];
  return [hit.at[0] - dx, dy - hit.at[1]];
}

export function sheetSeenAt(x: number, y: number, el: { clientWidth: number; clientHeight: number }): string | null {
  const at = laid.length ? deskSeenAt(x, y, el) : null;
  return at && sheetUnder(laid, at);
}
