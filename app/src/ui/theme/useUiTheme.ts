/**
 * Hook: the active UI theme object. OWNER: UI theme agent.
 *
 * Every button, sheet and icon chip asks for it (a crowded card has some 500 of them on screen), and the theme changes once in a blue moon:
 * so one subscription to the store looks whether the theme is another one, and only then are they told.
 */
import { useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';
import { getUiTheme, type UiTheme } from './themes';

const now = (): string => useStore.getState().ui.theme;
const listeners = new Set<() => void>();
let off: (() => void) | null = null;

function onTheme(tell: () => void): () => void {
  listeners.add(tell);
  if (!off) {
    let shown = now();
    off = useStore.subscribe((s) => {
      if (s.ui.theme === shown) return;
      shown = s.ui.theme;
      for (const f of [...listeners]) f();
    });
  }
  return () => {
    listeners.delete(tell);
    if (listeners.size) return;
    off?.();
    off = null;
  };
}

export function useUiTheme(): UiTheme {
  return getUiTheme(useSyncExternalStore(onTheme, now, () => useStore.getInitialState().ui.theme));
}

/** Switch the UI theme (persisted by the store in localStorage). */
export function setUiTheme(id: string): void {
  useStore.getState().setUi({ theme: getUiTheme(id).id });
}
