/** Handmade paper in the tilted view: which sheet is seen at a place on screen, and the menu of the one that was clicked. */
import { create } from 'zustand';
import { sheetUnder, type Lying } from '../desk/top';
import { useRenderMode } from '../state/renderMode';
import { useStore } from '../state/store';
import { seenNow } from '../ui/pages/card3d/cardView';
import { hides, tableUnder, type Eye } from '../ui/pages/card3d/project';
import { getPaperType } from '../model/papers';

export const useTiltPick = create<{ menu: { id: string; x: number; y: number } | null }>(() => ({ menu: null }));

/** The sheets as the renderer was given them (desk/ui/useTiltedDesk.ts): what is picked is what is seen. */
let laid: readonly Lying[] = [];
export const setLaid = (list: readonly Lying[]): void => void (laid = list);

/** The point of the desk (card mm, y down) seen at x, y (CSS px in the viewport `el`); null: none, or the card is in front of it. */
export function deskSeenAt(x: number, y: number, el: { clientWidth: number; clientHeight: number }): [number, number] | null {
  const { orbit } = useRenderMode.getState();
  if (!orbit) return null;
  const { canvas, background } = useStore.getState().project, posed = seenNow();
  const mm = 25.4 / canvas.dpi, widthMm = canvas.widthPx * mm, heightMm = canvas.heightPx * mm;
  const paper = background.paper, thick = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm;
  const eye: Eye = { target: posed?.target ?? [widthMm / 2, -heightMm / 2, thick], widthMm: posed?.widthMm ?? widthMm, heightMm: posed?.heightMm ?? heightMm, orbit, viewW: el.clientWidth, viewH: el.clientHeight };
  const hit = tableUnder(eye, x, y);
  if (!hit || posed?.card.some((m) => hides(m, hit.from, hit.at))) return null;
  const [dx, dy] = posed?.desk ?? [0, 0];
  return [hit.at[0] - dx, dy - hit.at[1]];
}

export function sheetSeenAt(x: number, y: number, el: { clientWidth: number; clientHeight: number }): string | null {
  const at = laid.length ? deskSeenAt(x, y, el) : null;
  return at && sheetUnder(laid, at);
}
