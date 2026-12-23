/**
 * Where on the card the music box is fitted: the place with least on it. The right edge first, then the left, then the
 * bottom. Pure: it works on a coarse map of how much each part of the card matters.
 */
import { FOOT, FOOT_LOW } from './scene';

export type Side = 'right' | 'left' | 'bottom';

/** How much matters where, row by row, `w` x `h` cells over the card. */
export interface Busy {
  w: number;
  h: number;
  v: Float32Array;
}

export interface Spot {
  side: Side;
  /** The middle of the strip along that edge, as a share of the edge (down the side, or across the bottom). */
  at: number;
  /** Mean of the map under the fitting. */
  cost: number;
}

/** A side further down the list is taken only if it is clearly emptier. */
const PENALTY: Record<Side, number> = { right: 1, left: 1.3, bottom: 1.8 };

export const ANGLE: Record<Side, number> = { right: 0, left: Math.PI, bottom: Math.PI / 2 };

/** With a hand that turns it, the crank of a box on the right is below the strip too: the arm comes from below and lies over neither the comb nor the card. */
export const lowCrank = (side: Side, hands: boolean): boolean => hands && side === 'right';

/** The fitting's room on a card of `cw` x `ch` film px, as x0, y0, x1, y1, for a mount at `at` along `side`. */
export function footprint(side: Side, at: number, cw: number, ch: number, low = false): [number, number, number, number] {
  const foot = low ? FOOT_LOW : FOOT;
  const x = side === 'right' ? cw : side === 'left' ? 0 : at * cw, y = side === 'bottom' ? ch : at * ch;
  const c = Math.round(Math.cos(ANGLE[side])), s = Math.round(Math.sin(ANGLE[side]));
  const pts = [[foot.u0, foot.v0], [foot.u1, foot.v1]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
  return [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
}

function mean(b: Busy, [x0, y0, x1, y1]: readonly number[], cw: number, ch: number): number {
  let sum = 0, n = 0;
  for (let j = Math.floor((y0 / ch) * b.h); j < Math.ceil((y1 / ch) * b.h); j++)
    for (let i = Math.floor((x0 / cw) * b.w); i < Math.ceil((x1 / cw) * b.w); i++) {
      // off the card counts as taken: the fitting has to sit on paper
      sum += i < 0 || j < 0 || i >= b.w || j >= b.h ? 3 : b.v[j * b.w + i];
      n++;
    }
  return n ? sum / n : 0;
}

export function bestSpot(maps: readonly Busy[], size: (side: Side) => { w: number; h: number }, only?: Side, hands = false): Spot {
  let best: Spot | null = null;
  let score = Infinity;
  for (const side of only ? [only] : (['right', 'left', 'bottom'] as const)) {
    const { w, h } = size(side);
    for (let i = 0; i <= 20; i++) {
      const at = 0.1 + (i / 20) * 0.8;
      const room = footprint(side, at, w, h, lowCrank(side, hands));
      // (with several pages the fitting is in the way of the worst of them)
      const cost = Math.max(...maps.map((m) => mean(m, room, w, h)));
      // of equally empty places, a little below the middle
      const q = (cost + 0.02) * PENALTY[side] + Math.abs(at - 0.62) * 0.015;
      if (q < score) (score = q), (best = { side, at, cost });
    }
  }
  return best!;
}
