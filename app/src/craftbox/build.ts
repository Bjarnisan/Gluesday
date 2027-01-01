/** A craft thing's sprite: in a piece worker when there is one, else here (tests, no Worker support). */
import { BuildCancelledError } from '../build/pieceJobs';
import type { PieceWorkerPool } from '../build/worker/pool';
import type { CraftSpec } from './model';
import { type Sprite } from './canvas';
import { laterCode } from '../util/later';

/** What draws them, for when there is no worker, or one has failed. */
const sprites = laterCode(() => import('./sprites'));

/** The coarse first look of a new thing is built at this fraction of the size (a twelfth of the px). */
export const CRAFT_PREVIEW_FACTOR = 0.3;
/** The marks of the post are one picture over the whole card: half as fine is fine enough for them, and a quarter of the size. */
export const POST_FACTOR = 0.5;

/** The lines of a gold mend are a millimetre or two wide on a whole card: at least 11 px per mm, as long as the picture stays below 3.6 million px. */
export const mendFactor = (w: number, h: number, pxPerMm: number): number => Math.min(Math.max(1, 11 / pxPerMm), Math.max(0.5, Math.sqrt(3.6e6 / (w * h))));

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
  const { buildSprite } = await sprites();
  if (signal.aborted) throw new BuildCancelledError();
  return { sprite: buildSprite(spec, pxPerMm, fine), path: pool ? 'main-fallback' : 'main' };
}
