/**
 * Where a scrap ends up (DOC-190, DOC-192, DOC-193, DOC-196). Pure and seeded.
 *
 * A place depends on the scrap itself, the skill, the card and the hand, never on what else lies there: that is why a new
 * event cannot move an older scrap (DOC-201). Everything is worked out for a right hand and mirrored for a left one.
 *
 * Nothing placed here ever reaches into the clear zone around the card, whatever the dice say: `clearOf` has the last word.
 */
import type { Vec2 } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { PILE_SPREAD_MM } from './piles';
import { faceDownChance, spreadOf, stackChance } from './skill';
import type { CardBounds } from './shapes';
import type { ScrapKind, ScrapShape } from './types';

export interface Place {
  x: number;
  y: number;
  rot: number;
  faceDown: boolean;
}

/** Scatter of a master's trimmings round the cut point, mm (one standard deviation). */
export const TIDY_SCATTER_MM = 8;
/** Tries at a free spot before a scrap is simply pushed off the clear zone. */
const TRIES = 12;

const STACKS: ReadonlySet<ScrapKind> = new Set(['sheet', 'piece', 'liner']);
const THROWN: ReadonlySet<ScrapKind> = new Set(['ball', 'wad']);
// (a deleted piece is watched on its way there and lands the side it left with: only offcuts may fall face down)
const FLIPS: ReadonlySet<ScrapKind> = new Set(['sheet', 'liner', 'snip', 'strip', 'hole', 'dot']);
/** How loosely the dots of a punch lie, mm (one standard deviation, a sure hand). */
const DOT_SPREAD_MM = 6;

/** Half width and height of a scrap turned by `rot` either way: the same for a scrap and its mirror image. */
export function halfExtent(rings: readonly (readonly Vec2[])[], rot: number): [number, number] {
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  let hx = 0, hy = 0;
  for (const [x, y] of rings[0] ?? []) {
    const ax = Math.abs(x), ay = Math.abs(y);
    hx = Math.max(hx, ax * c + ay * s);
    hy = Math.max(hy, ax * s + ay * c);
  }
  return [hx, hy];
}

/** True when a box with these half sizes stays out of the clear zone. */
export function isClear(x: number, y: number, hx: number, hy: number, card: CardBounds): boolean {
  const z = card.clearMm;
  return x - hx >= card.w + z || x + hx <= -z || y - hy >= card.h + z || y + hy <= -z;
}

/** The nearest place out of the clear zone (the working side wins a tie). */
export function clearOf(x: number, y: number, hx: number, hy: number, card: CardBounds): Vec2 {
  if (isClear(x, y, hx, hy, card)) return [x, y];
  const z = card.clearMm + 1e-6;
  const to: [number, Vec2][] = [
    [card.w + z + hx - x, [card.w + z + hx, y]],
    [x + hx + z, [-z - hx, y]],
    [card.h + z + hy - y, [x, card.h + z + hy]],
    [y + hy + z, [x, -z - hy]],
  ];
  return to.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}

const gaussOf = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** A half is never square to the one it tore from: a little turned, one each way. */
export const halfTurn = (seed: number, way: -1 | 1): number => way * (0.08 + 0.22 * mulberry32(hashSeed(seed, 'turn'))());

/**
 * The second half of a piece, beside the first (touching at most a little) on the side it tore from. `own` = where it would
 * have gone by itself; only its face is kept.
 */
export function placeBeside(first: Place & Pick<ScrapShape, 'rings' | 'off'>, s: ScrapShape, own: Place, card: CardBounds): Place {
  const rot = halfTurn(s.seed, 1);
  const a = halfExtent(first.rings, first.rot), b = halfExtent(s.rings, rot);
  // (beside the card the two lie one above the other, above or below it next to each other: along the card's edge)
  const k = first.x - a[0] >= card.w || first.x + a[0] <= 0 ? 1 : 0;
  const way = Math.sign(s.off[k] - first.off[k]) || 1;
  const gap = -1 + 4 * mulberry32(hashSeed(s.seed, 'gap'))();
  const to: [number, number] = [first.x, first.y];
  to[k] += way * (a[k] + b[k] + gap);
  const [x, y] = clearOf(to[0], to[1], b[0], b[1], card);
  return { x, y, rot, faceDown: own.faceDown };
}

