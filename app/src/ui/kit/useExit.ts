/**
 * Exit animation support (UI-31, UI-33). `useExit(open, ms)` keeps a node mounted for `ms` after `open` turns false so a CSS exit
 * animation can play; while it plays `closing` is true (the node gets data-state='closing' and is made inert). Re-opening during the
 * exit cancels it (the node simply stays mounted and `closing` goes false). Reduced motion = no wait.
 * `scheduleExit` is the timer logic alone, so it can be unit-tested with fake timers and no DOM.
 */
import { useEffect, useRef, useState } from 'react';

/** Exit length in ms: equals `--pk-motion-out` in kit.css (checked in exit.test.ts). */
export const EXIT_MS = 140;

/** True when the user asked for less motion. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Run `done` after `ms` (at once when ms <= 0). Returns a cancel function. */
export function scheduleExit(ms: number, done: () => void): () => void {
  if (ms <= 0) {
    done();
    return () => undefined;
  }
  const t = setTimeout(done, ms);
  return () => clearTimeout(t);
}

/** Mark an element as closing: inert, hidden from assistive tech, not clickable. Pass false to undo (re-open). */
export function setClosing(el: HTMLElement | null, closing: boolean): void {
  if (!el) return;
  if (closing) {
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('data-state', 'closing');
  } else {
    el.removeAttribute('inert');
    el.removeAttribute('aria-hidden');
    el.setAttribute('data-state', 'open');
  }
}

export function useExit(open: boolean, ms: number = EXIT_MS): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => {
    cancel.current?.();
    cancel.current = null;
    if (open) {
      setMounted(true);
      return;
    }
    cancel.current = scheduleExit(prefersReducedMotion() ? 0 : ms, () => setMounted(false));
    return () => {
      cancel.current?.();
      cancel.current = null;
    };
  }, [open, ms]);
  return { mounted: mounted || open, closing: mounted && !open };
}
