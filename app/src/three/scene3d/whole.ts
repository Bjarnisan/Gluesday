/**
 * A scene for a view that shows it only when it is whole (the ray traced view one works in: until then its picture is Standard's, which has
 * the glue): built in small steps, its hot glue worked out in the workers and waited for. The same scene, bit for bit, as made on the page.
 */
import type { RenderInput } from '../../render/contracts';
import type { SceneBuilder, SceneOptions } from './build';
import type { Scene3D } from './types';

/** So often it is looked whether anybody still wants it, ms. */
const LOOK_MS = 100;

/** `rest`: lets the page answer between two steps. `left`: it is not wanted any more; null comes back then. */
export async function builtWhole(builder: SceneBuilder, input: RenderInput, opts: Omit<SceneOptions, 'later' | 'photo'>, rest: () => Promise<void>, left: () => boolean): Promise<Scene3D | null> {
  for (;;) {
    let wait: Promise<unknown> | null = null;
    const steps = builder.buildSteps(input, { ...opts, later: (until) => { wait = until; } });
    for (;;) {
      const r = steps.next();
      if (r.done) {
        if (!wait) return r.value;
        break;
      }
      await rest();
      if (left()) return null;
    }
    // (with what has come it is built again: only the glue and what lies on it is made anew)
    let come = false;
    const here = (): void => { come = true; };
    const of = wait as Promise<unknown>;
    void of.then(here, here);
    while (!come) {
      await Promise.race([of.then(here, here), new Promise((r) => setTimeout(r, LOOK_MS))]);
      if (left()) return null;
    }
  }
}
