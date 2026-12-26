/**
 * The holes that thread and wool are laced through in a careless hand (lip > 0: below a Weekend crafter), as holes of version 2
 * (holes/form.ts): the paper itself dented and burst into tongues. The sprite (lacedHole.ts) and the photo (raytrace/shape/laced.ts) make
 * the same ones. Where they are and how wide is the needle's outline (holes.ts needleShape), as before.
 */
import type { Poke } from '../model/pokes';
import { hashSeed } from '../util/random';
import type { NeedleShape } from './holes';

export interface LacedPoke {
  poke: Poke;
  /** A step round its middle: drawn out the way the thread pulls. */
  m: [number, number, number, number];
}

/** The needle holes to be made so; a slit torn from one hole into another is two of them. `rim`: 1 = Daycare, 0.5 = Kindergarten. */
export function lacedPokes(holes: readonly NeedleShape[], rim: number, seed: number): LacedPoke[] {
  const out: LacedPoke[] = [];
  for (const h of holes) {
    if (h.lip <= 0) continue;
    // (holes.ts outlines: a slit is a half ring round each of its two ends, twelve points each)
    const slit = h.ring.length === 24 && h.lipMm === 0.2 && h.lip === 0.8;
    for (const ring of slit ? [h.ring.slice(0, 12), h.ring.slice(12)] : [h.ring]) {
      const n = ring.length, x = ring.reduce((s, q) => s + q[0], 0) / n, y = ring.reduce((s, q) => s + q[1], 0) / n;
      let xx = 0, yy = 0, xy = 0;
      for (const [a, b] of ring) (xx += (a - x) ** 2 / n), (yy += (b - y) ** 2 / n), (xy += ((a - x) * (b - y)) / n);
      const mid = (xx + yy) / 2, off = Math.hypot((xx - yy) / 2, xy), along = 0.5 * Math.atan2(2 * xy, xx - yy);
      // (a half ring has no long way of its own: round)
      const long = slit ? 1 : Math.min(1.35, Math.sqrt((mid + off) / Math.max(1e-6, mid - off))), c = Math.cos(along), s = Math.sin(along);
      const wide = long ** -0.5, l = long ** 0.5;
      // (a half ring of radius r: its long spread is r² / 2)
      const d = slit ? Math.max(0.5, 2 * Math.sqrt(2 * (mid + off))) :2.83 * ((mid + off) * (mid - off)) ** 0.25;
      out.push({
        poke: { x, y, d, t: 'awl', s: 0.4 + 0.2 * (1 - rim), n: hashSeed(seed, 'laced', out.length), f: 2 },
        m: [l * c * c + wide * s * s, (l - wide) * c * s, (l - wide) * c * s, l * s * s + wide * c * c],
      });
    }
  }
  return out;
}
