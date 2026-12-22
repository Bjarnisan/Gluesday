/**
 * The door to the cocoa, small enough to ship with the app: is the mug out, and the menu action. Everything else (the
 * liquid, the live view, the mug itself) is loaded when it is asked for.
 */
import { create } from 'zustand';
import { useStore } from '../state/store';
import { putAwayMatch, useBurn } from '../burn/session';

export const SPILL_TEXT = {
  menu: 'Spill cocoa',
  hint: 'Knock a mug of cocoa over your own card, or leave a mug ring. Undo puts it back.',
} as const;

export const useSpill = create<{ on: boolean }>(() => ({ on: false }));

export function spillCocoa(): void {
  const s = useStore.getState();
  s.setUi({ tool: 'select' });
  s.select([]);
  putAwayMatch();
  useSpill.setState({ on: true });
}

export const putAwayMug = (): void => useSpill.setState({ on: false });

useBurn.subscribe((b) => {
  if (b.on && useSpill.getState().on) putAwayMug();
});
