/**
 * The mark that the arrow keys move over the photo on the cutting mat, for whoever points without a mouse: where it goes, how far the mat moves
 * along so that it stays in view, and what is said of it. Pure; MatCanvas.tsx draws it and does with Enter what a click there would do.
 */
import type { Pt } from '../../../ai/maskOps';

/** One press of an arrow key, and with Shift, px on screen: zoomed in the mark goes as much finer over the photo. */
export const STEP_PX = 8, LEAP_PX = 48;
const WAYS: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Where the mark goes (photo px, `W` x `H` of them, `zoom` px on screen each); null: not one of its keys. It stays on the photo. */
export function moveMark([x, y]: Pt, key: string, leap: boolean, zoom: number, W: number, H: number): Pt | null {
  const way = WAYS[key];
  if (!way) return null;
  const by = (leap ? LEAP_PX : STEP_PX) / zoom;
  return [Math.min(W - 1, Math.max(0, x + way[0] * by)), Math.min(H - 1, Math.max(0, y + way[1] * by))];
}

/** Room between the mark and what lies over the mat, px on screen. */
const CLEAR_PX = 28;
/** How far the mat is moved so that a spot at `at` of `size` px is clear of what lies over it (`lo`, `hi`: px from either end). */
export const bringIn = (at: number, size: number, lo: number, hi: number): number => {
  const from = lo + CLEAR_PX, to = Math.max(from, size - hi - CLEAR_PX);
  return at < from ? from - at : at > to ? to - at : 0;
};

/** What is said where it has come to rest. */
export const placeOf = ([x, y]: Pt, W: number, H: number, selected: boolean): string =>
  `${Math.round((100 * x) / W)} percent from the left, ${Math.round((100 * y) / H)} percent from the top, ${selected ? 'selected' : 'not selected'}`;
