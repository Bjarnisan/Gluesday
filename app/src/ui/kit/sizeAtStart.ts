/**
 * The sheets of paper of the page's first picture are measured all together, when the browser has laid out the page, and not one by one while React puts it together.
 *
 * Asked for its size in the middle of that, the first sheet made the browser work out the style and the place of everything on the page (45 ms), and as the sheets then
 * are drawn to their size, React began a second time and did in one go what otherwise waits its turn: one stop of 0.17 to 0.19 s at every start. The browser lays the page
 * out a moment later anyway. It tells the sheets their size then, before it paints: nothing is seen without its paper.
 *
 * Only for what is on the page from the beginning (main.tsx says when it begins). A sheet that comes later measures itself at once, as ever.
 */
import { flushSync } from 'react-dom';

let waiting: Map<Element, () => void> | null = null;
let watch: ResizeObserver | null = null;

/** The page is about to be put together for the first time. */
export function beginPage(): void {
  if (typeof ResizeObserver === 'undefined') return;
  waiting = new Map();
  watch = new ResizeObserver(() => tell());
}

/** Right behind the turn in which React puts the page together (main.tsx): laying out the page and painting it are two turns then. Where the browser paints first, it tells. */
export function soonAfter(turns = 3): void {
  setTimeout(() => (waiting && !waiting.size && turns ? soonAfter(turns - 1) : tell()), 0); // (React takes its turn one or two after it was asked)
}

function tell(): void {
  const all = waiting;
  waiting = null;
  watch?.disconnect();
  watch = null;
  if (all?.size) flushSync(() => all.forEach((measure) => measure()));
}

/** Will `measure` be called before the first picture? If not it is for the caller to do now. */
export function atPageStart(el: Element, measure: () => void): boolean {
  if (!waiting || !watch) return false;
  waiting.set(el, measure);
  watch.observe(el);
  return true;
}
/** Is the page being put together for the first time, and has no measures yet? */
export const notLaidOut = (): boolean => !!waiting;
/** The sheet is gone again. */
export const notAnyMore = (el: Element): void => void waiting?.delete(el);
