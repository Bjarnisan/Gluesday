/**
 * The room of a shot is not the same grey all round: cooler on the side of the window, warmer across from it, and somewhere a curtain, a shelf or a
 * painted wall in a colour of its own. A sheet that lies flat sees all of the room at once and keeps exactly its white and its light; what leans or
 * stands (a fold, a lifted corner, a card on its feet, a bead of glue) sees one side more than the other. Pure.
 */
import { luminance, type V3 } from '../../scene';
import { skyFlat } from '../light';
import { linear } from '../things/mesh';
import type { Dice } from './second';

/** Things that take up a side of a room. */
const LARGE = ['#7a3b32', '#8f6a3c', '#41604a', '#3f5877', '#a8794f', '#6b4a63', '#b7a07a'];

/**
 * Colours the room picture (rgba, hemi-octahedral, light.ts makeSky) in place. way: how the main light goes over the table; what it comes from is on
 * the other side. How bright each direction is hardly changes.
 */
export function colourWalls(px: Float32Array, size: number, way: V3, r: Dice): void {
  const was = skyFlat(px, size), strong = 0.1 + 0.1 * r('strong'), large = linear(LARGE[Math.floor(r('large') * LARGE.length)]), y = luminance(large);
  // (paler than the thing is: it is only part of that side)
  const own = large.map((c) => 0.7 + (0.3 * c) / y) as V3, at = Math.atan2(-way[1], -way[0]) + (r('side') < 0.5 ? -1 : 1) * (1.2 + 1.2 * r('at')), wide = 0.45 + 0.4 * r('wide');
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const sx = ((i + 0.5) / size) * 2 - 1, sy = ((j + 0.5) / size) * 2 - 1, x = (sx + sy) / 2, z = (sx - sy) / 2, up = 1 - Math.abs(x) - Math.abs(z), l = Math.hypot(x, z, up), o = 4 * (j * size + i);
    const flat = Math.hypot(x, z) / l, warm = ((x * way[0] + z * way[1]) / l) * strong, off = Math.atan2(z, x) - at, turn = Math.atan2(Math.sin(off), Math.cos(off));
    const k = flat ** 2 * Math.exp(-((turn / wide) ** 2)); // (not on the ceiling)
    const c = [1 + warm, 1, 1 - 1.3 * warm].map((v, n) => v * (1 + k * (own[n] - 1))), m = Math.max(1e-6, luminance(c as V3));
    for (let n = 0; n < 3; n++) px[o + n] *= c[n] / m;
  }
  const is = skyFlat(px, size), back = was.map((v, n) => v / Math.max(1e-9, is[n]));
  for (let i = 0; i < px.length; i++) if (i % 4 < 3) px[i] *= back[i % 4];
}
