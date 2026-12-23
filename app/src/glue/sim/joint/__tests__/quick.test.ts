/**
 * The quick joint hot glue (quick.ts) against the slow one (good.ts), which stays the reference.
 * Always: volume, same bytes, and one dab against the slow solver on coarse cells (seconds).
 * With GLUE_QUICK_FULL=1: cases the rule was NOT tuned on (a short line, corners, the human hands; it was tuned on the
 * God-like dab, long line and dots), 0.25 mm cells; and the time of a 10 cm stroke. Minutes. Numbers go to GLUE_QUICK_OUT.
 * (quick.run.test.ts does the same against results of the slow one that were saved earlier.)
 */
import { describe, expect, it } from 'vitest';
import { FLOW_CASES, handFrom, type GlueCase } from '../../bench';
import { DAB } from '../../film/cases';
import { solveGood } from '../good';
import { compare, solveQuick } from '../quick';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const byName = (n: string): GlueCase => FLOW_CASES.find((c) => c.name === n)!;
const SHORT: GlueCase = { name: 'short', what: 'A short line', w: 44, h: 16, hand: handFrom([{ t: 0, x: 8, y: 8 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 1.6, x: 34, trigger: 0.6 }, { t: 1.65, trigger: 0 }, { t: 2, x: 36, z: 1.5 }, { t: 2.4, x: 37, z: 20 }]) };

describe('quick joint hot glue', () => {
  it('keeps the volume and gives the same bytes twice', () => {
    for (const skill of [1, 0.5, 0]) {
      const a = solveQuick(byName('line'), 0.25, { skill, seed: 11 }), b = solveQuick(byName('line'), 0.25, { skill, seed: 11 });
      let v = 0;
      for (let k = 0; k < a.height.length; k++) v += a.height[k];
      expect(Math.abs(v * 0.0625 - a.volumeOut)).toBeLessThan(0.01 * a.volumeOut);
      expect(Array.from(a.height)).toEqual(Array.from(b.height));
    }
  });

  it('a dab stands as high and as wide as the slow one (coarse cells)', () => {
    const s = solveGood(DAB, 0.25, { skill: 1, seed: 11 }), q = solveQuick(DAB, 0.25, { skill: 1, seed: 11 });
    const c = compare(q.height, s.height, s.w, 0.25);
    expect(Math.abs(c.topQuick / c.topSlow - 1)).toBeLessThan(0.1);
    expect(c.outline).toBeLessThan(0.5);
  }, 600_000);

  it.skipIf(!env.GLUE_QUICK_FULL)('cases it was not tuned on, and the time', async () => {
    const out: string[] = [];
    for (const [c, skill] of [[SHORT, 1], [byName('corners'), 1], [byName('line'), 0.5], [byName('dots'), 0.5], [byName('dots'), 0]] as [GlueCase, number][]) {
      const s = solveGood(c, 0.25, { skill, seed: 11 }), q = solveQuick(c, 0.25, { skill, seed: 11 });
      const r = compare(q.height, s.height, s.w, 0.25);
      out.push(`${c.name} skill ${skill}: top quick ${r.topQuick.toFixed(2)} slow ${r.topSlow.toFixed(2)} (${((r.topQuick / r.topSlow - 1) * 100).toFixed(0)} %), outline ${r.outline.toFixed(2)} mm, area quick ${r.areaQuick.toFixed(0)} slow ${r.areaSlow.toFixed(0)} mm2`);
    }
    const stroke: GlueCase = { name: 'stroke10', what: '10 cm', w: 120, h: 20, hand: handFrom([{ t: 0, x: 10, y: 10 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 10 }, { t: 5, x: 110, trigger: 0.6 }, { t: 5.05, trigger: 0 }, { t: 5.5, x: 111, z: 20 }]) };
    for (const cell of [0.25, 0.125]) {
      let best = 1e9;
      for (let k = 0; k < 5; k++) { const t0 = performance.now(); solveQuick(stroke, cell, { skill: 0.5, seed: 3 }); best = Math.min(best, performance.now() - t0); }
      out.push(`10 cm stroke, Weekend crafter, ${cell} mm cells: ${best.toFixed(1)} ms (best of 5)`);
    }
    const fs = env.GLUE_QUICK_OUT;
    if (fs) ((await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(p: string, d: string): void }).writeFileSync(fs, out.join('\n'));
  }, 3 * 3600_000);
});
