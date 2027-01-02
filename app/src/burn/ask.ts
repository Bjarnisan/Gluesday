/**
 * Asks the piece workers for the slow part of fire (burn/work.ts). Without workers, or when one fails, the page does the same in steps, a few
 * milliseconds at a time. Given up when `signal` says so: then it rejects with BuildCancelledError.
 */
import { BuildCancelledError, sliced } from '../build/pieceJobs';
import type { BuiltPiece } from '../build/types';
import { getPiecePool, type PieceWorkerPool } from '../build/worker/pool';
import { gripToBurn, toBurn, withBurn, withGrip, type BurnOpts } from '../build/burnPiece';
import type { Sprite } from '../craftbox/canvas';
import { decodeBurn } from '../model/burn';
import { shadowSize } from '../render/shadowMap';
import { SOON } from '../util/stepRunner';
import { laterCode } from '../util/later';
import { copySteps } from './copy';
import type { FireAsk, FireMade } from './work';

/** The work itself, for when there is no worker, or one has failed. */
const work = laterCode(() => import('./work'));

export interface AskOptions {
  signal: AbortSignal;
  /** undefined: the shared workers. null: none, the page does it. */
  pool?: PieceWorkerPool | null;
  /** Higher runs first (previews: 1). */
  priority?: number;
}

/** Copies of large pieces are made only for as many jobs as the workers can take soon: a full card's would fill the memory while they wait. */
let taken = 0;
const waiting: (() => void)[] = [];
const place = async (size: number): Promise<void> => {
  while (taken > size) await new Promise<void>((r) => waiting.push(r));
  taken++;
};
const leave = (): void => {
  taken--;
  waiting.shift()?.();
};

export async function askFire<W extends FireAsk['what']>(ask: Extract<FireAsk, { what: W }>, o: AskOptions): Promise<FireMade[W]> {
  const { signal } = o, pool = o.pool === undefined ? getPiecePool() : o.pool;
  if (pool) {
    const large = ask.what === 'piece' || ask.what === 'sprite' || ask.what === 'shadow' || ask.what === 'singe';
    if (large) await place(pool.size);
    let cancel: (() => void) | undefined;
    try {
      const { copy, hand } = await sliced(copySteps(ask), signal, SOON);
      const job = pool.submit((id) => ({ type: 'burn', id, ask: copy }), { priority: o.priority, transfer: hand });
      signal.addEventListener('abort', (cancel = () => job.cancel()));
      const { reply } = await job.promise;
      if (reply.type !== 'burnt') throw new Error('piece worker: unexpected reply');
      if (!signal.aborted) return reply.made as FireMade[W];
    } catch (e) {
      if (!signal.aborted) console.warn('burning failed in the piece worker, the page does it instead:', e);
    } finally {
      if (cancel) signal.removeEventListener('abort', cancel);
      if (large) leave();
    }
    if (signal.aborted) throw new BuildCancelledError();
  }
  const { fireSteps } = await work();
  return (await sliced(fireSteps(ask), signal, SOON)) as FireMade[W];
}

/** Which of these pieces have a mark of the map on them or near: the others are not sent. (A letter far from the fire: most of a word.) */
function nearFire(pieces: readonly BuiltPiece[], o: BurnOpts): boolean[] {
  // (an old map gets its ragged edge when it is read, which takes long; a worker reads it anyway)
  if (pieces.length < 2 || !o.map.edge) return pieces.map(() => true);
  const g = decodeBurn(o.map), reach = Math.ceil((1.2 * o.pxPerMm) / o.buildScale / g.cell) + 2;
  const cell = (v: number, from: number): number => Math.floor((v / o.buildScale - from) / g.cell);
  return pieces.map((p) => {
    const i0 = cell(p.x, g.x0) - reach, i1 = cell(p.x + p.width, g.x0) + reach, j0 = cell(p.y, g.y0) - reach, j1 = cell(p.y + p.height, g.y0) + reach;
    for (let j = Math.max(0, j0); j <= Math.min(g.h - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(g.w - 1, i1); i++) {
        const k = j * g.w + i;
        if (g.scorch[k] >= 8 || g.gone[k] || g.melt[k]) return true;
      }
    return false;
  });
}

/** burnPieces (build/burnPiece.ts), beside the page. */
export async function burnPiecesSoon(pieces: readonly BuiltPiece[], opts: BurnOpts, o: AskOptions): Promise<BuiltPiece[]> {
  const near = nearFire(pieces, opts);
  const parts = await Promise.all(pieces.map((p, i) => (near[i] ? askFire({ what: 'piece', piece: toBurn(p), opts }, o) : ('same' as const))));
  // (a drawing is laid anew from its grip: that burns as well)
  const grips = await Promise.all(pieces.map((p, i) => { const piece = near[i] ? gripToBurn(p) : null; return piece ? askFire({ what: 'piece', piece, opts }, o) : null; }));
  return pieces.flatMap((p, i) => withGrip(withBurn(p, parts[i], opts.tag), grips[i]) ?? []);
}

/** Gives pieces that burnt the map of their shadow (BuiltPiece.shade), which would else be made while they are drawn. */
export async function shadowsSoon(pieces: readonly BuiltPiece[], pxPerMm: number, buildScale: number, o: AskOptions): Promise<void> {
  await Promise.all(
    pieces.map(async (p) => {
      if (p.ink || p.shade?.of === p.fields) return;
      const { fields } = p, [pad, bend] = shadowSize(p.paper, pxPerMm, buildScale);
      p.shade = { ...(await askFire<'shadow'>({ what: 'shadow', fields, w: p.width, h: p.height, pad, bend }, o)), of: fields };
    }),
  );
}

/** burnSprite, beside the page. */
export async function burnSpriteSoon(sprite: Sprite, opts: BurnOpts, burns: boolean, o: AskOptions): Promise<Sprite> {
  const { x0, y0, w, h, alb, holes } = sprite;
  const made = await askFire({ what: 'sprite', sprite: { x0, y0, w, h, alb, ...(holes ? { holes } : {}) }, opts, burns }, o);
  return made === 'same' ? sprite : { ...sprite, ...made };
}
