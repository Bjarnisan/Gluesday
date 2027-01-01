/**
 * Are the page's first pictures on the screen? Until then no question about a drawing program is asked (glkit poll): each one is a
 * round trip to the graphics process, and in a new browser profile it waited 0.7 to 1.1 s there behind the first painting of the
 * page's own interface (the browser makes its own programs for that anew then), with the page standing still the whole time.
 *
 * The sign: the first contentful paint, then screen frames coming in time again (CALM_FRAMES gaps in a row under CALM_MS). At the latest
 * BOUND_MS after the page opened, so a hidden page, or one whose frames never come in time, still gets its programs.
 *
 * Only once for a browser profile: when the page has been on the screen here before, the browser has its own programs for the interface
 * kept and paints it at once. Waiting for the sign there made the card come 0.4 s later (0.7 s -> 1.1 s): the frames of a starting page
 * are 60 to 80 ms apart for a while, and every program waited.
 */
// (six, not two: in one new-profile start in four the browser painted its interface once more right after a short calm, and a question
// asked then waited 0.25 s; six frames are 0.1 s)
export const CALM_MS = 50, CALM_FRAMES = 6, BOUND_MS = 4000;

export interface ScreenEnv {
  /** ms since the page opened */
  now(): number;
  /** the next screen frame (requestAnimationFrame) */
  frame(cb: (t: number) => void): void;
  /** once, when the first contentful paint is on the screen */
  firstPaint(cb: () => void): void;
  after(ms: number, cb: () => void): void;
}

/** Watches for the sign from now on; the answer says whether it has come. */
export function watchScreen(env: ScreenEnv): () => boolean {
  let shown = env.now() >= BOUND_MS, last = -1, calm = 0;
  if (shown) return () => true;
  const tick = (t: number): void => {
    if (shown) return;
    calm = last >= 0 && t - last < CALM_MS ? calm + 1 : 0;
    if (calm >= CALM_FRAMES) return void (shown = true);
    last = t;
    env.frame(tick);
  };
  env.firstPaint(() => env.frame(tick));
  env.after(BOUND_MS - env.now(), () => void (shown = true));
  return () => shown;
}

/** Was the page on the screen in this browser profile before? */
export interface ShownBefore {
  get(): boolean;
  set(): void;
}

/** The sign, or none at all where the page was shown before; marks it the first time it comes. */
export function signFor(env: ScreenEnv, before: ShownBefore): () => boolean {
  if (before.get()) return () => true;
  const shown = watchScreen(env);
  let marked = false;
  return () => {
    if (!shown()) return false;
    if (!marked) (marked = true), before.set();
    return true;
  };
}

const KEY = 'gluesday.screenShownBefore';
const before = ((): boolean => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // (no storage, or none at all: tests)
  }
})();
/** Was the page on the screen in this browser before this start? Then the browser has kept the drawing programs too, unless the program was updated since. */
export const shownBefore = (): boolean => before;
let sign: (() => boolean) | null = null;

/** In a page: has the sign come? Anywhere else (a worker, the tests) there is nothing to wait for. */
export function screenShown(): boolean {
  if (sign) return sign();
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined' || typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('paint')) return true;
  const store: ShownBefore = {
    get: shownBefore,
    set: () => {
      try {
        localStorage.setItem(KEY, '1');
      } catch {
        // (private window, storage full: the sign is waited for once more next time)
      }
    },
  };
  sign = signFor({
    now: () => performance.now(),
    frame: (cb) => void requestAnimationFrame(cb),
    firstPaint: (cb) => {
      const o = new PerformanceObserver((l) => {
        if (!l.getEntries().some((e) => e.name === 'first-contentful-paint')) return;
        o.disconnect();
        cb();
      });
      o.observe({ type: 'paint', buffered: true });
    },
    after: (ms, cb) => void setTimeout(cb, ms),
  }, store);
  return sign();
}

/**
 * Once the sign has come. For what opens a canvas behind the page: that waits in the graphics process for all the painting that is under way, in a new
 * browser up to seconds, and the page stands still with it. (By the clock: a page out of sight has no frames.)
 */
export function whenShown(then: () => void, shown: () => boolean = screenShown): () => void {
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  const look = (): void => {
    if (shown()) then();
    else timer = setTimeout(look, 30);
  };
  look();
  return () => clearTimeout(timer || undefined);
}
