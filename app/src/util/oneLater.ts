/**
 * Something large that follows the card one picture later: what is shown is the value as it was, whole, until the picture with the change in
 * it has been painted; then the new one comes as a task of its own. In one picture with all the rest a key waited twice as long
 * (ui/panels/listLater.ts: many pieces at once in the list; desk/ui/DeskLayer.tsx: what falls on the desk).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { afterPaint } from './afterPaint';

/** Calls `fn` once it is time; returns how to call it off. The same function for the same wait, every time. */
export type Wait = (fn: () => void) => () => void;

/** The value to show now. `mayWait`: may this change come later (true: after the next picture; a Wait: when that says so)? `catchUp`: bring it at once. */
export function useOneLater<T>(now: T, mayWait: (was: T, now: T) => boolean | Wait): { value: T; catchUp: () => void } {
  const shown = useRef<{ value: T } | null>(null), waited = useRef(false);
  const [, come] = useState(0);
  const may = !waited.current && !!shown.current && mayWait(shown.current.value, now), late = may !== false, wait = may === true ? afterPaint : may;
  const value = late ? shown.current!.value : now;
  useLayoutEffect(() => {
    if (late) return;
    shown.current = { value };
    waited.current = false;
  });
  const bring = useRef(() => {});
  bring.current = () => {
    waited.current = true;
    come((n) => n + 1);
  };
  useLayoutEffect(() => (wait ? wait(() => bring.current()) : undefined), [wait]);
  return { value, catchUp: () => void (late && flushSync(bring.current)) };
}
