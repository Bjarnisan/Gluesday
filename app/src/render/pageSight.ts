/**
 * Does somebody see this page, and is it still there? Drawing programs that nobody waits for are made only while it is in sight, and none
 * at all once it is going away: the browser lets go of a page only when the graphics process is through with what it was handed.
 * A page can come back from the back/forward cache (pageshow): then it goes on where it stopped.
 */
/** From the wish to leave (`beforeunload`) to `pagehide` it is some ms; if the page is still there after this, it stays. */
export const LEAVING_MS = 2000;

let gone = false;
let leavingUntil = -Infinity;
const back = new Set<() => void>();

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('beforeunload', () => void (leavingUntil = performance.now() + LEAVING_MS));
  window.addEventListener('pagehide', () => void (gone = true));
  window.addEventListener('pageshow', () => {
    gone = false;
    leavingUntil = -Infinity;
    const all = [...back];
    back.clear();
    all.forEach((f) => f());
  });
}

/** The page has been left (pagehide). */
export const pageGone = (): boolean => gone;

/** The page is about to be left. Drawing in software, one more picture would hold it for as long as that takes (Engine.requestRender). */
export const pageLeaving = (): boolean => gone || performance.now() < leavingUntil;

/** The page is there and in sight. Where there is no page (a worker, the tests): yes. */
export const inSight = (): boolean => !pageLeaving() && (typeof document === 'undefined' || document.visibilityState !== 'hidden');

/** Calls `f` now, or when the page has come back. */
export function whileThere(f: () => void): void {
  if (gone) back.add(f);
  else f();
}
