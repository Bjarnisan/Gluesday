/**
 * How much a hand leaves on a card that it makes: glue that shows, colour that rubs off, finger marks, worn corners (RND-240). Pure, and the only part
 * of this folder that is there from the start: a card without any of it never loads the rest.
 *
 * Who rules what, so that nothing new has to be set: the glue follows the glue mess of each piece, which has its slider and follows the skill of the
 * gluing. Everything a dirty hand does follows the skill of keeping tidy (the task `tidiness`) times the card's "Handling marks" (finish.handling): how
 * much it was handled, and by whom. At Handling marks 0 there is none of it, and none from Master paper artist up.
 */
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { handSkill } from '../model/tasks';
import type { Layer, Project } from '../model/types';
import { effectiveDefault } from '../state/pieceDefaults';

/** By level: Daycare, Kindergarten, Weekend crafter, Master, God-like. Plenty, some, a hint, none. */
const DIRTY = [1.45, 1.05, 0.25, 0, 0] as const;
/** A new card of an ordinary style is handled this much (model/captureStyles.ts). */
const AS_USUAL = 0.35;

const at = (v: readonly number[], skill: number): number => {
  const s = 4 * Math.min(1, Math.max(0, Number.isFinite(skill) ? skill : 0.5)), i = Math.min(3, Math.floor(s));
  return v[i] + (v[i + 1] - v[i]) * (s - i);
};
/** What a hand of this skill leaves by being dirty, 0..1.9. */
export const dirtOf = (skill: number, handling: number): number => at(DIRTY, skill) * Math.min(1.4, Math.sqrt(Math.max(0, handling) / AS_USUAL));
/** The level of keeping tidy on this card. */
export const tidinessOf = (p: Project): number => p.pieceDefaults?.tasks?.tidiness ?? effectiveDefault(p, 'skill');
/** (a card on which nothing was made yet is clean) */
const begun = (p: Project, gi = groupIndex(p)): boolean => p.layers.some((l) => gi.visible(l) && (l.kind === 'shape' || l.kind === 'text' || l.kind === 'image'));
export const cardDirt = (p: Project): number => (p.markedAs && begun(p) ? dirtOf(tidinessOf(p), p.finish.handling ?? 0) : 0);

/** The glue whose traces these are: white glue and the glue stick. All others have traces of their own (glue/painters.ts). */
const SHOWS = new Set(['pva', 'glue-stick']);
/** How much glue of this layer's pieces shows, 0..1. */
export function glueMess(p: Project, l: Layer): number {
  if (!p.markedAs || (l.kind !== 'shape' && l.kind !== 'text' && l.kind !== 'image') || (l.kind === 'text' && l.written) || ('sticker' in l && l.sticker)) return 0;
  const look = resolveLook(p, l);
  return SHOWS.has(look.glue.type) && handSkill(look, 'gluing') < 0.75 ? Math.min(1, Math.max(0, look.glue.mess)) : 0;
}

/** May there be any mark of making on this card? */
export const handsShow = (p: Project): boolean => !!p.markedAs && begun(p) && (cardDirt(p) > 0.01 || p.layers.some((l) => glueMess(p, l) > 0.03));
