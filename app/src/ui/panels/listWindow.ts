/**
 * Which rows of the Layers list are drawn whole. Of a card with 150 pieces the list shows four or five; the browser styled, laid out and
 * painted all of them, with their pictures and buttons, at every undo and every page turned to.
 *
 * Every row stays in the page. Far from sight it is one plain slip with its name and what a screen reader is told of it (FarRow in
 * treeCells.tsx), a stretch of them in one block. So searching in the page, the count and the place of a row, and the height of the list are
 * as with whole rows, and a list that is rolled faster than the page can follow shows names, never empty paper. (`content-visibility`, which
 * has the browser itself pass over what is out of sight, was tried: rows were empty for a picture when they came near, and screen readers
 * were told of ten rows of 156.)
 *
 * Whole are: the rows in sight with a few on either side, and those that something hangs on wherever they are (`pins`): the row the pick is
 * shown at with its neighbours (the list rolls there), the one that has the focus, is dragged or renamed.
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

/** A row and the gap under it, and the space above the first (layersTree.css, panels.css). */
export const ROW_PX = 53, ROW_GAP_PX = 3, LIST_TOP_PX = 2;
/** Whole rows beyond the edge of what is in sight. About one more list in either direction. */
export const MARGIN_ROWS = 4;
/** The span moves in steps of so many rows, so that not every row that passes the edge draws the list anew. */
const STEP = 2;
/** Before the list has been measured. */
const FIRST: Span = { from: 0, to: 13 };

/** Rows `from` to `to`, that one not included. */
export interface Span { from: number; to: number }

/** The rows to draw whole for what is in sight. */
export function spanOf(scrollTop: number, height: number): Span {
  const first = Math.floor((scrollTop - LIST_TOP_PX) / ROW_PX), last = Math.floor((scrollTop + height - LIST_TOP_PX) / ROW_PX);
  return { from: Math.max(0, Math.floor((first - MARGIN_ROWS) / STEP) * STEP), to: Math.ceil((last + 1 + MARGIN_ROWS) / STEP) * STEP };
}

/** One whole row, or a block of rows far from sight. */
export type ListPart = { whole: true; at: number } | { whole: false; key: string; from: number; to: number; fill: number };

/**
 * The list of `n` rows in its order: whole rows one by one, every stretch of others as one block. A block's key goes by where it stands
 * (above all whole rows, below them, between two), so a row stays in its block when others come and go, and a list that rolls changes the
 * blocks only at their edge.
 *
 * `fill`: how a row is cut goes by its place among its neighbours (surfaces.css, `:nth-child(3n)`), and a block is ONE neighbour in place of
 * many. So many empty elements beside it make up for that, and no row changes its cut when the list is rolled.
 */
export function partsOf(n: number, span: Span, pins: ReadonlySet<number>): ListPart[] {
  const out: ListPart[] = [];
  const whole = (i: number): boolean => (i >= span.from && i < span.to) || pins.has(i);
  let between = 0;
  for (let i = 0; i < n; ) {
    if (whole(i)) {
      out.push({ whole: true, at: i++ });
      continue;
    }
    const from = i;
    while (i < n && !whole(i)) i++;
    out.push({ whole: false, key: i === n ? 'below' : from === 0 ? 'above' : `between${between++}`, from, to: i, fill: (((i - from - 1) % 3) + 3) % 3 });
  }
  return out;
}

/**
 * The height of a block of `n` rows (the gap after it is the list's own). It must be exact: where the list jumps for
 * it, the span follows the jump, and the two go there and back without end.
 */
export const blockHeight = (n: number): number => n * ROW_PX - ROW_GAP_PX;

/** Follows the list as it is rolled and sized. `look`: at once, after the list was rolled by the program. */
export function useListWindow(list: RefObject<HTMLElement | null>, there: boolean): { span: Span; look(): void; onScroll(): void } {
  const [span, setSpan] = useState(FIRST);
  const now = useRef(span);
  const look = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const s = spanOf(el.scrollTop, el.clientHeight);
    if (s.from !== now.current.from || s.to !== now.current.to) setSpan((now.current = s));
  }, [list]);
  // (in the same picture as the rolling: later, and names would be seen without need)
  const onScroll = useCallback(() => flushSync(look), [look]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [list, look, there]);
  return { span, look, onScroll };
}
