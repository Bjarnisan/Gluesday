/**
 * The workers that make the scene of a photo with the page (three/scene3d/build.ts): they lay whole sheets (three/scene3d/apart.ts), which is most of the
 * work, and settle those that the page has to lay itself. One crew (crew.ts) for both. What settled is kept as ever (settled.ts), whoever settled it.
 */
import type { LayAsk, LayGot } from '../../three/scene3d/apart';
import type { Ask, Beside } from '../../three/scene3d/photo';
import { layWorkers } from '../../glue/hotSim/cache';
import { battery } from '../../util/battery';
import { littleMemory } from '../../util/littleMemory';
import { memoryOf, ownCopy } from '../memory';
import { crew, type Turn } from './crew';
import type { Plate } from './plate';
import { keep, known, signOf } from './settled';

export interface Workers extends Beside {
  /** Until something has come back (at once, when it `waits` for nothing). */
  there(): Promise<void>;
  close(): void;
}
/** How many: as many as lay the hot glue (two cores are left to the program), on the battery two at most, and one where there is little memory. */
export const settlers = (cores: number, onBattery: boolean, little = false): number => Math.min(little ? 1 : onBattery ? 2 : 4, layWorkers(cores));

export type SceneJob = { lay: LayAsk } | { p: Plate; rounds: readonly number[] };
export type SceneGot = LayGot | Float32Array;

/** Of one worker: a sheet takes a tenth of a second, and some have only small ones to settle. */
const LIMITS = { jobs: 1, bytes: 24e6, greets: true, from: 5 };
/** What was settled for a sheet when it was laid last, by its id: sent along, so that a sheet that is laid anew on the same ground does not settle again. */
const signs = new Map<string, string[]>();

export function sceneBeside(count = settlers((globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4, battery().on(), littleMemory()), make = (i: number): Worker => new Worker(new URL('./lay.worker.ts', import.meta.url), { type: 'module', name: `photo-lay-${i}` })): Workers {
  const c = crew<SceneJob, SceneGot>(count, make, LIMITS), turns = new WeakMap<object, Turn<SceneGot>>();
  const sent = (job: SceneJob): { job: SceneJob; give: ArrayBuffer[] } => { const own = ownCopy(job); return { job: own, give: memoryOf(own) }; };
  return {
    waits: null,
    rest(p, rounds) {
      const sign = signOf(p, rounds), was = known(sign), ask = { done: !!was, got: was, sign };
      if (was) return ask;
      const t = c.add(() => sent({ p, rounds }), p.w * p.h * 20, (z) => {
        if (z) keep(sign, (z as Float32Array).slice());
        ask.got = z as Float32Array | null;
        ask.done = true;
      });
      turns.set(ask, t);
      return ask;
    },
    keep: (of, z) => keep((of as Ask & { sign: string }).sign, z.slice()),
    lay(ask, id, bytes) {
      const of: Ask<LayGot> = { done: false, got: null };
      const t = c.add(() => sent({ lay: { ...ask(), settled: (signs.get(id) ?? []).flatMap((sign) => { const z = known(sign); return z ? [{ sign, z }] : []; }) } }), bytes, (got) => {
        const g = got as LayGot | null;
        if (g) signs.set(id, g.settled.map((s) => s.sign)), g.settled.forEach((s) => keep(s.sign, s.z));
        of.got = g;
        of.done = true;
      });
      turns.set(of, t);
      return of;
    },
    take(of) {
      const t = turns.get(of);
      if (!t || of.done || !c.take(t)) return false;
      return (of.done = true);
    },
    // (whichever comes first may be what another sheet waits for)
    soon: () => c.warm(),
    noMore: () => c.noMore(),
    there() {
      return !this.waits || this.waits.done ? Promise.resolve() : c.next();
    },
    close: () => c.close(),
  };
}
