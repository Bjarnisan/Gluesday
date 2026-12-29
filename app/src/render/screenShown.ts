/**
 * Are the page's first pictures on the screen? Until then no question about a drawing program is asked (glkit poll): each one is a
 * round trip to the graphics process, and in a new browser profile it waited 0.7 to 1.1 s there behind the first painting of the
 * page's own interface (the browser makes its own programs for that anew then), with the page standing still the whole time.
 *
 * The sign: the first contentful paint, then screen frames coming in time again (CALM_FRAMES gaps in a row under CALM_MS). At the latest
 * BOUND_MS after the page opened, so a hidden page, or one whose frames never come in time, still gets its programs.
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

let sign: (() => boolean) | null = null;

/** In a page: has the sign come? Anywhere else (a worker, the tests) there is nothing to wait for. */
export function screenShown(): boolean {
  if (sign) return sign();
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined' || typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('paint')) return true;
  sign = watchScreen({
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
  });
  return sign();
}
