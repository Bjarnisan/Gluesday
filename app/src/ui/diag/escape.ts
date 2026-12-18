/**
 * Esc for the crash notes and the log viewer: the topmost one answers it first, in the window's
 * capture phase, so the app's own Esc handling (deselecting pieces, which also marks the key as
 * handled) can't swallow it. A prompt / confirm of the project overlays (above our notes) still
 * gets its Esc.
 */
import { useEffect, useRef } from 'react';

/** Returns true when it handled the key. */
export type EscapeHandler = () => boolean;

const stack: EscapeHandler[] = [];
let installed = false;

function onEscapeCapture(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.defaultPrevented || !stack.length) return;
  if (document.querySelector('#project-overlays .pk-dialog-backdrop')) return;
  if (stack[stack.length - 1]()) {
    e.preventDefault();
    e.stopPropagation();
  }
}

/** Registers an Esc handler while the component is mounted (the latest mounted one goes first). */
export function useDiagEscape(fn: EscapeHandler): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!installed && typeof window !== 'undefined') {
      installed = true;
      window.addEventListener('keydown', onEscapeCapture, true);
    }
    const h: EscapeHandler = () => ref.current();
    stack.push(h);
    return () => {
      const i = stack.lastIndexOf(h);
      if (i >= 0) stack.splice(i, 1);
    };
  }, []);
}
