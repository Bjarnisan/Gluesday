/** What the sheets of this card are like (model/pulp.ts), or undefined: coated paper, and a card by the best hands, who use calmer paper. */
import { styleDefaultOf } from '../model/pieceDefaults';
import { natureOf, type Nature } from '../model/pulp';
import type { Project } from '../model/types';

export const flawless = (p: Pick<Project, 'styleId' | 'pieceDefaults'>): boolean => (p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill')) >= 0.99;

export const sheetNature = (p: Pick<Project, 'id' | 'styleId' | 'pieceDefaults'>, paper: string, colour: readonly [number, number, number]): Nature | undefined =>
  flawless(p) ? undefined : natureOf(p.id, paper, colour);
