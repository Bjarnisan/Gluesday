/**
 * How the two legs of a tent (a card that opens upwards, standing) give on the table. Nobody folds quite straight: with the fold askew one leg
 * is longer at this end and the other at that end. Two stiff boards then touch the table with three corners, whatever the opening, and the
 * weight of the card stands just over the line between two of them: it would tip from one to the other. Paper gives instead: each leg twists
 * by a millimetre or so, and all four corners are down. And a foot that is bowed (leafBend.ts) is pressed straight by the table where its middle
 * would be lower than its ends.
 */
import type { PageId } from '../../../model/pages';
import type { Book } from './book';
import type { LeafBend } from './leafBend';

/** A leg does not twist further than this, share of its length across the fold (a very crooked fold leaves a corner a little up). */
const MOST = 0.06;
/** Below this opening (radians) nothing stands. */
const LEAST = 0.5;

/**
 * A foot narrower than the card (Book.foot; cards with Project.leggedAs 2): how far from the fold it stands, and how wide it is, shares of the leg's length and
 * width. A board twists most where there is least of it: the give gathers towards such a foot (so much steeper), and there it is as much at its ends as at
 * those of a broad one. Spread over the whole leg, as before, it moved the 30 mm foot of a heart by one millimetre.
 */
export interface Foot { reach: number; wide: number }
const STEEPER = 2.5;

/** So much longer a leg is at one end than in its middle, by the askew fold alone, mm: right for a card with straight feet (folded.ts legsOf finds it for any). */
export const byTheFold = (b: Pick<Book, 'W' | 'crease'>): number => (b.W / 2) * Math.tan(b.crease.skew);

/** `bend` and the give of the legs, for a tent with its boards `theta` open. */
export function onItsLegs(b: Pick<Book, 'W' | 'H' | 'foot'>, half: number, theta: number, bend: LeafBend | undefined): LeafBend {
  const Wc = b.H, Hc = b.W, flat = 1 / Math.tan(Math.max(LEAST, theta) / 2);
  // (the front leg is so much longer at the end v = 0, the other at v = 1: what is too long is bent up and outwards, what is too short down)
  const { reach, wide } = b.foot ?? { reach: 1, wide: 1 }, n = 2 + STEEPER * (1 - wide);
  const most = MOST * Wc * reach, k = Math.max(-most, Math.min(most, half * flat));
  // (at the free edge the bend of a leaf is its bow alone, middle against ends; less than 0: down)
  const dip = (page: PageId): number => Math.min(0, bend?.(page, page === 'inside-left' || page === 'back' ? 0 : Wc, -Hc / 2) ?? 0), dips = { front: dip('front'), back: dip('back') };
  return (page, x, y, slope) => {
    const front = page === 'front' || page === 'inside-left', back = page === 'inside-left' || page === 'back', far = (back ? Wc - x : x) / Wc, down = -y / Hc;
    const u = Math.min(1, Math.max(0, far)), v = Math.min(1, Math.max(0, down)), own = front ? -k : k, bow = -dips[front ? 'front' : 'back'], along = 4 * v * (1 - v);
    const h = bend ? bend(page, x, y, slope) : 0;
    // (how much of the give is here, and how fast it grows; 1 at the ends of the foot)
    const gives = b.foot ? (u / reach) ** n / wide : u * u, grows = b.foot ? (u > 0 ? (n * gives) / u : 0) : 2 * u;
    if (slope) {
      if (!bend) slope[0] = slope[1] = 0;
      if (far >= 0 && far <= 1) slope[0] += ((back ? -1 : 1) * (own * grows * (2 * v - 1) + bow * 3 * u * u * along)) / Wc;
      if (down >= 0 && down <= 1) slope[1] -= (own * gives * 2 + bow * u * u * u * 4 * (1 - 2 * v)) / Hc;
    }
    return h + own * gives * (2 * v - 1) + bow * u * u * u * along;
  };
}
