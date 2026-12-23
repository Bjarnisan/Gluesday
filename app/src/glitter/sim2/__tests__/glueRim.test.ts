/**
 * GLU-136: glue never ends on a clean line. A pour thins the glue's grab near its rim, unevenly (featherGlueEdges); the
 * blow has to do the same, so that glitter blown onto glue breaks up into specks and bare notches along the border at a
 * careless hand, and stays neat at God-like, whose glue has a clean edge.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Deposit } from '../../deposit/format';
import { blowNow } from '../../sim/run';
import type { SimField } from '../../sim/field';
import { fieldOfGlue, fx, pourAlong } from '../../__tests__/simHelpers';

vi.setConfig({ testTimeout: 180000 });

/** A 12 mm band of glue across the card, y 64 to 76 mm; loose glitter poured below it and blown up over it. */
const BAND = { y0: 64, y1: 76, x0: 20, x1: 85 };

export function bandField(): SimField {
  return fieldOfGlue([{ points: [[5, 70], [100, 70]], widthMm: 12 }]);
}

export function blownOver(f: SimField, seed: number, skill: number): Deposit {
  const d = pourAlong(f, 40 + seed, [[12, 112], [93, 112]], { amount: 4, stream: 14, skill }).deposit;
  return blowNow(d, f, { seed, strength: 'normal', effects: fx(skill), dirDeg: 0 }).deposit;
}

/**
 * Held slots on the glue, by distance (mm) from the nearest bare cell, in the middle of the band (its round ends left
 * out): `rim` within 0.6 mm of the edge, `inside` more than 2.5 mm in, and the share held in each 3 mm stretch of rim.
 */
export function rimShares(d: Deposit, f: SimField): { rim: number; inside: number; stretches: number[] } {
  let rimN = 0;
  let rimH = 0;
  let inN = 0;
  let inH = 0;
  const sN = new Array(Math.ceil((BAND.x1 - BAND.x0) / 3)).fill(0);
  const sH = new Array(sN.length).fill(0);
  const bare = (x: number, y: number) => {
    const i = Math.floor(x / f.cell);
    const j = Math.floor(y / f.cell);
    return i < 0 || j < 0 || i >= f.fw || j >= f.fh || !f.grab[j * f.fw + i];
  };
  for (const l of d.lattices) {
    const p = l.pitchMm;
    for (let j = Math.floor((BAND.y0 - 1) / p); j <= Math.ceil((BAND.y1 + 1) / p); j++)
      for (let i = Math.floor(BAND.x0 / p); i < Math.floor(BAND.x1 / p); i++) {
        const x = (i + 0.5) * p;
        const y = (j + 0.5) * p;
        if (bare(x, y)) continue;
        let dist = 3;
        for (let r = 0.1; r < 3; r += 0.1)
          if (bare(x, y - r) || bare(x, y + r)) {
            dist = r;
            break;
          }
        const held = l.data[j * l.w + i] & 1;
        if (dist <= 0.6) {
          rimN++;
          rimH += held;
          const s = Math.min(sN.length - 1, Math.floor((x - BAND.x0) / 3));
          sN[s]++;
          sH[s] += held;
        } else if (dist > 2.5) {
          inN++;
          inH += held;
        }
      }
  }
  return { rim: rimH / rimN, inside: inH / inN, stretches: sN.map((n, k) => (n ? sH[k] / n : 0)) };
}

describe('GLU-136: the glue thins toward its rim under a blow too', () => {
  // (blown without the thinning, the 0.6 mm along the rim held about 0.86 of the share inside at every level)
  it('Daycare and Weekend crafter: glitter blown onto the glue holds clearly less along its rim; God-like: hardly less', () => {
    const f = bandField();
    for (const [level, skill, lo, hi] of [['Daycare', 0, 0, 0.75], ['Weekend crafter', 0.5, 0, 0.75], ['God-like', 1, 0.8, 1]] as const) {
      let rim = 0;
      let inside = 0;
      for (let seed = 1; seed <= 3; seed++) {
        const s = rimShares(blownOver(f, seed, skill), f);
        rim += s.rim;
        inside += s.inside;
      }
      expect(inside, level).toBeGreaterThan(0);
      expect(rim / inside, level).toBeGreaterThanOrEqual(lo);
      expect(rim / inside, level).toBeLessThanOrEqual(hi);
    }
  });
});
