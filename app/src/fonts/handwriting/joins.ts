/**
 * Which letters a hand joins (WrittenText.flow 2). A person does not join by chance: the same two letters are joined or not every time, and which
 * they are goes by where the one letter ends and the other begins, and by whose hand it is.
 *
 * Where a letter ends: at the foot, going right (a c d e h i k l m n t u x z æ); high up, going right (o r v w ø); or going left, or inside its bowl
 * (b g j p q s y), after which a pen is lifted. Where it begins: at the upper left (m n p r u v w y and æ; e on its bar, s from below; i and j, which are nothing but a stem), at its
 * upper right, so that the pen goes over it and back (a c d g o q ø), or up at the top of a tall stem (b h k l; before a t the pen is lifted, a line up and down
 * its short stem is a blot).
 *
 *   round, capitals  print: nothing is joined
 *   narrow           quick and spare: only the easy ones, from the foot up to a letter that begins at the left (en, in, um, er)
 *   plain            printed shapes run together: from the foot and from high up, into every small letter that is not a lone stem; the line up into
 *                    an i, a j or a tall one would draw a u with it ("hello" read "heuo", "quick" "quuck")
 *   hurried          those and the stems too (in, th, ll): its i leans on the line it comes by, and up a tall one the pen climbs close beside the stem
 *   school           joined-up writing: every small letter, with the loops made for it. No capital is joined to what follows
 *
 * Pure: letters only, by their base (å as a). flow.ts draws the lines.
 */
import type { HandId } from '../../model/types';

const FOOT = 'acdehiklmntuxzæ', HIGH = 'orvwø';
const LEFT = 'emnprsuvwyæ', STEM = 'ij', OVER = 'acdgoqø', TALL = 'bhkl';
const EVERY = 'abcdefghijklmnopqrstuvwxyzæø';

interface Pairs {
  /** From these into those. */
  list: readonly (readonly [from: string, into: string])[];
  /** How often such a pair is joined: a hand slips now and then. */
  sure: number;
}
const PAIRS: Partial<Record<HandId, Pairs>> = {
  plain: { list: [[FOOT + HIGH, LEFT + OVER]], sure: 0.96 },
  narrow: { list: [[FOOT, 'emnpruvwyæ']], sure: 0.92 },
  hurried: { list: [[FOOT, LEFT + STEM + OVER + TALL], [HIGH, LEFT + STEM + OVER]], sure: 0.88 },
  school: { list: [[EVERY, EVERY]], sure: 0.97 },
};
/** How the pen gets there: over the letter and back to where it begins, close up a stem, straight across (a spare, leaning hand), or in a soft swing. */
export type Way = 'over' | 'up' | 'across' | 'swing';
export const wayInto = (hand: HandId, into: string): Way =>
  OVER.includes(into) || (into === 's' && hand !== 'school') || (into === 'æ' && (hand === 'school' || hand === 'hurried')) ? 'over' : hand !== 'school' && TALL.includes(into) ? 'up' : hand === 'narrow' ? 'across' : 'swing';
/** Room for the line, on top of the gap between two letters (share of the cap height). */
export const roomFor = (hand: HandId): number => (hand === 'narrow' ? 0.1 : 0);

export const joinsPair = (hand: HandId, from: string, into: string): boolean => !!PAIRS[hand]?.list.some(([a, b]) => a.includes(from) && b.includes(into));
export const sureOf = (hand: HandId): number => PAIRS[hand]?.sure ?? 0;

/** Letters that need another shape to be joined, by hand (æ as they are taught to write it: an a that runs straight into its e); `all`: whatever hand has none of its own. The last stroke of ø is its bar, drawn when the word is down. */
export const JOINED: Record<'all' | 'school' | 'hurried', Record<string, string>> = {
  all: {
    æ: '~0.6,-8.4 3,-10 5.6,-8.6 6.2,-5.4 5.6,-1.6 2.6,0 0.2,-1.8 1.4,-4.6 6.2,-5.2 12.8,-5.6 12.2,-8.6 9.6,-10 7.2,-8.4 6.4,-4.6 7.4,-1.2 10,0 13.2,-1.7',
  },
  school: {
    æ: '~7,-8.3 4.6,-10 1.6,-9 0.1,-5.4 0.7,-1.4 3,0 5.4,-1.4 6.7,-4.6 7,-9.8 7,-9.8 7,-3.4 7.9,-1 9.8,-2.8 13.4,-6.4 13,-9.3 10.9,-10 8.9,-8 8.4,-4 9.6,-0.9 12.2,0 15.6,-1.8',
    q: '~7,-8.3 4.6,-10 1.6,-9 0,-5.4 0.8,-1.5 3.2,-0.3 5.6,-2 6.9,-5.4 7,-10 7,-10 7,-2 7.2,3.6 8.1,5 9.2,3.6 8.8,0.8 7.8,-0.4 10.4,-1.8',
  },
  hurried: { æ: '~6,-8.6 3.6,-9.7 0.9,-7.4 0.2,-3 1.8,-0.3 4.4,-2.4 6.5,-9 6.5,-9 6.3,-3 7.2,-1.2 9.2,-3.2 12.4,-7 11.4,-9.6 9.2,-8.6 8,-4.6 8.6,-1 11,-0.2 14.8,-1.6' },
};
/** An o that goes on: out of its top to the right, instead of closing on itself. */
export const O_ON = '~4.8,-9.9 1.6,-9 0,-5.2 0.8,-1.4 3.8,0 6.8,-1.2 8,-4.8 7.2,-8.4 5,-10 3.9,-9 5.6,-8 8.6,-8.7';
export const BAR = '8,-11 0,1';
