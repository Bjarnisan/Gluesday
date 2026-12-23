/**
 * Two claims of the glitter rows that had no test after the old blow was removed (docs/research/LEDGER_CHECK.md item 8):
 * GLU-129, the turbulent breath scatters glitter sideways much wider than a straight blow, and GLU-137, a wall facing
 * the wind catches more than a wall the wind slides along.
 */
import { describe, expect, it, vi } from 'vitest';
import { cloneDeposit, type Deposit } from '../../deposit/format';
import { blowNow } from '../../sim/run';
import { buildField } from '../../sim/field';
import { A6, bareField, caughtIn, fx, pourAlong, rect } from '../../__tests__/simHelpers';

vi.setConfig({ testTimeout: 180000 });

/** Spread (standard deviation, mm) across the card of the flakes left on it, loose or caught. */
function sideways(d: Deposit): number {
  let n = 0;
  let sx = 0;
  let sxx = 0;
  for (const l of d.lattices)
    for (let j = 0; j < l.h; j++)
      for (let i = 0; i < l.w; i++) {
        const v = l.data[j * l.w + i];
        const c = ((v & 0x1c) >> 2) + ((v >> 1) & 1);
        const x = (i + 0.5) * l.pitchMm;
        n += c;
        sx += c * x;
        sxx += c * x * x;
      }
  const m = sx / n;
  return Math.sqrt(sxx / n - m * m);
}

describe('GLU-129: the breath is turbulent', () => {
  it('a small heap blown up the card spreads sideways over twice as wide with the default turbulence as with none', () => {
    const f = bareField();
    let straight = 0;
    let rough = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const d = pourAlong(f, 20 + seed, [[52.5, 120]], { amount: 3, stream: 6 }).deposit;
      // gentle, so most of the heap stays on the card to be measured
      straight += sideways(blowNow(cloneDeposit(d), f, { seed, turbulence: 0, strength: 'gentle', effects: fx(0.5), dirDeg: 0 }).deposit);
      rough += sideways(blowNow(cloneDeposit(d), f, { seed, strength: 'gentle', effects: fx(0.5), dirDeg: 0 }).deposit);
    }
    expect(rough).toBeGreaterThan(2 * straight);
  });
});

describe('GLU-137: the catch at a wall depends on the angle of the wind to it', () => {
  it('per mm, the wall facing the wind catches at least 4 times what each wall the wind slides along catches', () => {
    // a raised 40 x 40 mm piece; loose glitter poured across the card below it and blown straight up
    const f = buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(30, 50, 70, 90), stepMm: 0.3, cling: 0 }] }] });
    let facing = 0;
    let along = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const d = pourAlong(f, seed, [[10, 118], [95, 118]], { amount: 3, stream: 10 }).deposit;
      const l = blowNow(cloneDeposit(d), f, { seed: seed + 50, strength: 'normal', effects: fx(0.5), dirDeg: 0 }).deposit.lattices[0];
      facing += caughtIn(l, 32, 90, 68, 91.2); // 36 mm of the lower wall, corners left out
      along += (caughtIn(l, 28.8, 52, 30, 88) + caughtIn(l, 70, 52, 71.2, 88)) / 2; // 36 mm of each side wall
    }
    expect(facing).toBeGreaterThan(0);
    expect(facing).toBeGreaterThanOrEqual(4 * along);
  });
});
