/**
 * A knob in the properties of a piece is being pulled (UI-136). As long as it is, the box with the handles round the piece is away, as it
 * is while the piece itself is dragged (ui/viewport/Overlay.tsx): nothing lies over the edge that changes, and the box need not be drawn
 * at every step, which was most of what the page itself did for one. It comes back when the hand lets go, wherever that is.
 * Only from the second step on: a click on the strip is one step, and the box would only blink. Keys pull nothing.
 */
import { useSyncExternalStore } from 'react';

let steps = -1, pulled = false;
const listeners = new Set<() => void>();
/** (written out, as in ui/panels/panelPick.ts) */
const CAPTURE = { capture: true } as const;
const LET_GO = ['pointerup', 'pointercancel', 'blur'] as const;

function say(now: boolean): void {
  if (pulled === now) return;
  pulled = now;
  listeners.forEach((tell) => tell());
}
function letGo(): void {
  steps = -1;
  for (const type of LET_GO) window.removeEventListener(type, letGo, CAPTURE);
  say(false);
}

/** A press on a knob. */
export function gripped(knob: Element): void {
  if (!knob.closest('.rp-props')) return;
  if (steps < 0) for (const type of LET_GO) window.addEventListener(type, letGo, CAPTURE);
  steps = 0;
}
/** The knob went a step. */
export function stepped(): void {
  if (steps >= 0 && ++steps > 1) say(true);
}

export const isPulled = (): boolean => pulled;
function on(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const usePulled = (): boolean => useSyncExternalStore(on, isPulled, isPulled);
