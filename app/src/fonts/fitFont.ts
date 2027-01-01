/**
 * Another font for a line of cut-out letters: one that is wider than the card in the new font gets as large as new lettering would be
 * (LETTERING_SHARE of the card, or as wide as it was if that was wider), and the size it had is kept beside it, so that a narrower font
 * gives it back. Measured with the real letters: fonts differ a lot in width. Nothing here runs when a card is opened.
 */
import { LETTERING_SHARE } from '../model/factory';
import { cardWidthMm, chosenSizeMm } from '../model/textWrap';
import type { Project, TextLayer } from '../model/types';
import { measureNow } from './measure';

/** A line may be so much (mm) wider than the card before it counts as too wide. */
export const OVER_MM = 0.5;
/** The steps and the least of the Letter height slider, mm. */
const STEP_MM = 0.5, LEAST_MM = 3;

export type FontSize = Pick<TextLayer, 'sizeMm' | 'fontFit'>;

/** `now`: the line `was` in its new font. Null: one of the two fonts is not loaded yet. */
export function sizeInFont(project: Project, was: TextLayer, now: TextLayer): FontSize | null {
  const width = (l: TextLayer, sizeMm: number): number => measureNow(project, { ...l, sizeMm })?.widthMm ?? NaN;
  const card = cardWidthMm(project), before = width(was, was.sizeMm), chosen = chosenSizeMm(was), wide = width(now, chosen);
  if (Number.isNaN(before) || Number.isNaN(wide)) return null;
  // (the person has made it wider than the card: that is how it is wanted)
  if (before > card + OVER_MM) return { sizeMm: was.sizeMm };
  if (wide <= card + OVER_MM) return { sizeMm: chosen };
  const room = Math.min(card, Math.max(before, LETTERING_SHARE * card));
  let size = Math.floor((chosen * room) / wide / STEP_MM) * STEP_MM;
  while (size > LEAST_MM && width(now, size) > room) size -= STEP_MM;
  size = Math.min(chosen, Math.max(LEAST_MM, size));
  return size === chosen ? { sizeMm: chosen } : { sizeMm: size, fontFit: { chosenMm: chosen, mm: size } };
}
