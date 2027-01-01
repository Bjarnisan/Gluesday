/**
 * Which pile a scrap belongs to, and where that pile lies. One source (a photo, a paper of one colour, a word, a roll of
 * tape) makes one loose pile near where it was cut; a new source gets a spot with a little clear desk round it. The spot
 * is chosen once, when the first scrap of the source lands, and stored with each event: later scraps never move a pile.
 * Pure and seeded. Everything is in the frame of a right hand (place.ts mirrors it for a left one).
 */
import type { Layer, PaperTypeId } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { isClear } from './place';
import type { CardBounds } from './shapes';
import { spreadOf } from './skill';
import { DESK_UNIT_MM, type DeskEvent, type PileSpot } from './types';

/** How loosely a master's pile lies, mm (one standard deviation); times `spreadOf` for everyone else. */
export const PILE_SPREAD_MM = 2.6;
/** Clear desk left between two piles, mm. */
export const PILE_GAP_MM = 8;
const STEP_MM = 6;
const JITTER_MM = 3;

/** What the scraps of this layer were cut from. */
export function sourceKey(l: Layer, paper: PaperTypeId): string {
  switch (l.kind) {
    case 'image':
      return `photo:${l.sourceAssetId}`;
    case 'text':
      return `word:${l.id}`; // (the letters of a word stay together, whatever their colours)
    case 'shape':
      return `${paper}:${l.fill.kind === 'color' ? l.fill.color.toLowerCase() : ''}`;
    case 'tape':
      return `tape:${l.tape}:${l.color.toLowerCase()}`;
    default:
      return l.id;
  }
}

/** How far a pile of scraps from a piece of this size reaches, mm: tight for a sure hand, spread for a messy one. */
export const pileRadius = (pieceMm: number, tidiness: number): number =>
  Math.min(60, Math.max(16, 10 + 0.3 * pieceMm + 2 * PILE_SPREAD_MM * spreadOf(tidiness)));

/**
 * The pile for a source: the one it already has, else a new spot as near to `near` (card mm, where the piece was) as there
 * is clear desk. On a full desk the new pile lies where it overlaps the others least.
 */
export function pileFor(
  events: readonly DeskEvent[], key: string, near: readonly [number, number], radius: number, card: CardBounds, seed: number,
): PileSpot {
  const piles = new Map<string, PileSpot>();
  for (const e of events) if (e.pile) piles.set(e.pile.k, e.pile);
  const had = piles.get(key);
  if (had) return { ...had };

  const others = [...piles.values()].map((p) => ({ x: p.x * DESK_UNIT_MM, y: p.y * DESK_UNIT_MM, r: p.r * DESK_UNIT_MM }));
  const { w, h } = card;
  const body = radius * 0.6; // (the middle of a pile stays clear of the card; a long bit is pushed off it by itself)
  let free: [number, number] | null = null, freeCost = Infinity;
  let full: [number, number] = [w + card.clearMm + body, near[1]], fullRoom = -Infinity, fullCost = Infinity;
  for (let x = -0.9 * w; x <= 1.9 * w; x += STEP_MM)
    for (let y = -0.3 * h; y <= 1.3 * h; y += STEP_MM) {
      // the sides are in view beside the card and the working hand is on the right
      const cost = Math.hypot(x - near[0], y - near[1]) + (y < 0 || y > h ? radius : 0) + (x < 0 ? 10 : 0);
      // (there is a free spot nearer than this: neither this one nor how full the desk is counts any more)
      if (free && cost >= freeCost) continue;
      if (!isClear(x, y, body, body, card)) continue;
      let room = Infinity;
      for (const p of others) room = Math.min(room, Math.hypot(x - p.x, y - p.y) - p.r - radius);
      if (room >= PILE_GAP_MM) {
        if (cost < freeCost) (free = [x, y]), (freeCost = cost);
      } else if (room > fullRoom + 1 || (room > fullRoom - 1 && cost < fullCost)) {
        (full = [x, y]), (fullRoom = Math.max(room, fullRoom)), (fullCost = cost);
      }
    }
  const [x, y] = free ?? full;
  const rnd = mulberry32(hashSeed(seed, 'pile'));
  const units = (v: number): number => Math.round(v / DESK_UNIT_MM) || 0;
  return { k: key, x: units(x + (rnd() - 0.5) * 2 * JITTER_MM), y: units(y + (rnd() - 0.5) * 2 * JITTER_MM), r: units(radius) };
}
