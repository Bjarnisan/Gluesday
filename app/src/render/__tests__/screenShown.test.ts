// The sign that the page's first pictures are on the screen (screenShown.ts): no question about a drawing program before it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOUND_MS, CALM_FRAMES, CALM_MS, signFor, watchScreen, whenShown, type ScreenEnv } from '../screenShown';

/** A page whose clock, frames, first paint and timers the test moves. */
function page(start = 100) {
  let now = start, frames: ((t: number) => void)[] = [], painted: (() => void) | null = null;
  const timers: [number, () => void][] = [];
  const env: ScreenEnv = {
    now: () => now,
    frame: (cb) => void frames.push(cb),
    firstPaint: (cb) => void (painted = cb),
    after: (ms, cb) => void timers.push([now + ms, cb]),
  };
  const to = (t: number): void => {
    now = t;
    for (const [at, cb] of timers.splice(0)) (at <= now ? cb() : timers.push([at, cb]));
  };
  /** A screen frame `gap` ms after the clock. */
  const frame = (gap: number): void => {
    to(now + gap);
    const f = frames;
    frames = [];
    for (const cb of f) cb(now);
  };
  return { env, to, frame, paint: () => painted?.(), waiting: () => frames.length };
}

describe('the page\'s first pictures are on the screen', () => {
  it('not before the first contentful paint, however many frames come', () => {
    const p = page(), shown = watchScreen(p.env);
    for (let i = 0; i < 20; i++) p.frame(16);
    expect(p.waiting()).toBe(0); // (frames are only watched from the paint on)
    expect(shown()).toBe(false);
  });

  it('after the paint: once CALM_FRAMES gaps in a row are short, and a long one starts the count again', () => {
    const p = page(), shown = watchScreen(p.env);
    p.paint();
    p.frame(16); // (the first frame: no gap yet)
    for (let i = 1; i < CALM_FRAMES; i++) p.frame(16);
    expect(shown()).toBe(false);
    p.frame(CALM_MS + 250); // (the browser painting its own interface once more, as it did in one start in four)
    for (let i = 1; i < CALM_FRAMES; i++) p.frame(16);
    expect(shown()).toBe(false);
    p.frame(CALM_MS - 1);
    expect(shown()).toBe(true);
    expect(p.waiting()).toBe(0); // (and no more frames are asked for)
  });

  it('at the latest BOUND_MS after the page opened: a hidden page has no frames and no paint', () => {
    const p = page(300), shown = watchScreen(p.env);
    p.to(BOUND_MS - 1);
    expect(shown()).toBe(false);
    p.to(BOUND_MS);
    expect(shown()).toBe(true);
  });

  it('asked for the first time after the bound: shown at once', () => {
    const p = page(BOUND_MS + 5);
    expect(watchScreen(p.env)()).toBe(true);
  });
});

describe('only the first time in a browser profile', () => {
  it('shown here before: no wait, no frame watched', () => {
    const p = page();
    let marks = 0;
    const shown = signFor(p.env, { get: () => true, set: () => void marks++ });
    expect(shown()).toBe(true);
    p.paint();
    expect(p.waiting()).toBe(0);
    expect(marks).toBe(0);
  });
  it('never shown here: waits for the sign, and marks it once when it comes', () => {
    const p = page();
    let before = false, marks = 0;
    const shown = signFor(p.env, { get: () => before, set: () => void ((before = true), marks++) });
    p.paint();
    for (let i = 0; i <= CALM_FRAMES; i++) {
      expect(shown()).toBe(false);
      p.frame(16);
    }
    expect([shown(), shown(), marks, before]).toEqual([true, true, 1, true]);
  });
});

describe('what opens a canvas behind the page waits for the sign', () => {
  afterEach(() => void vi.useRealTimers());

  it('however long that takes, and runs once', () => {
    vi.useFakeTimers();
    let shown = false;
    const then = vi.fn();
    whenShown(then, () => shown);
    vi.advanceTimersByTime(3000);
    expect(then).not.toHaveBeenCalled();
    shown = true;
    vi.advanceTimersByTime(3000);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('at once where it has come, and not at all when called off', () => {
    vi.useFakeTimers();
    const now = vi.fn(), off = vi.fn();
    let shown = true;
    whenShown(now, () => shown);
    expect(now).toHaveBeenCalledTimes(1);
    shown = false;
    whenShown(off, () => shown)();
    shown = true;
    vi.advanceTimersByTime(3000);
    expect(off).not.toHaveBeenCalled();
  });
});
