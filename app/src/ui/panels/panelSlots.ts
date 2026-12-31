/**
 * Two places in the right panel for things that would otherwise lie over the card: at its top the options of a tool one paints with (it is
 * the card one paints on, and the glue brush covered a fifth of it), at its foot a note about what just happened to the card. The rest of
 * the panel makes room: nothing in it is covered. In a window so narrow that the panel folds away there is no such place.
 */
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { foldsNow, onFold } from './foldQuery';

type Slot = 'tool' | 'note';
const useSlots = create<Record<Slot, HTMLElement | null>>(() => ({ tool: null, note: null }));
/** The refs of the elements that take them (RightPanel). */
export const toolSlotRef = (el: HTMLElement | null): void => useSlots.setState({ tool: el });
export const noteSlotRef = (el: HTMLElement | null): void => useSlots.setState({ note: el });

/** The place, or null: there is none now. */
export function usePanelSlot(slot: Slot): HTMLElement | null {
  const el = useSlots((s) => s[slot]), folds = useSyncExternalStore(onFold, foldsNow, () => false);
  return folds ? null : el;
}
/** Is there room beside the card for a note? */
export const noteHasPlace = (): boolean => !!useSlots.getState().note && !foldsNow();
