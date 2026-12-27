import { describe, expect, it } from 'vitest';
import { STREW, strewAt } from '../glitterStrew';
import { GLITTER_GLUE as G } from '../markLook';

/** The covered share in windows as long as a line is wide (2.6 mm), along a line of 130 mm, seen straight from above. */
function windows(y0: number): number[] {
  const wide = Math.round(2.6 / G.flakeMm), STEPS = 6;
  return Array.from({ length: 50 }, (_, w) => {
    let n = 0;
    for (let j = 0; j < wide * STEPS; j++)
      for (let i = 0; i < wide * STEPS; i++) {
        const x = 2048 + w * wide + (i + 0.5) / STEPS, y = y0 + (j + 0.5) / STEPS;
        if ([...Array(STREW.layers).keys()].some((l) => strewAt(x, y, l, G.few))) n++;
      }
    return n / (wide * STEPS) ** 2;
  });
}

describe('the flakes of new glitter glue', () => {
  it('are strewn evenly: no bare window, no gathering, the spread of pure chance', () => {
    for (const y0 of [2048, 2311.4]) {
      const s = windows(y0), mean = s.reduce((a, b) => a + b) / s.length;
      const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length);
      // by chance alone: three layers, in each a share `few` of the 169 places of a window, a flake covering about half a place
      const layer = 0.51 * Math.sqrt((G.few * (1 - G.few)) / 169), chance = Math.sqrt(3) * layer * (1 - 0.51 * G.few) ** 2;
      expect(mean).toBeGreaterThan(0.3);
      expect(mean).toBeLessThan(0.5);
      expect(sd).toBeLessThan(1.4 * chance);
      expect(sd).toBeGreaterThan(0.5 * chance);
      expect(Math.min(...s)).toBeGreaterThan(0.7 * mean);
      expect(Math.max(...s)).toBeLessThan(1.3 * mean);
    }
  });
});
