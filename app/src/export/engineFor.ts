/**
 * The engine that can render a copy of the card. The one on screen has cut the pieces of the open page only, so a copy
 * with other pieces (another page of a card that opens) is rendered by a second engine of its own, off screen.
 */
import { Engine, engine } from '../engine/Engine';
import type { Project } from '../model/types';

let spare: Engine | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Runs `fn` with an engine that has `project`'s pieces. One at a time: the second engine holds one card. */
export function onEngine<T>(project: Project, fn: (e: Engine) => Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const live = engine.getProject?.();
    if (!live || (live.layers === project.layers && live.background.imageAssetId === project.background.imageAssetId)) return fn(engine);
    if (!spare) {
      spare = new Engine({ viewport: false });
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      spare.attach(canvas);
    }
    // (drawn the way the user sees the card; a mode that cannot run here leaves the standard one)
    if (spare.getRenderMode() !== engine.getRenderMode()) await spare.setRenderMode(engine.getRenderMode());
    spare.setProject(project);
    return fn(spare);
  });
  queue = next.catch(() => undefined);
  return next;
}

/** Gives the second engine's memory back (the dialog closed). */
export function releaseSpare(): void {
  void queue.then(() => {
    spare?.detach();
    spare?.builder.prune(new Set());
    spare = null;
  });
}
