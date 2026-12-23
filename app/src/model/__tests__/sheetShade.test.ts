import { describe, expect, it } from 'vitest';
import { PAPER } from '../paperColours';
import { sheetAmount, sheetColour } from '../pulp';

const lab = (hex: string): number[] => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const cards = Array.from({ length: 200 }, (_, i) => `card-${i}`);
const off = (skill: number, colour: string): number[] => cards.map((c) => Math.hypot(...lab(sheetColour(c, 'construction', colour, skill)).map((v, i) => v - lab(colour)[i])));
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('sheets of one colour differ', () => {
  it('the best hands have exactly none', () => {
    for (const colour of Object.values(PAPER)) for (const skill of [0.99, 1]) expect(sheetColour('card', 'construction', colour, skill)).toBe(colour);
  });

  it('daycare most, then less and less; never enough to be a fault', () => {
    for (const colour of [PAPER.red, PAPER.brightGreen, PAPER.brightBlue, PAPER.brightYellow, PAPER.black]) {
      const by = [0, 0.25, 0.5, 0.75].map((s) => mean(off(s, colour)));
      expect(by[0]).toBeGreaterThan(by[1]);
      expect(by[1]).toBeGreaterThan(by[2]);
      expect(by[2]).toBeGreaterThan(by[3]);
      expect(by[0]).toBeGreaterThan(2);
      expect(by[2]).toBeLessThan(2.5);
      expect(Math.max(...off(0, colour))).toBeLessThan(15);
    }
  });

  it('is the same every time, and differs from card to card and from paper to paper', () => {
    const at = (card: string, paper: 'construction' | 'tissue' = 'construction') => sheetColour(card, paper, PAPER.red, 0);
    expect(at('a')).toBe(at('a'));
    expect(new Set(cards.map((c) => at(c))).size).toBeGreaterThan(100);
    expect(cards.filter((c) => at(c) !== at(c, 'tissue')).length).toBeGreaterThan(150);
  });

  it('leaves white paper and metal alone', () => {
    for (const white of ['#ffffff', '#f7f3ea', '#f4efe2', '#e0e0e0']) expect(cards.map((c) => sheetColour(c, 'construction', white, 0)).every((h) => h === white)).toBe(true);
    expect(sheetColour('a', 'foil', PAPER.red, 0)).toBe(PAPER.red);
  });

  it('newer papers: watercolour as watercolour, fine writing paper less, grey board hardly any, their whites untouched', () => {
    const by = (paper: 'construction' | 'laid' | 'linen' | 'greyboard' | 'watercolor-smooth' | 'watercolor-rough', colour: string): number =>
      mean(cards.map((c) => Math.hypot(...lab(sheetColour(c, paper, colour, 0)).map((v, i) => v - lab(colour)[i]))));
    expect(by('laid', PAPER.red)).toBeLessThan(by('construction', PAPER.red));
    expect(by('linen', PAPER.red)).toBeLessThan(by('construction', PAPER.red));
    expect(by('greyboard', '#9a9994')).toBeLessThan(0.5);
    for (const [paper, white] of [['laid', '#f4eee0'], ['linen', '#f6f4ee'], ['watercolor-smooth', '#f8f4ea'], ['watercolor-rough', '#f8f4ea']] as const)
      expect(cards.every((c) => sheetColour(c, paper, white, 0) === white)).toBe(true);
  });

  it('the amounts run smoothly between the steps of the ladder', () => {
    expect(sheetAmount(0.125).L).toBeCloseTo(1.75);
    expect(sheetAmount(-1)).toEqual(sheetAmount(0));
  });
});
