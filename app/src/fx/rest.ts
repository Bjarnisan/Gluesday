/**
 * Where a deleted piece ends up (DOC-183): flat on the desk, clear of the card. Worked out from the outcome, the piece and
 * the card alone (never from the window), so the desk can be rebuilt from the undo history without storing any place.
 */
import { hashSeed, mulberry32 } from '../util/random';
import { clamp, type Outcome, type Pt } from './types';

/** Nothing comes to rest closer to the card than this, mm. */
export const CLEAR_MM = 4;

export interface Rest {
  /** Centre, card mm (0, 0 = the card's top left corner). */
  at: Pt;
  /** Turn since it left the card, radians. */
  turn: number;
}

/**
 * `from` = the centre it left from, `radiusMm` = half its largest width as it rests (a ball: half its diameter). `part`
 * tells the parts of a torn piece apart.
 */
export function restOf(o: Pick<Outcome, 'seed' | 'disposal'>, from: Pt, radiusMm: number, card: { wMm: number; hMm: number }, part = 0): Rest {
  const rng = mulberry32(hashSeed(o.seed, 'rest', part));
  const thrown = o.disposal === 'crumple' || o.disposal === 'flick' || o.disposal === 'wad' || o.disposal === 'fold';
  // the nearest side is the likely one; the bottom is where the hands are. All parts of a torn piece go the same way
  const way = mulberry32(hashSeed(o.seed, 'way'));
  const gap = [from[0], card.wMm - from[0], from[1], card.hMm - from[1]].map((d, i) => (d + 20) * (0.55 + 0.9 * way()) * (i === 3 ? 0.85 : i === 2 ? 1.25 : 1));
  const side = gap.indexOf(Math.min(...gap));
  const out = Math.max(0, radiusMm) + CLEAR_MM + (thrown ? 14 + 60 * rng() : 6 + 22 * rng());
  const along = (thrown ? 90 : 36) * (rng() - 0.5);
  const x = clamp(from[0] + along, -20, card.wMm + 20), y = clamp(from[1] + along, -20, card.hMm + 20);
  const at: Pt = side === 0 ? [-out, y] : side === 1 ? [card.wMm + out, y] : side === 2 ? [x, -out] : [x, card.hMm + out];
  const spin = o.disposal === 'flick' ? 2.4 : thrown ? 5 : 0.5;
  return { at, turn: (rng() - 0.5) * 2 * spin };
}

/** Smallest distance from a resting piece (a circle around it) to the card, mm; negative = it overlaps. */
export function clearance(at: Pt, radiusMm: number, card: { wMm: number; hMm: number }): number {
  const dx = Math.max(-at[0], 0, at[0] - card.wMm), dy = Math.max(-at[1], 0, at[1] - card.hMm);
  return Math.hypot(dx, dy) - radiusMm;
}
