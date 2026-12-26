/**
 * The quick hot-glue shape is shown first and the slow one is swapped in when it is ready: they must look alike, or the
 * owner sees a jump. Held here on a small fixed sample (a dot, a short line, a bent line and an arc per level); the wide
 * measure with a held-back set is tests/hotglue/match.mjs. Overlap = cells over 0.1 mm thick in both, over cells in either.
 */
import { describe, expect, it } from 'vitest';
import { SKILL_LADDER } from '../../../model/skill';
import { solveStrokeQuick, solveStrokeSlow, strokeJob, type StrokeShape } from '../stroke';

const arc = (r: number, a0: number, a1: number): [number, number][] => Array.from({ length: 16 }, (_, k) => { const a = a0 + ((a1 - a0) * k) / 15; return [r * Math.cos(a), r * Math.sin(a)]; });
const SAMPLE: { pts: [number, number][]; w: number }[] = [
  { pts: [[0, 0]], w: 4 },
  { pts: [[0, 0], [11, 5]], w: 3.5 },
  { pts: [[0, 0], [15, -3], [22, 8]], w: 4.5 },
  { pts: arc(14, 0.3, 2.4), w: 3 },
];
/** What each level reaches on this sample, a little under what was measured (0.902, 0.903, 0.924, 0.911), so another machine's arithmetic cannot tip it. GLU-164 aims at 0.9 everywhere; over many strokes Daycare is at 0.86. */
const FLOOR: Record<string, number> = { daycare: 0.88, kindergarten: 0.88, weekend: 0.9, master: 0.89, god: 0.9 };

function overlap(q: StrokeShape, s: StrokeShape): number {
  let and = 0, or = 0;
  for (let k = 0; k < s.height.length; k++) { const a = q.height[k] > 0.1, b = s.height[k] > 0.1; if (a && b) and++; if (a || b) or++; }
  return or ? and / or : 1;
}

describe('the quick hot-glue shape looks like the slow one', () => {
  it.each(SKILL_LADDER.map((l) => [l.id, l.value] as const))('at %s', (id, skill) => {
    const got = SAMPLE.map(({ pts, w }, n) => {
      const { job } = strokeJob(pts, w, skill, 31 + 7 * n), q = solveStrokeQuick(job), s = solveStrokeSlow(job);
      expect([q.w, q.h]).toEqual([s.w, s.h]);
      return overlap(q, s);
    });
    const mean = got.reduce((a, b) => a + b, 0) / got.length;
    expect(mean, `${id}: ${got.map((v) => v.toFixed(3)).join(', ')}`).toBeGreaterThanOrEqual(FLOOR[id]);
  }, 300_000);
});
