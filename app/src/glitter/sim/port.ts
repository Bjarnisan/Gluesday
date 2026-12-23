/**
 * The real simulation behind the contract the glitter actions code against (glitter/sim/stub.ts documents it; the
 * actions import it through glitter/simPort.ts). Same names, same shapes, bytes in and bytes out:
 *
 *   runPour(job, opts?)  -> Promise<SimOutcome>   a pure function of (scene, deposit before, action)
 *   runBlow(job, opts?)  -> Promise<SimOutcome>
 *   depositIdOf(bytes)   -> 'gd' + 16 hex, synchronous
 *   looseCountOf(bytes)  -> flakes lying loose on the card
 *
 * Both runs build the glue / step / material field from the scene (card millimetres), decode the deposit (null or
 * unreadable = an empty one; one made on a card of another size is re-anchored at the top-left and clipped), run the
 * simulation in slices (at most `opts.sliceMs`, default 8 ms, per slice, with a yield between slices) and encode the
 * result. The slice length cannot change the bytes. Pure and DOM-free (the yield uses MessageChannel or setTimeout).
 *
 * The blow is the one the program plays (sim2/liveRun.ts: one breath on a computed wind), run here with nobody looking:
 * the same job gives the same bytes as the blow that is shown.
 */
import { decodeDeposit, depositCounts, encodeDeposit, tryDecodeDeposit, type Deposit } from '../deposit/format';
import { depositIdOf } from '../deposit/hash';
import { glitterSkillEffects } from '../skill';
import type { BlowAction, BlowJob as BlowJobIn, PourAction, PourJob as PourJobIn, RunOptions, SimOutcome } from '../simPort';
import { LiveRun } from '../sim2/liveRun';
import { buildField } from './field';
import { PourJob } from './pour';
import { defaultScheduler, runSliced, SLICE_MS, type Scheduler } from './run';
import { depositForJob, sceneToFieldSpec } from './sceneField';

export { depositIdOf, depositForJob, sceneToFieldSpec };

function outcomeOf(d: Deposit): SimOutcome {
  const bytes = encodeDeposit(d);
  const c = depositCounts(d);
  return { bytes, inks: d.lattices.map((l) => l.key), stats: { held: c.held, stray: c.loose, seam: c.caught, offCard: d.offCard } };
}

const sched: Scheduler = defaultScheduler();

export async function runPour(job: PourJobIn, opts: RunOptions = {}): Promise<SimOutcome> {
  const a: PourAction = job.action;
  const field = buildField(sceneToFieldSpec(job.scene));
  const deposit = depositForJob(job.deposit, job.scene);
  const sim = new PourJob(deposit, field, {
    seed: a.seed,
    ink: a.ink,
    size: a.size,
    amount: a.amount,
    streamMm: a.streamMm,
    path: a.path,
    effects: glitterSkillEffects(a.skill),
    mix: a.mix,
  });
  await runSliced(sim, sched, { sliceMs: opts.sliceMs ?? SLICE_MS });
  sim.deposit.offCard += sim.stats.offCard;
  return outcomeOf(sim.deposit);
}

export async function runBlow(job: BlowJobIn, opts: RunOptions = {}): Promise<SimOutcome> {
  const a: BlowAction = job.action;
  const live = new LiveRun({ scene: job.scene, layers: [{ deposit: job.deposit ?? new Uint8Array(0), seed: a.seed }], strength: a.strength, dirDeg: a.dirDeg ?? 0, skill: a.skill });
  const slice = opts.sliceMs ?? SLICE_MS;
  let t0 = sched.now();
  while (!live.done) {
    live.next(true);
    if (sched.now() - t0 >= slice) {
      await sched.yieldNow();
      t0 = sched.now();
    }
  }
  return live.outcomes()[0];
}

/** Flakes lying loose in a deposit (0 for null or damaged bytes). */
export function looseCountOf(bytes: Uint8Array | null): number {
  if (!bytes) return 0;
  const d = tryDecodeDeposit(bytes);
  return d ? depositCounts(d).loose : 0;
}

/** Strict decode, for callers that want the error. */
export { decodeDeposit };
