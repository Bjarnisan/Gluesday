/**
 * What a piece has been through (DOC-177): for For keeps, where a deleted piece that is put back shows it. Data only: drawing
 * the damage belongs to the renderer, and nothing asks for it yet.
 */
import { paperFx } from './paperFx';
import type { Outcome } from './types';
import type { PaperTypeId } from '../model/types';

export interface PutBackDamage {
  /** A crease across the middle where it kinked while being bent off. */
  hinge: boolean;
  /** Share of the piece missing (it is still on the card, under the piece). */
  missing: number;
  /** Seed for crumple.ts crumpleDamage: the very creases that were shown. */
  crumpleSeed: number | null;
  /** Torn parts laid edge to edge again. */
  seams: number;
}

/** A bent piece kinks (and keeps the crease) when its paper is stiff and the pull was hard. Fixed by the seed. */
export const kinks = (o: Pick<Outcome, 'removal' | 'seed'>, paper: PaperTypeId): boolean => o.removal === 'bend' && paperFx(paper).stiff && (o.seed >>> 7) % 100 < 35;

export function putBackDamage(o: Outcome, paper: PaperTypeId): PutBackDamage {
  return {
    hinge: kinks(o, paper),
    missing: o.removal === 'rip' ? o.scrap : 0,
    crumpleSeed: o.disposal === 'crumple' ? o.seed : null,
    seams: (o.removal === 'rip' && o.scrap === 0 ? o.parts - 1 : 0) + (o.disposal === 'tear-up' ? o.parts - 1 : 0),
  };
}
