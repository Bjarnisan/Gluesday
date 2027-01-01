/**
 * Settling the sheets of a photo (plate.ts rest) in workers, several at once: it is what a photo of a crowded card waits for longest. Which sheets can be
 * settled at the same time is for the builder of the scene to say (three/scene3d/abreast.ts); here each is one question and one answer.
 *
 * WHAT IS KEPT. Every sheet as it settled, by a sign of all that went in: the sheet itself and the heights under it. So a studio that is opened anew (the
 * calendar or the card, after a restart of the graphics card), the card built again once its hot glue is laid, a door cut out of it: only a sheet that
 * changed, or that lies on one that did, is settled again. It takes 4 bytes a point, 7 MB for a card of 149 layers, and is let go when the photo's
 * window closes or it is another card (photo/job.ts).
 */
import type { Ask, Beside } from '../../three/scene3d/photo';
import { layWorkers } from '../../glue/hotSim/cache';
import { battery } from '../../util/battery';
import type { Plate } from './plate';
import { keep, known, signOf } from './settled';

/** How many settle at once: as many as lay the hot glue (two cores are left to the program), on the battery two at most. */
export const settlers = (cores: number, onBattery: boolean): number => Math.min(onBattery ? 2 : 4, layWorkers(cores));

export { forgetSettled, settledBytes, signOf } from './settled';

interface Asked extends Ask { sign: string; points: number }
export interface Workers extends Beside {
  /** Until what it `waits` for has come (at once, when there is nothing). */
  there(): Promise<void>;
  close(): void;
}

/** `make`: a worker of settle.worker.ts, or a make-believe one (tests). No workers here: all is settled on the spot, and kept all the same. */
export function settleBeside(count = settlers((globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4, battery().on()), make = (i: number): Worker => new Worker(new URL('./settle.worker.ts', import.meta.url), { type: 'module', name: `photo-settle-${i}` })): Workers {
  const pool: { w: Worker; busy: Map<number, Asked>; load: number }[] = [];
  let next = 0, over = false, call: (() => void)[] = [];
  const came = (): void => { const c = call; call = []; c.forEach((f) => f()); };
  const answer = (q: Asked, z: Float32Array | null): void => {
    q.got = z;
    q.done = true;
    if (z) keep(q.sign, z.slice());
    came();
  };
  /** A worker that could not be loaded, or fell over: what it was asked is done on the spot. */
  const lost = (at: (typeof pool)[number]): void => {
    at.w.terminate();
    pool.splice(pool.indexOf(at), 1);
    over = true;
    for (const q of at.busy.values()) answer(q, null);
  };
  const worker = (): (typeof pool)[number] | null => {
    const idle = pool.find((p) => !p.load);
    if (!idle && !over && pool.length < count) {
      try {
        const at = { w: make(pool.length), busy: new Map<number, Asked>(), load: 0 };
        at.w.onmessage = ({ data: { id, z } }: MessageEvent<{ id: number; z: Float32Array }>) => {
          const q = at.busy.get(id);
          if (!q) return;
          at.busy.delete(id);
          at.load -= q.points;
          answer(q, z);
        };
        at.w.onerror = () => lost(at);
        pool.push(at);
        return at;
      } catch {
        over = true;
      }
    }
    // (more than one each: the page looks for answers only now and then, and none should stand idle until it does)
    return idle ?? pool.reduce<(typeof pool)[number] | null>((m, p) => (m && m.load <= p.load ? m : p), null);
  };
  return {
    waits: null,
    rest(p, rounds) {
      const q: Asked = { done: false, got: null, sign: signOf(p, rounds), points: p.w * p.h }, was = known(q.sign);
      if (was) return Object.assign(q, { done: true, got: was });
      const at = worker();
      if (!at) return Object.assign(q, { done: true });
      at.busy.set(++next, q);
      at.load += q.points;
      at.w.postMessage({ id: next, p, rounds });
      return q;
    },
    keep: (q, z) => keep((q as Asked).sign, z.slice()),
    there() {
      const { waits } = this;
      return !waits || waits.done ? Promise.resolve() : new Promise((r) => call.push(r));
    },
    close() {
      over = true;
      for (const { w, busy } of pool.splice(0)) { w.terminate(); busy.clear(); }
      came();
    },
  };
}
