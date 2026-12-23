import { describe, expect, it } from 'vitest';
import { feltOf } from './felt';
import { MATTER } from './table';

describe('felt', () => {
  const many = (smooth: boolean): number[] => Array.from({ length: 200 }, (_, k) => feltOf(k / 9973, smooth));
  it('no two sheets have it equally strong, and none has hardly any', () => {
    for (const smooth of [true, false]) {
      const v = many(smooth);
      expect(Math.min(...v)).toBeGreaterThan(0.5);
      expect(Math.max(...v)).toBeGreaterThan(1.6 * Math.min(...v));
      expect(feltOf(0.3, smooth)).toBe(feltOf(0.3, smooth));
    }
  });
  it('no sheet of card or office paper comes out like watercolour paper', () => {
    const least = Math.min(...many(false)) * MATTER.cotton.felt[0], most = Math.max(...many(true));
    for (const m of [MATTER.card, MATTER.plain]) {
      expect(m.smooth).toBe(true);
      expect(most * m.felt[0]).toBeLessThan(0.8 * least);
    }
  });
});
