/**
 * Parts of the page whose program is not read at the start: the windows, the closed panes on the right, the pieces that leave and
 * arrive. A start read four times what its first picture runs. They are fetched one after the other as soon as the card stands
 * there (loadLater), so that opening one is as quick as ever, and at once when somebody opens one before that: it then comes a moment
 * later, in its place, and nothing else moves. What is the first thing on the screen is waited for before React begins (main.tsx).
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

/** `asked`: fetched when it is asked for and not by itself after the start (what is shown in place of the whole page). */
export function later<P extends object>(get: () => Promise<ComponentType<P>>, asked = false): ComponentType<P> & Later {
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
  if (!asked) all.push(part);
  return part;
}

/** Fetches what is left of them, one after the other in quiet moments. */
export async function loadLater(quiet: () => Promise<void> = idle): Promise<void> {
  for (const p of all) {
    if (p.there()) continue;
    await quiet();
    await p.load().catch(() => {});
  }
}
const idle = (): Promise<void> => new Promise((ok) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => ok(), { timeout: 500 }) : setTimeout(ok, 50)));
