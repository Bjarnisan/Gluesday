/**
 * Drivers for the sliced simulation jobs (docs/GLITTER.md 1.5): run a job to its end in one go (tests, Node gates), or
 * in slices of at most `sliceMs` on the main thread with a yield between the slices (the app). The slice size can never
 * change the result: a job's units and their order are fixed by its input (see SimJob).
 */
import { depositCounts, type Deposit } from '../deposit/format';
import type { GlitterSkillEffects } from '../skill';
import { Blow2 } from '../sim2/blow2';
import { cardOfField } from '../sim2/card';
import { SURF } from '../sim2/surfaces';
import type { Strength } from './blowDir';
import type { SimJob, SimStats } from './common';
import type { SimField } from './field';
import { PourJob, type PourParams } from './pour';

/** Slice length of the main-thread driver (ms): the longest the page is blocked at a time. */
export const SLICE_MS = 8;

export interface Scheduler {
  now(): number;
  /** Gives the page a turn (a macrotask). */
  yieldNow(): Promise<void>;
}

/** Runs a job to the end without yielding. */
export function runToEnd(job: SimJob): void {
  while (!job.step(1 << 20)) {
    /* step until done */
  }
}

/** Runs a job in slices; resolves when it is done. `onSlice` sees the length of every slice (ms) and the progress. */
export async function runSliced(
  job: SimJob,
  sched: Scheduler,
  opts: { sliceMs?: number; onSlice?: (ms: number, progress: number) => void; cancelled?: () => boolean } = {},
): Promise<boolean> {
  const slice = opts.sliceMs ?? SLICE_MS;
  while (!job.done) {
    if (opts.cancelled?.()) return false;
    const t0 = sched.now();
    job.step(1 << 20, t0 + slice);
    opts.onSlice?.(sched.now() - t0, job.progress());
    if (job.done) break;
    await sched.yieldNow();
  }
  return true;
}

/** A real scheduler: performance.now and a MessageChannel yield (setTimeout where there is none). */
export function defaultScheduler(): Scheduler {
  let chan: MessageChannel | null = null;
  const waiting: (() => void)[] = [];
  if (typeof MessageChannel !== 'undefined') {
    chan = new MessageChannel();
    chan.port1.onmessage = () => waiting.shift()?.();
  }
  return {
    now: () => performance.now(),
    yieldNow: () =>
      new Promise<void>((resolve) => {
        if (chan) {
          waiting.push(resolve);
          chan.port2.postMessage(0);
        } else setTimeout(resolve, 0);
      }),
  };
}

/** Convenience for tests and gates: pour, to the end. Returns the deposit and the stats. */
export function pourNow(deposit: Deposit, field: SimField, params: PourParams): { deposit: Deposit; stats: SimStats; job: PourJob } {
  const job = new PourJob(deposit, field, params);
  runToEnd(job);
  return { deposit: job.deposit, stats: job.stats, job };
}

export interface BlowParams {
  seed: number;
  strength: Strength;
  effects: GlitterSkillEffects;
  /** Degrees clockwise from the top of the card; missing = 0, towards the top. */
  dirDeg?: number;
  /** How rough the breath is, 0 to 1; missing = 0.7. */
  turbulence?: number;
}

/**
 * Convenience for tests and gates: the program's blow (sim2: one breath on the cheap wind, as glitter/sim2/liveRun.ts
 * runs it) on a field, to the end. The field only knows cling classes, so every surface is the one of its class.
 */
export function blowNow(deposit: Deposit, field: SimField, params: BlowParams): { deposit: Deposit; stats: SimStats } {
  const sim = new Blow2(deposit, cardOfField(field, SURF.card), { seed: params.seed, strength: params.strength, dirDeg: params.dirDeg, skill: params.effects.skill, turbulence: params.turbulence, oneBreath: true }, { wind: 'cheap', dtMs: 8 }).run();
  const s = sim.stats;
  const c = depositCounts(sim.deposit);
  return {
    deposit: sim.deposit,
    stats: { offCard: s.offCard, exits: { ...s.exits }, dropped: s.dropped, poured: 0, stuck: s.stuck, moves: s.letGo, sumDx: 0, sumDy: 0, windward: c.caught, lee: 0, looseAtStart: s.looseAtStart, loosened: 0, stripped: s.stripped },
  };
}
