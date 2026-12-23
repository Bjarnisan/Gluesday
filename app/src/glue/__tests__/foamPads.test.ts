import { describe, expect, it } from 'vitest';
import type { Ring } from '../../build/types';
import { getPaperType } from '../../model/papers';
import { GlueField } from '../field';
import { messCountScale, paintFoamPads, stampFoamPad } from '../painters';

const PPM = 300 / 25.4;
/** An L of strokes `w` mm wide, 30 x 40 mm, turned by `turn`. */
function letter(w: number, turn = 0.3): GlueField {
  const c = Math.cos(turn), s = Math.sin(turn);
  const ring = [[0, 0], [w, 0], [w, 40 - w], [30, 40 - w], [30, 40], [0, 40]].map(([x, y]) => [(x * c - y * s + 20) * PPM, (x * s + y * c + 6) * PPM]) as Ring;
  const f = new GlueField({ width: 60 * PPM, height: 64 * PPM, pxPerMm: PPM });
  f.setShape([ring], 0, 0);
  return f;
}
const paint = (f: GlueField, skill: number, seed: number) => paintFoamPads(f, { amount: 0.7, mess: 1, seed, paper: getPaperType('cardstock'), count: messCountScale(f.area), skill });
/** How far (mm) the pads reach outside the piece, and how much of it they hold up. */
function pads(w: number, skill: number, seed: number): { out: number; under: number } {
  const f = letter(w);
  paint(f, skill, seed);
  let out = 0, under = 0;
  f.sd.forEach((d, k) => {
    if (d < 0 && f.surf[k] > 0.5) out = Math.max(out, -d);
    if (d > 0 && f.under[k] > 0.5) under += f.mm * f.mm;
  });
  return { out, under };
}

describe('foam pads are cut smaller than what they carry', () => {
  it('none sticks out from Weekend crafter up, however thin the stroke and messy the hand', () => {
    for (const w of [2, 3, 5, 12]) for (const skill of [0.5, 0.75, 1]) for (const seed of [1, 2, 3, 4]) {
      const p = pads(w, skill, seed);
      expect(p.out, `${w} mm @${skill}`).toBe(0);
      expect(p.under).toBeGreaterThan(0.5);
    }
  });
  it('a small child lets some peep out, a little', () => {
    let seen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { out } = pads(5, 0, seed);
      expect(out).toBeLessThan(2);
      if (out > 0.3) seen++;
    }
    expect(seen).toBeGreaterThan(2);
  });
  it('the cut edge is clean: no steps in a slanting one', () => {
    const f = letter(2);
    const x = 42, y = 22, a = 0.4;
    stampFoamPad(f, x, y, 8, a, { handCut: false, seed: 1 });
    // where the foam ends on lines square to one side
    const at = (X: number, Y: number): number => {
      const fx = X / f.mm - 0.5, fy = Y / f.mm - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, s = f.surf;
      return (s[j * f.w + i] * (1 - u) + s[j * f.w + i + 1] * u) * (1 - v) + (s[(j + 1) * f.w + i] * (1 - u) + s[(j + 1) * f.w + i + 1] * u) * v;
    };
    for (let t = -2.4; t <= 2.4; t += 0.05) {
      let r = 2;
      while (at(x + r * Math.cos(a) - t * Math.sin(a), y + r * Math.sin(a) + t * Math.cos(a)) > 0.5) r += 0.01;
      expect(Math.abs(r - 4)).toBeLessThan(0.05);
    }
  });
});
