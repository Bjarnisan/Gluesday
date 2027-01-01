/** Is the window so narrow that the right panel folds away? (PanelFold.tsx, app.css `.folds`) */

/** Below this the card would get less than half the window beside the tools and the panel. */
export const FOLD_QUERY = '(max-width: 819px)';

const list = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(FOLD_QUERY) : null);
/** Tells when that changes. */
export const onFold = (changed: () => void) => {
  const l = list();
  l?.addEventListener?.('change', changed);
  return () => l?.removeEventListener?.('change', changed);
};
export const foldsNow = (): boolean => !!list()?.matches;
