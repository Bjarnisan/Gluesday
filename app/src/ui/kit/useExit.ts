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

// ---------------------------------------------------------------------------
// Store-list-driven overlays (UI-31): the owner removes an entry at once; the host keeps an "exiting" copy for EXIT_MS.
// ---------------------------------------------------------------------------

/** One entry of a list rendered through `useExitList`: `closing` is true while a removed entry plays its exit. */
export interface ExitListItem<T> {
  item: T;
  closing: boolean;
}

/** A removed entry kept for its exit, with the place it had in the list. */
export interface ExitGhost<T> {
  item: T;
  index: number;
}

type Key = string | number;

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
}

/**
 * The exiting copies after the list went from `prev` to `items`: entries that were in `prev` but are gone now (and are not
 * already exiting) start exiting; an entry that came back stops. `immediate` (reduced motion) keeps none.
 */
export function nextExiting<T>(prev: readonly T[], items: readonly T[], ghosts: readonly ExitGhost<T>[], keyOf: (t: T) => Key, immediate: boolean): ExitGhost<T>[] {
  if (immediate) return [];
  const live = new Set(items.map(keyOf));
  const out = ghosts.filter((g) => !live.has(keyOf(g.item)));
  const have = new Set(out.map((g) => keyOf(g.item)));
  prev.forEach((item, index) => {
    const k = keyOf(item);
    if (!live.has(k) && !have.has(k)) {
      have.add(k);
      out.push({ item, index });
    }
  });
  return out;
}

/** The live items in order (closing false) with each exiting copy put back where it was (closing true). */
export function mergeExiting<T>(items: readonly T[], ghosts: readonly ExitGhost<T>[]): ExitListItem<T>[] {
  const out: ExitListItem<T>[] = items.map((item) => ({ item, closing: false }));
  [...ghosts]
    .sort((a, b) => a.index - b.index)
    .forEach((g) => out.splice(Math.min(g.index, out.length), 0, { item: g.item, closing: true }));
  return out;
}

/**
 * For a list a store owns (confirm / prompt / restore notes, toasts, crash notes): returns the items to render, each with a
 * `closing` flag. An entry removed from `items` stays in the result with closing=true for `ms` (the host marks it inert and
 * plays the exit), then drops. Reduced motion: dropped at once. `items` should keep its identity while nothing changed.
 */
export function useExitList<T>(items: readonly T[], keyOf: (t: T) => Key, ms: number = EXIT_MS): ExitListItem<T>[] {
  const [prev, setPrev] = useState<readonly T[]>(items);
  const [ghosts, setGhosts] = useState<ExitGhost<T>[]>([]);
  const keyRef = useRef(keyOf);
  keyRef.current = keyOf;
  const timers = useRef(new Map<Key, () => void>());
  let shown = ghosts;
  if (!sameItems(prev, items)) {
    // derived during render (no flash frame in which the removed entry is unmounted and remounted)
    shown = nextExiting(prev, items, ghosts, keyOf, ms <= 0 || prefersReducedMotion());
    setPrev(items);
    setGhosts(shown);
  }
  useEffect(() => {
    const k = keyRef.current;
    const live = new Set(ghosts.map((g) => k(g.item)));
    for (const [key, cancel] of timers.current) {
      if (!live.has(key)) {
        cancel();
        timers.current.delete(key);
      }
    }
    // (what left together goes together: one timer, so the list is drawn once more at the end and not once for each of them)
    const fresh = [...live].filter((key) => !timers.current.has(key));
    if (!fresh.length) return;
    const leaving = new Set<Key>(fresh);
    const stop = scheduleExit(ms, () => {
      leaving.forEach((key) => timers.current.delete(key));
      setGhosts((cur) => cur.filter((g) => !leaving.has(keyRef.current(g.item))));
    });
    for (const key of fresh)
      timers.current.set(key, () => {
        leaving.delete(key); // (it came back)
        if (!leaving.size) stop();
      });
  }, [ghosts, ms]);
  useEffect(
    () => () => {
      for (const cancel of timers.current.values()) cancel();
      timers.current.clear();
    },
    [],
  );
  return mergeExiting(items, shown);
}
