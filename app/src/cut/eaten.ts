/**
 * How unevenly fire eats into an edge that was lit on purpose (the Burned edge): broad bites, smaller lobes, a narrow notch here and there, and the
 * same fine teeth as round a burnt hole (burn/rag.ts). Fire only takes away. Things made before this keep the edge they had (CutParams.eaten).
 */
import { ragAt } from '../burn/rag';
import { vnoise } from '../burn/noise';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';

/** How uneven the hand is, by skill (Daycare 0 .. Master .75 .. God-like 1: nothing). */
export function unevenness(skill: number): number {
  const at = [1.55, 1.3, 1, 0.72, 0], t = Math.min(1, Math.max(0, skill)) * 4, i = Math.min(3, Math.floor(t));
  return at[i] + (at[i + 1] - at[i]) * (t - i);
}

/** The deepest the fire goes beyond the usual, mm, for a hand of unevenness 1. */
const MOST_MM = 4.5;
export const eatenMostMm = (skill: number): number => MOST_MM * unevenness(skill);

/** How much further than the even burn the fire ate at a spot (mm), 0 or more. Null: God-like, nothing. */
export function eatenField(skill: number, seed: number): ((x: number, y: number) => number) | null {
  const u = unevenness(skill);
  if (u <= 0) return null;
  const s = hashSeed(seed, 'eaten') % 100003, rag = [0, 0, 0, 0];
  return (x, y) => {
    // (bays of a few cm, lobes in them of half a cm)
    const bay = Math.max(0, fbm2D(x, y, s, 19, 2) + 0.12) * 3.4;
    const lobe = Math.max(0, fbm2D(x, y, s + 1, 6, 2) - 0.02) * 2.6;
    // (a narrow notch where the paper was weak, only along a few stretches)
    const gate = Math.min(1, Math.max(0, 4 * vnoise(x / 13, y / 13, s + 2) - 2.2));
    const notch = gate * Math.max(0, 1 - Math.abs(vnoise(x / 5, y / 5, s + 3) - 0.5) * 9) * 1.8;
    ragAt(x + (s % 97), y + (s % 89), rag);
    return Math.min(MOST_MM, Math.max(0, bay + lobe + notch + 0.7 * rag[0] + 0.25)) * u;
  };
}
