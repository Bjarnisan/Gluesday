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
import { laterCode } from '../../util/later';
import { decodeDeposit, depositCounts, tryDecodeDeposit } from '../deposit/format';
import { depositIdOf } from '../deposit/hash';
import type { BlowJob, PourJob, RunOptions, SimOutcome } from '../simPort';
import { depositForJob, sceneToFieldSpec } from './sceneField';

export { depositIdOf, depositForJob, sceneToFieldSpec };

const runs = laterCode(() => import('./runs'));
export const runPour = async (job: PourJob, opts: RunOptions = {}): Promise<SimOutcome> => (await runs()).runPour(job, opts);
export const runBlow = async (job: BlowJob, opts: RunOptions = {}): Promise<SimOutcome> => (await runs()).runBlow(job, opts);

/** Flakes lying loose in a deposit (0 for null or damaged bytes). */
export function looseCountOf(bytes: Uint8Array | null): number {
  if (!bytes) return 0;
  const d = tryDecodeDeposit(bytes);
  return d ? depositCounts(d).loose : 0;
}

/** Strict decode, for callers that want the error. */
export { decodeDeposit };
