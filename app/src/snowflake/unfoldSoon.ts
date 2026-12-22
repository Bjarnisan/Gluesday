/**
 * The unfolded sheet, from a worker (in here where there is none: tests). What comes back is remembered by geometry's own
 * cache, so `unfold` of the same recipe is then free.
 */
import { remember, remembered, unfold, type SnowRecipe, type Unfolded } from './geometry';

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, { recipe: SnowRecipe; done: (u: Unfolded) => void; fail: (e: unknown) => void }>();

/** The worker is gone or broken: do the work here after all, so no piece is ever lost. */
function doHere(id: number): void {
  const w = waiting.get(id);
  if (!w) return;
  waiting.delete(id);
  try {
    w.done(unfold(w.recipe));
  } catch (e) {
    w.fail(e);
  }
}

function start(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    const w = new Worker(new URL('./unfold.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; out?: Unfolded }>) => {
      const job = waiting.get(e.data.id);
      if (!job) return;
      if (!e.data.out) return doHere(e.data.id);
      waiting.delete(e.data.id);
      remember(job.recipe, e.data.out);
      job.done(e.data.out);
    };
    w.onerror = () => {
      worker = null;
      [...waiting.keys()].forEach(doHere);
    };
    return w;
  } catch {
    return null;
  }
}

export function unfoldSoon(recipe: SnowRecipe): Promise<Unfolded> {
  const have = remembered(recipe);
  if (have) return Promise.resolve(have);
  if (worker === undefined) worker = start();
  if (!worker) return Promise.resolve(unfold(recipe));
  const w = worker;
  return new Promise((done, fail) => {
    const id = nextId++;
    const { v, id: sheet, seed, sizeMm, skill, snips } = recipe;
    waiting.set(id, { recipe, done, fail });
    w.postMessage({ id, recipe: { v, id: sheet, seed, sizeMm, skill, snips } });
  });
}
