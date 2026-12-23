/**
 * The engine that can render a copy of the card. The one on screen has cut the pieces of the open page only, so a copy
 * with other pieces (another page of a card that opens) is rendered by a second engine of its own, off screen.
 */
import { engine, type Engine } from '../engine/Engine';
import { createOffscreenEngine, type OffscreenEngine } from '../engine/offscreen';
import type { Project } from '../model/types';

let spare: OffscreenEngine | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Runs `fn` with an engine that has `project`'s pieces. One at a time: the second engine holds one card. */
export function onEngine<T>(project: Project, fn: (e: Engine) => Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const live = engine.getProject?.();
    if (!live || (live.layers === project.layers && live.background.imageAssetId === project.background.imageAssetId)) return fn(engine);
    spare ??= createOffscreenEngine();
    spare.engine.shapes = true;
    await spare.follow();
    spare.engine.setProject(project);
    return fn(spare.engine);
  });
  queue = next.catch(() => undefined);
  return next;
}

/** Gives the second engine's memory back (the dialog closed). */
export function releaseSpare(): void {
  void queue.then(() => {
    spare?.dispose();
    spare = null;
  });
}
