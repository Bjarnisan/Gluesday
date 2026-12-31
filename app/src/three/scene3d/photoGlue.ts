/**
 * The hot glue of a photo, worked out in workers before its sheets are made (raytrace/RayRenderer.ts): the pieces pressed onto it, its map
 * and its true heights, layer by layer. The page only waits; nothing of a photo is made before all of it is there. A layer that no worker
 * could make is made on the page by the build, as ever: the same bits either way.
 */
import { layWorkers, takeWantedSlow } from '../../glue/hotSim/cache';
import type { StrokeJob } from '../../glue/hotSim/stroke';
import type { RenderInput } from '../../render/contracts';
import { glueSites } from './build';
import { photoGlueAsks, photoGlueCame, photoThreads, type PhotoGlueAsk } from './glue';
import type { PhotoGlueLaid } from './glueField';

const asksOf = (inputs: readonly RenderInput[]): PhotoGlueAsk[] => inputs.flatMap((input) => [...glueSites(input)].flatMap((site) => photoGlueAsks(site) ?? []));

/** The strokes of these cards that the slow solver has not laid yet (hotSim/cache.ts laySlow). */
export function photoStrokes(inputs: readonly RenderInput[]): StrokeJob[] {
  takeWantedSlow();
  asksOf(inputs);
  return takeWantedSlow();
}

/** Works it out, with the strokes' slow shapes where they are there. Resolves when all that can come has come, or at once when `signal` stops it. */
export function photoGlue(inputs: readonly RenderInput[], o: { signal?: AbortSignal } = {}): Promise<void> {
  // (and the threads at the edges of its pieces, where they are drawn out of the melt: glue/strings/pieces.ts)
  const threads = o.signal?.aborted || typeof Worker === 'undefined' ? [] : inputs.flatMap((input) => [...glueSites(input)].flatMap((site) => (site.rl.built?.pieces ?? []).flatMap((piece) => photoThreads({ ...site, piece, what: 'over' }) ?? [])));
  const layers = layerGlue(inputs, o);
  if (!threads.length) return layers;
  return Promise.race([Promise.all([layers, ...threads]).then(() => {}), new Promise<void>((stop) => o.signal?.addEventListener('abort', () => stop(), { once: true }))]);
}
function layerGlue(inputs: readonly RenderInput[], o: { signal?: AbortSignal }): Promise<void> {
  const todo = asksOf(inputs);
  if (!todo.length || typeof Worker === 'undefined' || o.signal?.aborted) return Promise.resolve();
  const cores = (globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4;
  return new Promise((resolve) => {
    const pool: Worker[] = [];
    let next = 0, running = 0, over = false;
    const end = (): void => {
      if (over) return;
      over = true;
      for (const w of pool) w.terminate();
      resolve();
    };
    o.signal?.addEventListener('abort', end, { once: true });
    const feed = (w: Worker): void => {
      if (over) return;
      if (next >= todo.length) { if (!running) end(); return; }
      const id = next++, ask = todo[id];
      running++;
      w.onmessage = (e: MessageEvent<{ id: number; hot?: PhotoGlueLaid; error?: string }>) => {
        if (over || e.data.id !== id) return;
        if (e.data.hot) photoGlueCame(ask, e.data.hot); else console.warn('[hot glue] a photo\'s glue could not be worked out off the page', e.data.error);
        running--;
        feed(w);
      };
      // (this worker is of no use: the others go on, and what none of them makes is made on the page)
      w.onerror = (e) => { console.warn('[hot glue] the worker for a photo\'s glue cannot be used', (e as { message?: string } | undefined)?.message); w.terminate(); running--; if (!running) end(); };
      try { w.postMessage({ id, ask }); } catch { w.onerror({ message: 'the glue could not be sent' } as ErrorEvent); }
    };
    try {
      for (let i = Math.min(todo.length, layWorkers(cores)); i > 0; i--) pool.push(new Worker(new URL('../../glue/hotPhoto.worker.ts', import.meta.url), { type: 'module', name: 'hot-glue-photo' }));
    } catch { return end(); }
    for (const w of [...pool]) feed(w);
  });
}
