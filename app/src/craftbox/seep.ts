/**
 * The white glue under a line of yarn or a pipe cleaner: a thin line run under it, hidden, that came out at the sides here and there and
 * dried clear. Only where it came out and how far; the sprite (sprites.ts) and the photo (raytrace/shape/squeezed.ts) both draw from this.
 * For new pieces: yarn of before has its white puddles still.
 */
import { rng } from './sprites';

/**
 * `at`: index of the line's sample where it came out; `way`: which side (1: along the normal (-ty, tx), -1: the other); `much`: how far
 * beyond the hidden line, and `long`: how far along it, both in half widths of the yarn; `lean`: where along it it is widest.
 */
export interface Seep { at: number; way: number; much: number; long: number; lean: number }

/** Half width of the glue where it stays under the yarn, in half widths of the yarn. */
export const HIDDEN = 0.72;

/** `n` samples of a line of `total` mm; `slop` 1 - skill: a sure hand runs just enough and nothing comes out. */
export function seepSpots(n: number, total: number, slop: number, seed: number): Seep[] {
  if (slop <= 0.02) return [];
  const rand = rng((seed ^ 0x5ee9) >>> 0);
  const many = Math.max(1, Math.round(total * 0.085 * slop ** 1.3));
  return Array.from({ length: many }, (_, k) => ({
    // (spread along it, not all in one place)
    at: Math.min(n - 1, Math.floor(((k + 0.15 + 0.7 * rand()) / many) * n)),
    way: rand() < 0.5 ? -1 : 1,
    much: (0.3 + 0.5 * rand()) * (0.2 + 0.8 * slop),
    long: 1.6 + 1.8 * rand(),
    lean: 0.6 + rand(),
  }));
}

/** How far the glue of a spot reaches from the middle of the yarn, in half widths of it, at `t` 0..1 along the spot; 0 outside it. */
export function seepReach(q: Seep, t: number): number {
  if (t <= 0 || t >= 1) return 0;
  const full = Math.sin(Math.PI * t ** q.lean) ** 0.7;
  return HIDDEN * Math.min(1, 2.5 * full) + (1 - HIDDEN + q.much) * full;
}
