/**
 * Whether the right-panel pane this component lives in is the visible tab. RightPanel keeps hidden panes mounted
 * (React Activity), and Activity still re-renders them at low priority on store changes; a pane that reads
 * `usePaneStore` instead of `useStore` freezes its selected values while hidden, so a store change costs it nothing.
 * Default `true`, so a panel rendered outside RightPanel behaves exactly as before.
 */
import { createContext, useContext, useRef } from 'react';
import { useStore } from '../../state/store';

export const PaneActiveContext = createContext<boolean>(true);

/** Pure core: the selector to hand to the store. Hidden: always the last value (stable, so no re-render). */
export function guardSelector<S, T>(select: (s: S) => T, active: () => boolean, last: { has: boolean; v: T | undefined }): (s: S) => T {
  return (s: S) => {
    if (!active() && last.has) return last.v as T;
    const v = select(s);
    last.has = true;
    last.v = v;
    return v;
  };
}

export function usePaneStore<T>(select: (s: ReturnType<typeof useStore.getState>) => T): T {
  const active = useContext(PaneActiveContext);
  const activeRef = useRef(active);
  activeRef.current = active;
  const last = useRef<{ has: boolean; v: T | undefined }>({ has: false, v: undefined });
  // shown again: the selector re-runs on this render (the context change re-rendered us), so the value is fresh
  return useStore(guardSelector(select, () => activeRef.current, last.current));
}
