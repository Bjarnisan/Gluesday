/**
 * The threads at the edge of a piece glued with hot glue, drawn out of the melt (GlueParams.threadV): how many there are, how long and how
 * tangled is the hand's, as ever (hotStringMap.ts, GLU-123); thread.ts says how thick each is along its way. That takes some 10 ms a thread, so
 * the glue's worker does it after everything else that waits there, and today's threads show until it has come. For a file, and where there is
 * no worker, it is done at once. All views take them here, so they are the same threads.
 */
import type { BuiltPiece } from '../../build/types';
import { hashSeed } from '../../util/random';
import { hotArrived, hotSimSyncing } from '../hotSim/cache';
import { hotThreads } from '../hotMapClient';
import { stringHand, type HotStringPath } from '../hotStringMap';
import { rooted } from './roots';
import { threadAlong } from './thread';

/** What the worker is given: today's threads of a piece, mm, their seed and the hand's curl. */
export interface ThreadWork { threads: HotStringPath[]; seed: number; curl: number }

/** Each as the melt drew it out. One too short to be drawn stays as it was. PURE. */
export const drawnThreads = (w: ThreadWork): HotStringPath[] =>
  w.threads.map((p, i) => {
    const t = threadAlong(p.pts, hashSeed(w.seed, 'drawn', i), w.curl);
    return t ? { ...p, pts: t.pts, thread: { r: t.r, bent: t.bent, firm: t.firm, rise: t.rise } } : p;
  });

const KEPT = 64;
/** By piece and hand: the threads, or the promise of them. */
const known = new Map<string, HotStringPath[] | Promise<void>>();
const put = (key: string, v: HotStringPath[] | Promise<void>): void => { known.delete(key); known.set(key, v); if (known.size > KEPT) known.delete(known.keys().next().value!); };

/** The threads to show now of `today`'s; `wait`: better ones are on their way. `now`: they have to be there at once. */
export function piecesThreads(piece: Pick<BuiltPiece, 'look' | 'seed' | 'version' | 'key' | 'glue' | 'fields' | 'width' | 'height'>, pxPerMm: number, today: () => HotStringPath[], now = false): { paths: HotStringPath[]; wait?: Promise<void> } {
  if (piece.look.glue.threadV !== 1) return { paths: today() };
  const { skill } = piece.look.cut, key = threadsKey(piece, pxPerMm), hit = known.get(key); // a LADDER value, passed on
  if (Array.isArray(hit)) return { paths: hit };
  const paths = today();
  if (!paths.length) return { paths };
  const work: ThreadWork = { threads: rooted(piece, pxPerMm, paths), seed: piece.seed, curl: stringHand(skill).curl };
  const here = (): HotStringPath[] => { const v = drawnThreads(work); put(key, v); return v; };
  if (now || hotSimSyncing()) return { paths: here() };
  if (hit) return { paths, wait: hit };
  const asked = hotThreads(work);
  if (!asked) return { paths: here() };
  const wait = asked.then((v) => { put(key, v ?? drawnThreads(work)); hotArrived(); });
  put(key, wait);
  return { paths, wait };
}
function threadsKey(piece: Pick<BuiltPiece, 'look' | 'version' | 'key'>, pxPerMm: number): string {
  const { skill } = piece.look.cut; // (a LADDER value: it only tells hands apart)
  return `${piece.version}|${piece.key}|${pxPerMm}|${piece.look.glue.mess}|${skill}`;
}
/** What a picture of them hangs on besides the piece: '' for threads as before. */
export function threadsState(piece: Pick<BuiltPiece, 'look' | 'version' | 'key'>, pxPerMm: number): string {
  return piece.look.glue.threadV !== 1 ? '' : Array.isArray(known.get(threadsKey(piece, pxPerMm))) ? '|drawn' : '|soon';
}
