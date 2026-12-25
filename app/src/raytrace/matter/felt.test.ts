import { describe, expect, it } from 'vitest';
import { feltOf } from './felt';
import type { RtMaterial } from '../scene';
import { MATTER, matterOf, matterRows } from './table';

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
  it('watercolour paper has a tooth of small bumps, far above card, and handmade paper keeps its own', () => {
    const card = Math.max(...many(true)) * MATTER.card.felt[0], least = Math.min(...many(false));
    for (const m of [MATTER.coldpress, MATTER.rough, MATTER.pressed]) {
      expect(m.pebble).toBe(true);
      expect(least * m.felt[0]).toBeGreaterThan(card);
      expect(m.felt[1]).toBeLessThanOrEqual(0.8);
    }
    expect(matterOf('watercolor', 'front')).toBe('coldpress');
    expect(matterOf('handmade', 'front')).toBe('cotton');
    expect(MATTER.cotton.pebble).toBeUndefined();
    // (what the shader is told: felt.z is -1 for a pebbled sheet)
    const z = (matter: string): number => matterRows([{ color: [1, 1, 1], transmit: 0, thicknessMm: 0.3, matter, paper: { seed: 7 } } as unknown as RtMaterial], ['coarse', 'fine'])[26];
    expect(z('coldpress')).toBe(-1);
    expect(z('cotton')).toBe(0);
    expect(z('card')).toBe(1);
    // (rough paper has round bumps, and no more slope than cold press has)
    expect(z('rough')).toBe(-2);
    expect(MATTER.rough.felt[0]).toBeLessThanOrEqual(MATTER.coldpress.felt[0]);
  });
});
