/**
 * The outline of the card itself in a final picture. A card from a machine has straight edges and sharp corners; one that went through
 * hands has corners a hair blunt, a dent or two in its edges, and one tip that is bent up a little.
 *
 * SIZES are ESTIMATED BY EYE (reference 14 cardstock green-card: a tip blunt by some tenths of a millimetre) and small on purpose: seen
 * whole, the card must still look new. A perfect hand (God-like) and a card never handled keep the plain rectangle.
 */
import { fbm2D } from '../../geometry/noise';
import type { Project } from '../../model/types';
import { effectiveDefault } from '../../state/pieceDefaults';
import { hashSeed, mulberry32 } from '../../util/random';

/** Finish.handling as the styles set it. */
const USUAL_HANDLING = 0.25;
const STEP_MM = 1;

/** How much this card was handled: 0 not at all, 1 as usual. */
export function wearOf(p: Project): number {
  const skill = Math.min(1, Math.max(0, effectiveDefault(p, 'skill')));
  return Math.min(1.5, Math.sqrt((p.finish.handling ?? 0) / USUAL_HANDLING)) * Math.min(1.3, 2 * (1 - skill));
}

/** Clockwise from the top left corner, mm, y up (0 at the top edge). Never outside the rectangle. `whole`: its corners may be crushed (not those of a burnt edge: the fire is laid out on the rectangle and took them). */
export function cardOutline(id: string, W: number, H: number, wear: number, whole = true): [number, number][] {
  if (!(wear > 0)) return [[0, 0], [W, 0], [W, -H], [0, -H]];
  const seed = hashSeed(id, 'outline'), rnd = mulberry32(seed), out: [number, number][] = [];
  const blunt = [0, 1, 2, 3].map(() => wear * (0.16 + 0.34 * rnd() ** 2));
  // a corner that was knocked is crushed: rounded much further and ragged, one or two of a handled card (a player of the guessing game told our card by its perfect corners)
  const crush = mulberry32(seed ^ 0x2c9), bruised = [0, 1, 2, 3].map(() => crush() < 0.3 * Math.min(1.2, wear) && whole);
  bruised.forEach((b, k) => { if (b) blunt[k] = Math.min(2.2, wear * (1 + 0.9 * crush())); });
  // corner, way along the edge, way in
  const sides = [[0, 0, 1, 0, 0, -1, W], [W, 0, 0, -1, -1, 0, H], [W, -H, -1, 0, 0, 1, W], [0, -H, 0, 1, 1, 0, H]];
  sides.forEach(([x, y, ax, ay, ix, iy, long], k) => {
    const dents = Array.from({ length: rnd() < 0.45 * wear ? 1 : 0 }, () => ({ at: long * (0.12 + 0.76 * rnd()), wide: 0.7 + 1.1 * rnd(), deep: wear * (0.07 + 0.13 * rnd()) }));
    const a = blunt[k], b = blunt[(k + 1) % 4], n = Math.max(2, Math.round((long - a - b) / STEP_MM));
    for (let i = 0; i <= n; i++) {
      const s = a + ((long - a - b) * i) / n, near = Math.min(1, Math.min(s - a, long - b - s) / 3);
      let d = wear * near * Math.max(0, 0.05 + 0.07 * fbm2D(s, 9 * k, seed, 45, 2) + 0.02 * fbm2D(s, 9 * k, seed ^ 0x35, 7, 1));
      for (const q of dents) d += near * q.deep * Math.exp(-(((s - q.at) / q.wide) ** 2));
      out.push([x + ax * s + ix * d, y + ay * s + iy * d]);
    }
    // round the next corner
    const cx = x + ax * long, cy = y + ay * long, [, , bx, by] = sides[(k + 1) % 4];
    const crushed = bruised[(k + 1) % 4], n2 = crushed ? 9 : 4;
    for (let i = 1; i < n2; i++) {
      const t = i / n2, p = b * (1 - t) ** 2, q = b * t ** 2;
      // (ragged: pressed in here and there, never out)
      const rag = crushed ? 0.12 * crush() * Math.sin(Math.PI * t) : 0;
      out.push([cx - ax * p + bx * q + (bx - ax) * rag, cy - ay * p + by * q + (by - ay) * rag]);
    }
  });
  return out;
}

/** The tip that was knocked: rises over its last few millimetres (mm, y down from the top left corner). */
export function bentTip(id: string, W: number, H: number, wear: number): (x: number, y: number) => number {
  const rnd = mulberry32(hashSeed(id, 'tip')), k = Math.floor(4 * rnd()), long = 4 + 4 * rnd(), up = wear * (0.3 + 0.5 * rnd()), lean = Math.PI / 4 + 0.5 * (rnd() - 0.5);
  if (!(wear > 0)) return () => 0;
  const right = k & 1, low = k >> 1, c = Math.cos(lean), s = Math.sin(lean);
  return (x, y) => {
    const d = 1 - ((right ? W - x : x) * c + (low ? H - y : y) * s) / long;
    return d > 0 ? up * d * d : 0;
  };
}
