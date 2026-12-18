/**
 * Harness determinism: every scene renders bit-identically on every run, with or without the piece
 * workers (workers=0 vs workers=N).
 *
 * Render keys come from ids: the paper sheet seed is hashSeed(layer.id, 'sheet'), grain and
 * imperfection keys hash layer.id, the finish grain and the light jitter hash project.id. The factory
 * makes those ids, the layer seeds and the style's crooked placement (derived from the seed) with
 * crypto randomness (util/random newId / randomSeed), so a scene built twice rendered differently.
 *   1. main.ts calls setSeededRandom(harnessSeed(scene)) before a scene builds: newId / randomSeed draw
 *      from a PRNG seeded by the scene name (seeds, placement, asset ids repeat run to run).
 *   2. stableIds() then replaces every FACTORY-made id by one derived from the scene and the index:
 *      project `h_<scene>_<k>` (k = item index), layers `l<i>` (index in the project). Ids a scene
 *      chose itself are kept, so its renders do not change.
 *   ids=fixed (any scene): project 'p0', layers 'l0', 'l1'.., layer seeds 0, 1.. (render.ts documents it).
 * The app never calls either: its ids stay random.
 */
import type { Project } from '../model/types';
import { hashSeed } from '../util/random';

/** PRNG seed of a scene's ids and seeds (newId / randomSeed while the harness runs). */
export function harnessSeed(scene: string): number {
  return hashSeed('harness', scene);
}

const FACTORY_PROJECT_ID = /^p_[0-9a-z]+$/;
const FACTORY_LAYER_ID = /^l_[0-9a-z]+$/;

/** Deterministic ids for one project (mutates it). `k` = the item index in the scene's result. */
export function stableProjectIds(p: Project, scene: string, k: number, fixed: boolean): Project {
  if (fixed) {
    p.id = 'p0';
    p.layers.forEach((l, i) => {
      l.id = `l${i}`;
      l.seed = i;
    });
    return p;
  }
  if (FACTORY_PROJECT_ID.test(p.id)) p.id = `h_${scene}_${k}`;
  const taken = new Set(p.layers.filter((l) => !FACTORY_LAYER_ID.test(l.id)).map((l) => l.id));
  p.layers.forEach((l, i) => {
    if (!FACTORY_LAYER_ID.test(l.id)) return;
    let id = `l${i}`;
    for (let n = 1; taken.has(id); n++) id = `l${i}_${n}`;
    taken.add(id);
    l.id = id;
  });
  return p;
}

/** stableProjectIds over a scene's items. */
export function stableIds<T extends { project: Project }>(items: T[], scene: string, fixed: boolean): T[] {
  items.forEach((it, k) => stableProjectIds(it.project, scene, k, fixed));
  return items;
}
