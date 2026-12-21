/**
 * Exit for dialogs the STORE closes (`closeDialog()` sets `ui.dialog` to null at once). The dialog host keeps the last dialog's
 * element mounted for EXIT_MS with `closing` true; the Dialog sees that through DialogHostContext and plays its exit (UI-31/33).
 * A different dialog opening meanwhile replaces the exiting one at once. Reduced motion: no wait.
 */
import { createContext, useEffect, useState } from 'react';
import { EXIT_MS, prefersReducedMotion, scheduleExit } from './useExit';

/** True inside a dialog the host kept mounted after the store closed it. */
export const DialogHostContext = createContext<{ closing: boolean }>({ closing: false });

/** The dialog id to render after the store's id changed: a new one wins; null keeps the old one only while it may exit. */
export function nextShown<T>(shown: T | null, dialog: T | null, immediate: boolean): T | null {
  if (dialog !== null) return dialog;
  return immediate ? null : shown;
}

export function useDialogHost<T>(dialog: T | null, ms: number = EXIT_MS): { shown: T | null; closing: boolean } {
  const [shown, setShown] = useState<T | null>(dialog);
  const next = nextShown(shown, dialog, ms <= 0 || prefersReducedMotion());
  if (next !== shown) setShown(next); // derived while rendering: no frame in which the sheet is gone and back
  useEffect(() => {
    if (dialog !== null || shown === null) return;
    return scheduleExit(ms, () => setShown(null));
  }, [dialog, shown, ms]);
  return { shown: next, closing: dialog === null && next !== null };
}
