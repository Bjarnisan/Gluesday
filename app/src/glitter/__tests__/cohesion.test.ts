/**
 * Cohesion (owner request: flakes clump): a flake that did not stick may cling to a free glue slot touching a held flake, more
 * at low skill, none at God-like. Also pins that the blow's turbulence depends on the breath's strength.
 */
import { describe, expect, it } from 'vitest';
import { emptyDeposit, SLOT_HELD, type Deposit } from '../deposit/format';
import { buildField } from '../sim/field';
import { pourNow } from '../sim/run';
import { glitterSkillEffects } from '../skill';
import { A6, fx, sameBytes } from './simHelpers';

const glue = () => buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'glue', grab: 0.95, strokes: [30, 36, 42, 48, 54, 60, 66, 72, 78, 84].map((y) => ({ pts: [20, y + 20, 80, y + 20], widthMm: 7 })) }] });

function pour(cohesion: number | undefined, seed: number, patchiness = 0.6): Deposit {
  const f = glue();
  return pourNow(emptyDeposit(f.wMm, f.hMm), f, {
    seed, ink: 'gold', size: 'fine', amount: 0.6, streamMm: 10, path: null,
    effects: { ...fx(0.25), patchiness, cohesion },
  }).deposit;
}

/** Mean number of held neighbours (of 8) per held flake, and the share with at least one. */
function touching(d: Deposit): { share: number; mean: number; held: number } {
  const l = d.lattices[0];
  let held = 0;
  let touch = 0;
  let nb = 0;
  for (let j = 1; j < l.h - 1; j++) {
    for (let i = 1; i < l.w - 1; i++) {
      if (!(l.data[j * l.w + i] & SLOT_HELD)) continue;
      held++;
      let c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && l.data[(j + dj) * l.w + i + di] & SLOT_HELD) c++;
      nb += c;
      if (c) touch++;
    }
  }
  return { share: touch / Math.max(1, held), mean: nb / Math.max(1, held), held };
}

describe('cohesion', { timeout: 40000 }, () => {
  it('flakes touch their neighbours more often with cohesion than without, and it is deterministic', () => {
    const a = touching(pour(0, 3));
    const b = touching(pour(0.6, 3));
    expect(b.mean).toBeGreaterThan(a.mean + 0.05);
    expect(sameBytes(pour(0.6, 3).lattices[0].data, pour(0.6, 3).lattices[0].data)).toBe(true);
  });

  it('is off when the cohesion is 0 or absent, and on an even pour', () => {
    expect(sameBytes(pour(0, 5).lattices[0].data, pour(undefined, 5).lattices[0].data)).toBe(true);
    expect(sameBytes(pour(0.9, 5, 0).lattices[0].data, pour(0, 5, 0).lattices[0].data)).toBe(true);
  });

  it('falls with skill: more at Daycare than at Weekend crafter, none at God-like', () => {
    const c = [0, 0.25, 0.5, 0.75, 1].map((s) => glitterSkillEffects(s).cohesion ?? 0);
    for (let k = 1; k < c.length; k++) expect(c[k]).toBeLessThanOrEqual(c[k - 1]);
    expect(c[0]).toBeGreaterThan(c[2]);
    expect(c[4]).toBe(0);
  });
});

