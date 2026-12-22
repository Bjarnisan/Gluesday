/**
 * What the delete animations tell the rest of the app (DOC-178, 183). The desk itself (drawing scraps, keeping them) is not
 * built here: whoever owns it listens with `onRemoved`.
 *
 *   'leaving'  a piece (or each part of a torn one) is on its way; it lies still after `inMs`. Sent for every delete except
 *              Cut, whether or not anything is animated. `scrap: true` = this part never left: it is still glued to the card.
 *   'landed'   the moving picture of that piece is over: the desk may show it from now on.
 *   'back'     the delete was undone: the desk items of this step are gone again.
 * Events carry nothing about how the person works.
 */
import type { ID, PaperTypeId } from '../model/types';
import type { Outcome, Pt } from './types';

export interface DeskPiece {
  /** Unique and stable: step, piece and part. */
  id: string;
  stepId: string;
  layerId: ID;
  form: 'flat' | 'torn' | 'ball' | 'folded' | 'scrap';
  /** Outline as it lies there, mm, around its own centre, before `turn`. */
  outline: Pt[][];
  /** Centre, card mm (0, 0 = the card's top left corner), and the turn (radians). */
  at: Pt;
  turn: number;
  /** Largest width as it lies, mm. */
  sizeMm: number;
  paper: PaperTypeId;
  /** Crease network, tear and ball come from this (fx/crumple.ts, fx/rip.ts). */
  seed: number;
  outcome: Omit<Outcome, 'tempo'>;
}
export type RemovedEvent = { type: 'leaving'; piece: DeskPiece; inMs: number } | { type: 'landed'; id: string; stepId: string } | { type: 'back'; stepId: string; layerIds: ID[] };

type Listener = (e: RemovedEvent) => void;
const listeners = new Set<Listener>();

export function onRemoved(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export function emitRemoved(e: RemovedEvent): void {
  for (const f of listeners) {
    try {
      f(e);
    } catch (err) {
      console.warn('a listener for removed pieces failed', err);
    }
  }
}
