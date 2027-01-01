/**
 * Parts of the page whose program is not read at the start: the windows, the closed panes on the right, the pieces that leave and
 * arrive. A start read four times what its first picture runs. They are fetched one after the other as soon as the card stands
 * there (loadLater), so that opening one is as quick as ever, and at once when somebody opens one before that: it then comes a moment
 * later, in its place, and nothing else moves. What is the first thing on the screen is waited for before React begins (program.tsx).
 *
 * Code that is no part of the page comes the same way (laterCode): what the page does itself only when a worker has failed, or after a press on a
 * button. It too is fetched after the start, and not only when it is needed: the helper may be gone by then.
 *
 *   const ExportDialog = later(() => import('./dialogs/ExportDialog').then((m) => m.ExportDialog));
 */
import { useEffect, useState, type ComponentType } from 'react';

export interface Later {
  /** Its program, fetched now if it is not there. */
  load(): Promise<void>;
  /** It is there: shown without a wait. */
  there(): boolean;
}
const all: Later[] = [];

/**
 * `when`: 'asked', fetched when it is asked for and not by itself after the start (what is shown in place of the whole page). 'first', before the others:
 * what a hand reaches for first, once the card is there.
 */
export function later<P extends object>(get: () => Promise<ComponentType<P>>, when?: 'asked' | 'first'): ComponentType<P> & Later {
  let made: ComponentType<P> | null = null, coming: Promise<ComponentType<P>> | null = null;
  const come = (): Promise<ComponentType<P>> =>
    (coming ??= get().then(
      (c) => (made = c),
      (e: unknown) => {
        coming = null; // (the helper was gone for a moment: asked again the next time)
        throw e;
      },
    ));
  function Part(props: P) {
    // (not React's lazy: it keeps back what has come for 0.3 s once the empty place has been shown)
    const [C, set] = useState<ComponentType<P> | null>(() => made);
    useEffect(() => {
      let gone = false;
      if (!C) come().then((c) => void (gone || set(() => c)), (e: unknown) => void (gone || set(() => { throw e; })));
      return () => void (gone = true);
    }, [C]);
    return C && <C {...props} />;
  }
  const part = Object.assign(Part, { load: () => come().then(() => {}), there: () => made !== null });
  if (when === 'first') all.unshift(part);
  else if (!when) all.push(part);
  return part;
}

/** The same for code: `const sprites = laterCode(() => import('./sprites'))`, and where it is used `(await sprites()).buildSprite(...)`. */
export function laterCode<M>(get: () => Promise<M>): () => Promise<M> {
  let made = false, coming: Promise<M> | null = null;
  const come = (): Promise<M> =>
    (coming ??= get().then(
      (m) => ((made = true), m),
      (e: unknown) => {
        coming = null;
        throw e;
      },
    ));
  all.push({ load: () => come().then(() => {}), there: () => made });
  return come;
}

/** Fetches what is left of them, one after the other in quiet moments. */
export async function loadLater(quiet: () => Promise<void> = idle): Promise<void> {
  for (const p of all) {
    if (p.there()) continue;
    await quiet();
    await p.load().catch(() => {});
  }
}
export const idle = (): Promise<void> => new Promise((ok) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => ok(), { timeout: 500 }) : setTimeout(ok, 50)));
