/** A craft thing's sprite: in a piece worker when there is one, else here (tests, no Worker support). */
import { BuildCancelledError } from '../build/pieceJobs';
import type { PieceWorkerPool } from '../build/worker/pool';
import type { CraftSpec } from './model';
import { buildSprite, type Sprite } from './sprites';

/** The coarse first look of a new thing is built at this fraction of the size (a twelfth of the px). */
export const CRAFT_PREVIEW_FACTOR = 0.3;
/** The marks of the post are one picture over the whole card: half as fine is fine enough for them, and a quarter of the size. */
export const POST_FACTOR = 0.5;

export async function buildCraft(spec: CraftSpec, pxPerMm: number, fine: number, pool: PieceWorkerPool | null, signal: AbortSignal, priority: number): Promise<{ sprite: Sprite; path: string }> {
  if (pool) {
    const job = pool.submit((id) => ({ type: 'craft', id, spec, pxPerMm, fine }), { priority });
    const stop = () => job.cancel();
    signal.addEventListener('abort', stop);
    try {
      const { reply } = await job.promise;
      if (signal.aborted) throw new BuildCancelledError();
      if (reply.type === 'craft') return { sprite: reply.sprite, path: 'worker' };
    } catch (e) {
      if (signal.aborted) throw new BuildCancelledError();
      console.warn('craft worker failed, building on the main thread', e);
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
  if (signal.aborted) throw new BuildCancelledError();
  return { sprite: buildSprite(spec, pxPerMm, fine), path: pool ? 'main-fallback' : 'main' };
}
