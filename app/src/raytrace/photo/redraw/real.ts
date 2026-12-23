/**
 * "Make it more real": the finished photo, drawn once more by a picture generator. The exact photo is always kept beside it. Like the
 * photo itself (../job.ts) it goes on while the window is closed, and nothing of it is part of the card.
 */
import { create } from 'zustand';
import type { PixelImage } from '../../../engine/renderModes';
import { redrawPicture, type Way } from './client';
import { compose } from './compose';
import type { KeepMask } from './keepMask';

export type StrengthId = 'little' | 'more' | 'most';
export const STRENGTHS: readonly { id: StrengthId; name: string; about: string; how: Way; noise: number }[] = [
  { id: 'little', name: 'A little', about: 'Exactly your card, with more paper and light in it.', how: 'alone', noise: 0.45 },
  { id: 'more', name: 'More', about: 'Small things may change.', how: 'example', noise: 0.94 },
  { id: 'most', name: 'Most', about: 'As lifelike as it gets. Edges, glue and tape may look different.', how: 'example', noise: 0.975 },
];

export interface RealState {
  strength: StrengthId;
  /** The exact photo that `result` is made from. */
  of: PixelImage | null;
  result: PixelImage | null;
  show: 'exact' | 'real';
  busy: boolean;
  /** What went wrong. */
  error: string | null;
}

export const useReal = create<RealState>(() => ({ strength: 'little', of: null, result: null, show: 'exact', busy: false, error: null }));
const set = useReal.setState, get = useReal.getState;

/** What the window shows, saves and copies. */
export const shownPicture = (s: RealState, exact: PixelImage | null): PixelImage | null => (s.show === 'real' && s.of === exact && s.result ? s.result : exact);

export const chooseStrength = (strength: StrengthId): void => set({ strength });
export const showWhich = (show: RealState['show']): void => set({ show });

let work: AbortController | null = null;
export const stopReal = (): void => work?.abort();

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);

export async function makeReal(exact: PixelImage, scene: { keep: KeepMask | null; words: string }): Promise<void> {
  work?.abort();
  const stop = (work = new AbortController()), s = STRENGTHS.find((x) => x.id === get().strength)!;
  set({ busy: true, error: null, ...(get().of === exact ? {} : { of: exact, result: null, show: 'exact' }) });
  try {
    const redrawn = await redrawPicture(exact, s.how, s.noise, newSeed(), scene.words, stop.signal);
    if (stop.signal.aborted) return;
    set({ result: compose(exact, redrawn, scene.keep), show: 'real' });
  } catch (e) {
    if (!stop.signal.aborted) set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    if (work === stop) {
      work = null;
      set({ busy: false });
    }
  }
}
