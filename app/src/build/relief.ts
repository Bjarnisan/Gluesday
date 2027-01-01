/**
 * Reliefs that are no pieces, made in the piece workers: a stroke of glue (glue/strokes.ts) and the bend of the card's own sheet
 * (sheet/sheet.ts). Both hang on the card's skill, so each step of its slider made them anew on the page's thread (20 to 40 ms).
 *
 * Whoever draws one keeps the one it has until the new one is there (`reliefSoon`), says that it does (PassContext.lack: a file waits, and
 * draws again), and asks again at the next picture: one at a time, so a drag never piles them up. Without workers, null: made at once.
 */
import type { StrokeMap } from '../glue/strokes';
import type { GlueStroke, GlueTypeId } from '../model/types';
import type { LiftedCorner, SheetMap, SheetSpec } from '../sheet/sheet';
import { getPiecePool } from './worker/pool';

export type ReliefAsk =
  /** The arguments of buildStrokeMap. */
  | { what: 'stroke'; args: [type: GlueTypeId, stroke: GlueStroke, pxPerMm: number, seed: number, mess: number, skill: number, wet: boolean | undefined, film: boolean] }
  | { what: 'sheet'; spec: SheetSpec };
export interface SheetRelief {
  rim: number[];
  corner: LiftedCorner;
  slopes: number[];
  map: SheetMap;
}
export type ReliefMade = { what: 'stroke'; map: StrokeMap | null } | ({ what: 'sheet' } & SheetRelief);

/** Before the quick looks of the pieces: it is short, and the glue lies over all of them. */
const PRIORITY = 2;
let failed = false;

/** Null: it has to be made here. Resolves to null when it could not be made there after all (from then on all are made here). */
export function reliefSoon(ask: ReliefAsk): Promise<ReliefMade | null> | null {
  const pool = failed || typeof Worker === 'undefined' ? null : getPiecePool();
  if (!pool?.usable) return null;
  return pool.submit((id) => ({ type: 'relief', id, ask }), { priority: PRIORITY }).promise.then(
    ({ reply }) => (reply.type === 'relief' ? reply.made : null),
    (e: unknown) => {
      failed = true;
      console.warn('a relief is made on the page from now on:', e instanceof Error ? e.message : e);
      return null;
    },
  );
}
