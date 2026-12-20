/** Different materials hold glitter differently: tape is slippery and its low edge catches little; fibrous paper catches more. */
import { describe, expect, it } from 'vitest';
import { cloneDeposit } from '../deposit/format';
import { buildField } from '../sim/field';
import { blowNow } from '../sim/run';
import { CATCH_MULT, CLING_CLASS_TAPE, CLING_MULT } from '../skill';
import { A6, fx, pourAlong, rect } from './simHelpers';

const scene = (cling: number, stepMm: number) =>
  buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(30, 50, 70, 90), stepMm, cling }] }] });

function caughtOn(cling: number, stepMm: number): number {
  const f = scene(cling, stepMm);
  let n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const p = pourAlong(f, seed, [[32, 115], [68, 115]], { amount: 3, patchiness: 0 });
    const b = blowNow(cloneDeposit(p.deposit), f, { seed: seed + 40, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 0 });
    n += b.stats.windward + b.stats.lee;
  }
  return n;
}

describe('material stickiness', () => {
  it('tape is the slipperiest, fibrous paper the stickiest, plain paper in between', () => {
    expect(CATCH_MULT[CLING_CLASS_TAPE]).toBe(Math.min(...CATCH_MULT));
    expect(CLING_MULT[CLING_CLASS_TAPE]).toBeLessThan(1);
    expect(CATCH_MULT[1]).toBeGreaterThan(CATCH_MULT[0]);
    expect(CATCH_MULT[4]).toBeLessThan(CATCH_MULT[0]);
  });

  it('an edge of tape catches far fewer flakes than the same edge of paper', () => {
    const paper = caughtOn(0, 0.3);
    const tape = caughtOn(CLING_CLASS_TAPE, 0.3);
    expect(paper).toBeGreaterThan(10);
    expect(tape).toBeLessThan(paper * 0.6);
  });

  it('a piece that lies on top adds its height to what is under it', () => {
    const f = buildField({
      wMm: A6.w,
      hMm: A6.h,
      layers: [
        { kind: 'pieces', pieces: [{ rings: rect(20, 20, 60, 60), stepMm: 0.3, cling: 0 }] },
        { kind: 'pieces', pieces: [{ rings: rect(40, 20, 80, 60), stepMm: 0.06, cling: CLING_CLASS_TAPE, onTop: true }] },
      ],
    });
    const at = (x: number, y: number) => f.step[Math.floor(y / f.cell) * f.fw + Math.floor(x / f.cell)];
    expect(at(30, 40)).toBe(30); // paper alone
    expect(at(50, 40)).toBe(36); // tape over paper
    expect(at(70, 40)).toBe(6); // tape on the card
  });
});
