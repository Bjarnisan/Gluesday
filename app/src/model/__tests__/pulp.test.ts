import { describe, expect, it } from 'vitest';
import { flocShare, grainOf, natureOf, undyed, whiteOf, whiteTint } from '../pulp';

type V3 = [number, number, number];
const RED: V3 = [0.5, 0.03, 0.03], BLUE: V3 = [0.03, 0.08, 0.4], YELLOW: V3 = [0.85, 0.55, 0.03], GREEN: V3 = [0.03, 0.25, 0.08], WHITE: V3 = [0.85, 0.85, 0.84];

describe('every sheet of paper is its own', () => {
  it('pieces from one sheet share it; another colour, paper or card is another sheet', () => {
    const a = natureOf('7', 'construction', RED);
    expect(natureOf('7', 'construction', [...RED])).toEqual(a);
    for (const b of [natureOf('7', 'construction', BLUE), natureOf('7', 'cardstock', RED), natureOf('8', 'construction', RED)]) expect(b).not.toEqual(a);
  });
  it('coated paper has none, and printer paper differs less than construction paper', () => {
    expect(natureOf('7', 'glossy', RED)).toBeUndefined();
    const spread = (paper: string): number => { const v = Array.from({ length: 60 }, (_, s) => natureOf(String(s), paper, WHITE)!.grain); return Math.max(...v) - Math.min(...v); };
    expect(spread('printer')).toBeLessThan(0.7 * spread('construction'));
  });
  it('grain shows more on blue than on green, more on green than on yellow', () => {
    expect(grainOf(GREEN)).toBeGreaterThan(1.3 * grainOf(YELLOW));
    expect(grainOf(BLUE)).toBeGreaterThan(grainOf(GREEN) + 0.2);
    expect(grainOf(WHITE)).toBe(1);
    for (let h = 0; h < 360; h += 5) {
      const c = [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 0.5 - 0.45 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }) as unknown as V3;
      expect(grainOf(c)).toBeGreaterThan(0.7);
      expect(grainOf(c)).toBeLessThan(1.6);
    }
  });
});

describe('uneven pulp', () => {
  const mean = (paper: string, c: V3): number => Array.from({ length: 60 }, (_, s) => natureOf(String(s), paper, c)!.floc).reduce((a, b) => a + b, 0) / 60;
  it('as in the photos: green and blue most, red less, orange and yellow little; card less than construction paper', () => {
    expect(mean('construction', GREEN)).toBeGreaterThan(0.028);
    expect(mean('construction', GREEN)).toBeLessThan(0.045);
    expect(mean('construction', BLUE)).toBeGreaterThan(1.2 * mean('construction', RED));
    expect(mean('construction', RED)).toBeGreaterThan(1.4 * mean('construction', YELLOW));
    expect(mean('cardstock', GREEN)).toBeLessThan(0.9 * mean('construction', GREEN));
  });
});

describe('white paper', () => {
  const COPY: V3 = [0.94, 0.94, 0.91], CARD: V3 = [0.92, 0.9, 0.82];
  const shades = (paper: string, c: V3): number[] => Array.from({ length: 300 }, (_, s) => whiteOf(paper, c, s)!.shade);
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
  it('two pieces are rarely the same white; copy paper is bluer than card, drawing paper warmer', () => {
    expect(whiteOf('cardstock', CARD, 7)).toEqual(whiteOf('cardstock', CARD, 7));
    const card = shades('cardstock', CARD);
    expect(card.filter((v, k) => k > 0 && Math.abs(v - card[k - 1]) < 0.002).length).toBeLessThan(30);
    expect(mean(shades('printer', COPY))).toBeLessThan(mean(card) - 0.015);
    expect(mean(shades('watercolor', CARD))).toBeGreaterThan(mean(card) + 0.015);
  });
  it('is as light as before, and never far from white', () => {
    for (const v of [...shades('printer', COPY), ...shades('watercolor', CARD)]) {
      const [r, g, b] = whiteTint(v);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 3);
      expect(Math.abs(v)).toBeLessThanOrEqual(0.06);
    }
  });
  it('is only for paper without a colour, and not for coated paper', () => {
    for (const c of [RED, BLUE, YELLOW, GREEN, [0.9, 0.5, 0.6], [0.03, 0.03, 0.03]] as V3[]) expect(undyed(c)).toBeLessThan(0.01);
    expect(undyed(CARD)).toBeCloseTo(1, 6);
    expect(whiteOf('construction', RED, 1)).toBeUndefined();
    expect(whiteOf('glossy-photo', COPY, 1)).toBeUndefined();
  });
  it('dye makes the clouds of a coloured sheet: a white one has little of them', () => {
    const n = natureOf('a', 'construction', GREEN)!;
    expect(flocShare(n, 0.2)).toBeCloseTo(n.floc, 9);
    expect(flocShare(n, 0.9)).toBeLessThan(0.12 * n.floc);
  });
});
