/** Two faults the gates found, each with its own small test: a stray slit in a plain square, and a counter cut through its stroke. */
import { describe, expect, it } from 'vitest';
import { bounds, signedArea } from '../../geometry/polygon';
import { validity } from '../metrics';
import { fixture, letteringPieces, measure, MM, runCut } from './gateFixtures';

describe('scissors at Weekend crafter', () => {
  it('leave no slit in a plain square: the hand follows a border that narrows, it does not overshoot there', () => {
    const f = fixture('square40', {});
    const slit: number[] = [];
    for (let i = 1; i <= 25; i++) if (measure(f, 'scissors', 0.5, 101 * i).run.cut.slits.length) slit.push(101 * i);
    expect(slit).toEqual([]);
  }, 120000);
});

describe('the counter of a Q', () => {
  // (between the wall and the tail it ends in a narrow wedge: the two cuts used to meet 2.4 mm further on, out through the stroke)
  it('ends where it was drawn, at every level that cuts it', async () => {
    for (const ladder of [0.5, 0.625, 0.75, 1])
      for (const cap of [8, 12, 20])
        for (const seed of [1234, 77]) {
          const at = `${cap} mm @${ladder} seed ${seed}`;
          const [q] = await letteringPieces('Q', cap, 'kinder-wobble', 'scissors', ladder, seed);
          const drawn = q.outline!.filter((r) => signedArea(r) < 0);
          expect(drawn.length, at).toBe(1);
          const { cut } = runCut(q, MM);
          const open = cut.rings.filter((r) => signedArea(r) < 0);
          expect(open.length, at).toBe(1);
          const a = bounds(drawn), b = bounds(open);
          const out = Math.max(a.minX - b.minX, a.minY - b.minY, b.maxX - a.maxX, b.maxY - a.maxY) / MM;
          expect(out, at).toBeLessThan(0.8);
          expect(validity(cut, MM), at).toEqual([]);
        }
  }, 120000);
});
