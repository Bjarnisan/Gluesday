/**
 * What a hard pen on one side of a thin sheet leaves on the other (TXT-26): its groove (dent.ts) stands up there as a faint ridge that one can feel, and
 * through paper as thin as printer paper a little of the ink is seen. Card stock is too thick for both. How much is an estimate, no sheet was measured.
 */
import { inkThrough, ridgeThrough, type Sheet } from '../../model/throughSheet';
import type { BuiltPiece } from '../types';
import { heightAt, setHeight } from './dent';

/** An ink seen from behind: the heights turned over, the colour faint. */
export function fromBehind(p: BuiltPiece, paper: Sheet): BuiltPiece {
  const ink = p.ink!, up = ridgeThrough(paper), seen = inkThrough(paper), n = p.width * p.height, data = new Uint8ClampedArray(p.albedo.data), map = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const o = 4 * i;
    for (let c = 0; c < 4; c++) data[o + c] = ink.multiply && c < 3 ? 255 - (255 - data[o + c]) * seen : data[o + c] * seen;
    setHeight(map, i, ink.dent ? -up * heightAt(ink.map, i) : 0);
  }
  const { grip } = ink, rgba = grip && new Uint8ClampedArray(grip.rgba);
  if (rgba) for (let o = 3; o < rgba.length; o += 4) rgba[o] *= seen;
  return { ...p, albedo: { ...p.albedo, data }, version: `${p.version}|behind`, ink: { ...ink, map, dent: true, ...(grip ? { grip: { ...grip, rgba: rgba! } } : {}) } };
}
