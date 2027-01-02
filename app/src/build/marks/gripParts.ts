/**
 * What happens to writing and drawing after it was made (a fire, a punched hole, spilt cocoa) has to happen to its grip too (bite.ts): the ink is laid anew
 * from that on the sheets that are there, and a photo looks at nothing else. The grip's picture of a full touch goes through the same steps as the picture of the
 * ink. Only of ink that says so (BuiltPiece.ink.goes) and of strokes of drawings (ink.over): writing from before WrittenText.bite 2 never did this, and a saved card has to look as it did.
 */
import type { BuiltPiece } from '../types';
import type { Grip } from './bite';
import { LEVEL } from './dent';

/** The grip of ink whose grip goes its way, null of anything else. */
export const drawnGrip = (p: BuiltPiece): Grip | null => ((p.ink?.goes || p.ink?.over) && p.ink.grip) || null;

/** The grip as a picture, and how hard the tip bore down as its map (first channel). */
export function gripAsInk(g: Grip): { albedo: Uint8ClampedArray; map: Uint8ClampedArray } {
  const map = new Uint8ClampedArray(g.press.length * 4);
  for (let i = 0; i < g.press.length; i++) map[i * 4] = g.press[i];
  return { albedo: g.rgba, map };
}

/** ... and read again after something was done to them. */
export function gripFrom(g: Grip, albedo: Uint8ClampedArray, map: Uint8ClampedArray): Grip {
  const press = new Uint8ClampedArray(g.press.length), dent = g.dent?.slice();
  for (let i = 0; i < press.length; i++) {
    press[i] = albedo[i * 4 + 3] ? map[i * 4] : 0;
    if (dent && g.rgba[i * 4 + 3]) dent[i] = LEVEL + (g.dent![i] - LEVEL) * Math.min(1, albedo[i * 4 + 3] / g.rgba[i * 4 + 3]);
  }
  return { ...g, rgba: albedo, press, ...(dent ? { dent } : {}) };
}

/** The grip where `open` (0..1, for every dot) of the sheet is missing under it. */
export function gripOver(g: Grip, open: Float32Array): Grip {
  const { map } = gripAsInk(g), rgba = g.rgba.slice();
  for (let i = 0; i < open.length; i++) if (open[i]) rgba[i * 4 + 3] *= 1 - open[i];
  return gripFrom(g, rgba, map);
}
