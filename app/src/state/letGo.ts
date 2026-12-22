/**
 * Pieces that come off by themselves (a crumpled card, crumple/): nobody peels them, so they leave no peel marks, a card in For
 * keeps does not hold them back, and the desk finds them whole, lying beside the card, not torn or thrown away. The edit runs inside
 * `letGo`; state/peel.ts and desk/record.ts ask. Imports nothing but types, so any module may use it.
 */
import type { ID } from '../model/types';

/** Letters that fell off lettering that stays: layer -> the letters (the numbers in the keys of its built pieces). */
export type FallenLetters = Readonly<Record<ID, readonly string[]>>;
let now: { letters: FallenLetters } | null = null;

export function letGo<T>(letters: FallenLetters, fn: () => T): T {
  now = { letters };
  try {
    return fn();
  } finally {
    now = null;
  }
}
export const lettingGo = (): { letters: FallenLetters } | null => now;
/** The name a fallen letter has on the desk (`of` of its event). */
export const letterOf = (layer: ID, letter: string): ID => `${layer}#${letter}`;
