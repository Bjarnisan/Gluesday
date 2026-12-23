/**
 * Exploration runs of the wind experiment: prints numbers, writes nothing. Only runs with GLITTER2_EXPLORE=1.
 */
import { describe, expect, it } from 'vitest';
import { depositCounts } from '../../deposit/format';
import { Blow2, countBySurface } from '../blow2';
import { SURFACES, SURF, flakeKind, holdOf } from '../surfaces';
import { lettersCard, patchCard, sprinkle, surfacesCard } from '../testCards';
import { hash4 } from '../../sim/rng';

const on = !!(globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.GLITTER2_EXPLORE;

describe.skipIf(!on)('sim2 explore', () => {
  it('holds by surface', () => {
    for (const size of [0.2, 0.5, 1]) {
      const fk = flakeKind(size);
      console.log(`flake ${size}: w=${fk.w.toFixed(3)} Pa de=${fk.de.toFixed(3)} fall=${fk.fall.toFixed(2)} tau=${fk.tau.toFixed(0)}`);
      for (const s of SURFACES) {
        const v: number[] = [];
        const modes = [0, 0, 0];
        for (let k = 0; k < 4000; k++) {
          const h = holdOf(s, fk, hash4(1, k, 0, 0), 0, 0.6);
          v.push(h.ust);
          modes[h.mode]++;
        }
        v.sort((a, b) => a - b);
        console.log(`  ${s.id.padEnd(11)} p10 ${v[400].toFixed(2)} p50 ${v[2000].toFixed(2)} p90 ${v[3600].toFixed(2)}  tilt/slide/lift ${modes.map((m) => (m / 40).toFixed(0)).join('/')}`);
      }
    }
    expect(1).toBe(1);
  });

  it('patch runs', () => {
    for (const wind of ['grid', 'cheap'] as const) {
      for (const surf of ['copy', 'glossy', 'tape', 'watercolor', 'wetglue']) {
        const row: string[] = [];
        for (const strength of ['gentle', 'normal', 'hard'] as const) {
          const card = patchCard(surf);
          const d = sprinkle(card, 5);
          const before = countBySurface(d, card);
          const t0 = performance.now();
          const sim = new Blow2(d, card, { seed: 11, strength, skill: 0.5 }, { wind }).run();
          const ms = performance.now() - t0;
          const after = countBySurface(d, card);
          const tot = (a: Int32Array): number => a.reduce((s, x) => s + x, 0);
          row.push(`${strength} ${((100 * tot(after.loose)) / tot(before.loose)).toFixed(1)}% held ${tot(before.held)}>${tot(after.held)} ${ms.toFixed(0)}ms fs=${(sim.stats.flakeSteps / 1e6).toFixed(2)}M scans=${sim.stats.scans} peak=${sim.stats.peakMoving} sim=${sim.stats.simMs}`);
        }
        console.log(`${wind} ${surf.padEnd(10)} ${row.join(' | ')}`);
      }
    }
    void SURF;
    void depositCounts;
  });

  it('big cards', () => {
    for (const [name, card] of [['surfaces', surfacesCard()], ['letters', lettersCard()]] as const) {
      for (const wind of ['grid', 'cheap'] as const) {
        const d = sprinkle(card, 5);
        const t0 = performance.now();
        const sim = new Blow2(d, card, { seed: 11, strength: 'normal', skill: 0.5 }, { wind });
        const t1 = performance.now();
        sim.run();
        const ms = performance.now() - t1;
        const c = depositCounts(d);
        console.log(`${name} ${wind}: setup ${(t1 - t0).toFixed(0)} ms run ${ms.toFixed(0)} ms; start ${sim.stats.looseAtStart} left ${c.loose}+${c.caught} off ${sim.stats.offCard} ${JSON.stringify(sim.stats)}`);
      }
    }
  });
});
