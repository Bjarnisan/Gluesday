/** The two runs of the glitter simulation (glitter/sim/port.ts says what they are). By themselves: the start of the program does without them. */
import { depositCounts, encodeDeposit, type Deposit } from '../deposit/format';
import { glitterSkillEffects } from '../skill';
import type { BlowAction, BlowJob as BlowJobIn, PourAction, PourJob as PourJobIn, RunOptions, SimOutcome } from '../simPort';
import { LiveRun } from '../sim2/liveRun';
import { buildField } from './field';
import { PourJob } from './pour';
import { defaultScheduler, runSliced, SLICE_MS, type Scheduler } from './run';
import { depositForJob, sceneToFieldSpec } from './sceneField';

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
