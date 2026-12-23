/**
 * "Make it more real": the finished photo, drawn once more by a picture generator. The exact photo is always kept beside it. Like the
 * photo itself (../job.ts) it goes on while the window is closed, and nothing of it is part of the card.
 */
import { create } from 'zustand';
import type { PixelImage } from '../../../engine/renderModes';
import { sameness, type Sameness } from './check';
import { generatorState, redrawPicture, workSize, type Way } from './client';
import { compose, detailBack } from './compose';
import type { KeepMask } from './keepMask';

export type StrengthId = 'little' | 'more' | 'most';
export const STRENGTHS: readonly { id: StrengthId; name: string; about: string; how: Way; noise: number }[] = [
  { id: 'little', name: 'A little', about: 'Exactly your card, with more paper and light in it.', how: 'alone', noise: 0.45 },
  { id: 'more', name: 'More', about: 'Small things may change.', how: 'example', noise: 0.94 },
  { id: 'most', name: 'Most', about: 'As lifelike as it gets. Edges, glue and tape may look different.', how: 'example', noise: 0.975 },
];

/** How often it is drawn before the window says that it is not the same card. */
export const TRIES = 3;

/** Of the photo that was taken: where it shows photos and the card, and what the generator is told. */
export interface Scene {
  keep: KeepMask | null;
  card: KeepMask | null;
  words: string;
}

export interface RealState {
  strength: StrengthId;
  /** The exact photo that `result` is made from. */
  of: PixelImage | null;
  result: PixelImage | null;
  /** What the check found in `result`. */
  found: Sameness | null;
  show: 'exact' | 'real';
  busy: boolean;
  /** What is going on while busy. */
  doing: string;
  /** What went wrong. */
  error: string | null;
}

export const useReal = create<RealState>(() => ({ strength: 'little', of: null, result: null, found: null, show: 'exact', busy: false, doing: '', error: null }));
const set = useReal.setState, get = useReal.getState;

/** What the window shows, saves and copies. */
export const shownPicture = (s: RealState, exact: PixelImage | null): PixelImage | null => (s.show === 'real' && s.of === exact && s.result ? s.result : exact);

export const chooseStrength = (strength: StrengthId): void => set({ strength });
export const showWhich = (show: RealState['show']): void => set({ show });

let work: AbortController | null = null;
export const stopReal = (): void => work?.abort();

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);
/** The less, the better: how much is not as it was. */
const off = (s: Sameness): number => s.spot + 5 * s.dot;

const LOADING = 'Loading the picture generator. The first time this can take a few minutes.';

/** Says what is being waited for, until the model is on the graphics card. */
function watchLoading(said: string, signal: AbortSignal): () => void {
  let over = false;
  const look = async (): Promise<void> => {
    const state = await generatorState();
    if (over || signal.aborted) return;
    set({ doing: state === 'gpu' ? said : LOADING });
    if (state !== 'gpu') setTimeout(() => void look(), 3000);
  };
  void look();
  return () => {
    over = true;
  };
}

export async function makeReal(exact: PixelImage, scene: Scene): Promise<void> {
  work?.abort();
  const stop = (work = new AbortController()), s = STRENGTHS.find((x) => x.id === get().strength)!;
  set({ busy: true, doing: 'Drawing it once more…', error: null, ...(get().of === exact ? {} : { of: exact, result: null, found: null, show: 'exact' }) });
  try {
    let best: { picture: PixelImage; found: Sameness } | null = null;
    for (let n = 0; n < TRIES && !best?.found.same; n++) {
      const said = n ? `It was not quite your card. Trying again (${n + 1} of ${TRIES})…` : 'Drawing it once more…';
      set({ doing: said });
      const loaded = watchLoading(said, stop.signal);
      const redrawn = await redrawPicture(exact, s.how, s.noise, newSeed(), scene.words, stop.signal).finally(loaded);
      if (stop.signal.aborted) return;
      const [sent] = workSize(exact.width, exact.height);
      const picture = compose(exact, detailBack(exact, redrawn, exact.width / sent), scene.keep), found = sameness(exact, picture, scene.keep, scene.card);
      if (!best || found.same || off(found) < off(best.found)) best = { picture, found };
    }
    set({ result: best!.picture, found: best!.found, show: 'real' });
  } catch (e) {
    if (!stop.signal.aborted) set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    if (work === stop) {
      work = null;
      set({ busy: false });
    }
  }
}
