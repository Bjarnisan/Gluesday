/**
 * A control under the hand shows what the hand did at once, also where the panel it stands in comes a picture later (ui/panels/panelPick.ts):
 * a text that is typed, a knob that is pulled. Until the panel has followed, its own value counts; then again the one it is given, and with
 * it what became of the hand's (held to a limit, or refused). Anywhere else nothing comes later, and this changes nothing.
 */
import { useState } from 'react';

let behind = (): boolean => false, telling: Element | null = null;
/** Who knows whether the panel is behind. */
export const setBehind = (fn: () => boolean): void => void (behind = fn);
/** The control that is passing on what a hand did to it, right now. */
export const tellingControl = (): Element | null => telling;

/** Passes on what a hand did to the control `el`. */
export function asTold(el: Element | null, tell: () => void): void {
  telling = el;
  try {
    tell();
  } finally {
    telling = null;
  }
}

/** The value to show, and how to pass on what the hand did to the control: `tell(value, its element, who is told)`. */
export function useOwnValue<T>(given: T): [T, (v: T, el: EventTarget | null, told: (v: T) => void) => void] {
  const [own, setOwn] = useState<{ v: T; was: T } | null>(null);
  const counts = own !== null && Object.is(own.was, given) && behind();
  const tell = (v: T, el: EventTarget | null, told: (v: T) => void): void => {
    setOwn({ v, was: given });
    asTold(el as Element | null, () => told(v));
  };
  return [counts ? own.v : given, tell];
}
