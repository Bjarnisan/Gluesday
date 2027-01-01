/**
 * What a piece went through after it was cut, put on it in a piece worker: crumpled, torn on the desk (keptPiece.ts). Burnt
 * pieces go by burn/ask.ts. Going over every texel of a piece a few times held the page up for a twentieth of a second and more, for every
 * such piece of a card that opens or a page that is turned to. The worker runs the same functions, so every byte is the same; without one, or for a piece that
 * cannot be sent whole, the page does it as before.
 */
import { getPaperType } from '../model/papers';
import type { KeptOpts } from './keptPiece';
import { BuildCancelledError } from './pieceJobs';
import type { BuiltPiece } from './types';
import type { JobReply, PieceWorkerPool } from './worker/pool';
import { keptFromWire, keptToWire, type ToWorker } from './worker/protocol';

export interface Beside {
  pool: PieceWorkerPool | null;
  signal: AbortSignal;
  priority: number;
}

/** Ink is not sent (handwriting), and of a paper only its name; pieces are told apart by their keys. */
const canGo = (pieces: readonly BuiltPiece[]): boolean =>
  pieces.length > 0 && new Set(pieces.map((p) => p.key)).size === pieces.length && pieces.every((p) => !p.ink && p.paper === getPaperType(p.paper.id));

/** The worker's reply; null: the page has to do it. */
async function ask(b: Beside, make: (id: number) => ToWorker): Promise<JobReply['reply'] | null> {
  const job = b.pool!.submit(make, { priority: b.priority });
  b.signal.addEventListener('abort', job.cancel);
  try {
    const { reply } = await job.promise;
    return reply;
  } catch (e) {
    if (!b.signal.aborted) console.warn('piece worker job failed, done on the main thread instead:', e);
    return null;
  } finally {
    b.signal.removeEventListener('abort', job.cancel);
    if (b.signal.aborted) throw new BuildCancelledError();
  }
}

export async function keptBeside(pieces: BuiltPiece[], opts: KeptOpts, b: Beside): Promise<BuiltPiece[]> {
  const r = b.pool && canGo(pieces) ? await ask(b, (id) => ({ type: 'kept', id, pieces: pieces.map(keptToWire), opts })) : null;
  if (r?.type === 'kept') return r.pieces.map((w) => keptFromWire(w, pieces.find((p) => p.key === w.key)!));
  return (await import('./keptPiece')).keptPieces(pieces, opts);
}
