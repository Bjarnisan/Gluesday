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
 * sliced simulation (at most `opts.sliceMs`, default 8 ms, per slice, with a yield between slices) and encode the
 * result. The slice length cannot change the bytes. Pure and DOM-free (the yield uses MessageChannel or setTimeout).
 */
import { decodeDeposit, depositCounts, emptyDeposit, encodeDeposit, tryDecodeDeposit, addLattice, type Deposit } from '../deposit/format';
import { depositIdOf } from '../deposit/hash';
import { glitterSkillEffects, clingClassOfPaper, CLING_CLASS_TAPE } from '../skill';
import type { BlowAction, BlowJob as BlowJobIn, PourAction, PourJob as PourJobIn, RunOptions, SimOutcome, SimScene } from '../simPort';
import { BlowJob } from './blow';
import { buildField, type FieldLayerSpec, type FieldSpec } from './field';
import { PourJob } from './pour';
import { defaultScheduler, runSliced, SLICE_MS, type Scheduler } from './run';

export { depositIdOf };

/** The scene as a field spec: glue and pieces interleaved by their place in the stack (a higher piece covers lower glue). */
export function sceneToFieldSpec(scene: SimScene): FieldSpec {
  type Item = { order: number; seq: number; layer: FieldLayerSpec };
  const items: Item[] = [];
  let seq = 0;
  for (const g of scene.glue) {
    items.push({
      order: g.order,
      seq: seq++,
      layer: {
        kind: 'glue',
        grab: g.grab,
        strokes: g.strokes.map((s) => {
          const pts = new Float64Array(s.points.length * 2);
          s.points.forEach((q, i) => {
            pts[2 * i] = q[0];
            pts[2 * i + 1] = q[1];
          });
          return { pts, widthMm: s.widthMm };
        }),
      },
    });
  }
  for (const pc of scene.pieces) {
    items.push({ order: pc.order, seq: seq++, layer: { kind: 'pieces', pieces: [{ rings: pc.rings, stepMm: pc.stepMm, cling: pc.tape ? CLING_CLASS_TAPE : clingClassOfPaper(pc.paperId), onTop: pc.tape }] } });
  }
  items.sort((a, b) => a.order - b.order || a.seq - b.seq);
  return { wMm: scene.widthMm, hMm: scene.heightMm, layers: items.map((i) => i.layer) };
}

/** The deposit of a job: decoded bytes (an empty deposit for null or damaged bytes), fitted to the scene's card. */
export function depositForJob(bytes: Uint8Array | null, scene: SimScene): Deposit {
  const fresh = emptyDeposit(scene.widthMm, scene.heightMm);
  if (!bytes) return fresh;
  const d = tryDecodeDeposit(bytes);
  if (!d) return fresh;
  if (Math.abs(d.wMm - fresh.wMm) < 0.011 && Math.abs(d.hMm - fresh.hMm) < 0.011) return d;
  // another card size: anchored at the top-left, clipped (not rescaled)
  fresh.offCard = d.offCard;
  for (const l of d.lattices) {
    const n = addLattice(fresh, l.key, l.ink, l.pitchMm);
    const w = Math.min(n.w, l.w);
    const h = Math.min(n.h, l.h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) n.data[j * n.w + i] = l.data[j * l.w + i];
  }
  return fresh;
}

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
  const field = buildField(sceneToFieldSpec(job.scene));
  const deposit = depositForJob(job.deposit, job.scene);
  const sim = new BlowJob(deposit, field, { seed: a.seed, strength: a.strength, effects: glitterSkillEffects(a.skill), dirDeg: a.dirDeg });
  await runSliced(sim, sched, { sliceMs: opts.sliceMs ?? SLICE_MS });
  sim.deposit.offCard += sim.stats.offCard;
  return outcomeOf(sim.deposit);
}

/** Flakes lying loose in a deposit (0 for null or damaged bytes). */
export function looseCountOf(bytes: Uint8Array | null): number {
  if (!bytes) return 0;
  const d = tryDecodeDeposit(bytes);
  return d ? depositCounts(d).loose : 0;
}

/** Strict decode, for callers that want the error. */
export { decodeDeposit };
