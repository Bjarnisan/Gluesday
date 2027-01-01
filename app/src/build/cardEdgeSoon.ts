/**
 * The card's torn edge, made in a piece worker: its outline (cut/cardOutline.ts) and the distances from it (cardEdgeField.ts). On the page they took a quarter
 * of a second each, at every new edge, skill and paper of a torn card, in every view. The worker runs the same functions: the same bits.
 * Whoever needs them at once still asks those files, which then make them, or find what came from here.
 */
import { cardOutlineKey, giveOutline, outlineMade } from '../cut/cardOutline';
import { cardTearSpec } from '../cut/cardTear';
import type { Project } from '../model/types';
import { edgeFieldGiven, giveEdgeField } from './cardEdgeField';
import type { EdgeCard } from './cardEdgeMade';
import { cardEdgeKnown } from './cardEdgeAt';
import { getPiecePool, type PieceWorkerPool } from './worker/pool';

const onTheWay = new Map<string, Promise<void>>();
/** No worker could make these: they are made on the page, when they are asked for. */
const not = new Set<string>();

/** Until the torn edge of this card is there; null: it is, or there is none, or the page has to make it. */
export function edgeSoon(p: Project, pool: PieceWorkerPool | null = getPiecePool()): Promise<void> | null {
  if (!cardTearSpec(p)) return null;
  const key = cardOutlineKey(p)!, there = outlineMade(key);
  if ((there && (edgeFieldGiven(there) || cardEdgeKnown(there))) || not.has(key) || !pool) return null;
  let wait = onTheWay.get(key);
  if (wait) return wait;
  const { id, styleId, pieceDefaults, canvas, background, opening, burnedAs } = p;
  // (of the pages of a card that opens only which one this is)
  const card = { id, styleId, pieceDefaults, canvas, background, burnedAs, ...(opening ? { opening: { ...opening, parked: {} } } : {}) } as EdgeCard;
  wait = pool.submit((n) => ({ type: 'edge', id: n, card }), { priority: 2 }).promise.then(({ reply }) => {
    if (reply.type !== 'edge') throw new Error(`a piece worker answered ${reply.type}`);
    // (a shape of one's own is known by another number there)
    giveOutline({ ...reply.made.outline, key });
    giveEdgeField(outlineMade(key)!, reply.made.field);
  }).catch((e: unknown) => {
    console.warn('the torn edge of the card: made on the page instead', e);
    not.add(key);
  }).finally(() => void onTheWay.delete(key));
  onTheWay.set(key, wait);
  return wait;
}