/** Puts one scrap down. `tidied`: Tidy up has been over it. */
export function placeScrap(s: ScrapShape, tidiness: number, card: CardBounds, tidied: boolean): Place {
  const rnd = mulberry32(hashSeed(s.seed, 'place'));
  // (always drawn in this order, so a fader moves scraps instead of dealing them again)
  const u = rnd(), v = rnd(), turn = gaussOf(rnd), face = rnd();
  const spread = tidied ? 0.8 : spreadOf(tidiness);
  // (a punched dot turns over as it drops, whoever punched it)
  const faceDown = FLIPS.has(s.kind) && face < Math.max(s.kind === 'dot' ? 0.2 : 0, faceDownChance(tidiness));
  const z = card.clearMm;
  let rot: number, x: number, y: number;
  let ext: [number, number];

  if (s.kind === 'dot' && s.pile && !tidied) {
    // dropped from the punch: a loose little scatter, not a heap
    rot = u * 2 * Math.PI;
    ext = halfExtent(s.rings, rot);
    const wide = DOT_SPREAD_MM * Math.min(1.8, Math.sqrt(spread));
    x = s.pile.x + gaussOf(rnd) * wide;
    y = s.pile.y + gaussOf(rnd) * wide;
  } else if (s.pile && !tidied) {
    // loose on the pile of its source, overlapping at all sorts of angles; now and then one strays
    const thrown = THROWN.has(s.kind);
    if (thrown) rot = u * 7;
    else if (STACKS.has(s.kind)) rot = turn * Math.min(0.9, 0.11 * spread) + (spread < 2 ? 0 : (v - 0.5) * 0.6);
    else rot = (spread < 2 ? Math.round(u * 2) * Math.PI : u * 2 * Math.PI) + turn * 0.35 * Math.min(spread, 2);
    ext = halfExtent(s.rings, rot);
    const stray = rnd() < 0.12 * (1 - tidiness) ? 2.4 : 1;
    const gx = gaussOf(rnd), gy = gaussOf(rnd);
    const wide = (PILE_SPREAD_MM * spread * stray * (STACKS.has(s.kind) ? 0.5 : 1)) / Math.max(1, Math.hypot(gx, gy) / 1.8);
    // (thrown in a temper: a little past the pile)
    const fling = thrown ? 30 * (s.far ?? 0) : 0;
    x = s.pile.x + gx * wide + (s.pile.x < card.w / 2 ? -fling : fling);
    y = s.pile.y + gy * wide;
  } else if (STACKS.has(s.kind) && (tidied || u < stackChance(tidiness))) {
    // the pile: squared up at the top corner on the side of the other hand
    rot = turn * 0.012 * spread;
    ext = halfExtent(s.rings, rot);
    x = -z - 4 - ext[0] - Math.abs(gaussOf(rnd)) * 1.1 * spread;
    y = ext[1] + gaussOf(rnd) * 1.1 * spread;
  } else if (STACKS.has(s.kind) || (s.kind === 'half' && !tidied)) {
    // left lying, or pushed aside
    rot = turn * Math.min(0.9, 0.11 * spread);
    ext = halfExtent(s.rings, rot);
    const gap = 4 + 13 * spread * v;
    const slide = 0.5 + gaussOf(rnd) * 0.28;
    if (u < 0.62) (x = card.w + z + ext[0] + gap), (y = card.h * slide);
    else if (u < 0.8) (x = -z - ext[0] - gap), (y = card.h * slide);
    else (x = card.w * slide), (y = u < 0.9 ? -z - ext[1] - gap : card.h + z + ext[1] + gap);
  } else if (tidied) {
    // the heap: trimmings bundled lengthwise at the bottom corner of the working side, ready to be thrown away
    const [w, h] = halfExtent(s.rings, 0);
    rot = (w > h ? Math.PI / 2 : 0) + turn * 0.16;
    ext = halfExtent(s.rings, rot);
    x = card.w + z + 5 + ext[0] + Math.abs(gaussOf(rnd)) * 7;
    y = card.h - 6 - Math.min(ext[1], card.h * 0.4) + gaussOf(rnd) * 6;
  } else if (THROWN.has(s.kind)) {
    rot = u * 7;
    ext = halfExtent(s.rings, rot);
    const d = (6 + 11 * Math.abs(gaussOf(rnd)) * spread) * (1 + 1.6 * (s.far ?? 0));
    const slide = rnd();
    if (v < 0.5) (x = card.w + z + ext[0] + d), (y = card.h * (0.1 + 0.9 * slide));
    else if (v < 0.75) (x = -z - ext[0] - d), (y = card.h * (0.1 + 0.9 * slide));
    else (x = card.w * (slide * 1.3 - 0.1)), (y = -z - ext[1] - d);
  } else {
    // bits fall round the cut point beside the card
    rot = u * 2 * Math.PI;
    if (spread < 2) rot = Math.round(u * 2) * Math.PI + turn * 0.35 * spread; // (a sure hand turns the paper, not the bits)
    ext = halfExtent(s.rings, rot);
    const near = s.kind === 'tape-end' ? 0.16 : 0.58;
    const wide = TIDY_SCATTER_MM * spread * (s.kind === 'letter' ? 1.25 : 1);
    const cx = card.w + z + Math.max(3 * TIDY_SCATTER_MM, ext[0] * 0.9 + 6), cy = card.h * near;
    x = cx;
    y = cy;
    for (let i = 0; i < TRIES; i++) {
      x = cx + gaussOf(rnd) * wide;
      y = cy + gaussOf(rnd) * wide;
      if (isClear(x, y, ext[0], ext[1], card)) break;
    }
  }
  [x, y] = clearOf(x, y, ext[0], ext[1], card);
  return card.hand === 'left' ? { x: card.w - x, y, rot: -rot || 0, faceDown } : { x, y, rot, faceDown };
}
