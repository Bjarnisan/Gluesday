/** The card's torn edge, made whole: what a piece worker answers (cardEdgeSoon.ts asks). Nothing here knows of workers. */
import { cardOutline, type CardOutline } from '../cut/cardOutline';
import { cardEdgeField, type CardEdgeField } from './cardEdgeField';

/** What of a card its edge is made from. */
export type EdgeCard = Parameters<typeof cardOutline>[0];
export interface EdgeMade { outline: CardOutline; field: CardEdgeField }
export function makeEdge(card: EdgeCard): EdgeMade {
  const outline = cardOutline(card)!;
  return { outline, field: cardEdgeField(outline) };
}
