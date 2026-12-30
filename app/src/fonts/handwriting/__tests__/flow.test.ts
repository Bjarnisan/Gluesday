import { describe, expect, it } from 'vitest';
import { expand } from '../alphabet';
import { writeText, type WriteOptions } from '../write';

const ALL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ abcdefghijklmnopqrstuvwxyzæøå 0123456789 .,:;!?\'"-–_()/\\&+=*#%@€£$<>°♥★☺ ' +
  'ÉÈÊËÁÀÂÄÃÍÌÎÏÓÒÔÖÕÚÙÛÜÝÑÇŠŽ éèêëáàâäãíìîïóòôöõúùûüýÿñçšžčřěőűąęłśźżŁĐđÞþÐðŒœß ¿¡';

const opts = (text: string, skill: number, seed = 1): WriteOptions => ({
  text, skill, seed, handSeed: 7, tool: 'felt', sizeMm: 8, maxWidthMm: 130, align: 'center',
  letterSpacing: 0.08, lineSpacing: 1.35, wonkiness: 0.4, colorOf: () => '#222222', flow: 1,
});
const typed = (t: string) => [...t.normalize('NFC')].map((c) => expand(c)).join('').replace(/\s/g, '');
const spread = (v: number[]) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean;
};

describe('handwriting of the flowing hand', () => {
  it('never loses a character, at any skill', () => {
    for (const skill of [0, 0.25, 0.5, 0.75, 1])
      for (let seed = 1; seed <= 5; seed++) expect(writeText(opts(ALL, skill, seed)).lines.join('')).toBe(typed(ALL));
  });

  it('every point is a number with a weight and a breadth within reason', () => {
    for (const skill of [0, 0.5, 1])
      for (const s of writeText(opts(ALL, skill)).strokes)
        for (const p of s.points) {
          expect(p.every(Number.isFinite)).toBe(true);
          expect(p[2]).toBeGreaterThan(0);
          expect(p[2]).toBeLessThanOrEqual(1);
          if (p[3] !== undefined) expect(p[3]).toBeGreaterThan(0.3);
        }
  });

  it('bears down unevenly along a stroke, and a child more evenly than a grown writer', () => {
    const widths = (skill: number) => writeText(opts('minimum hello', skill)).strokes.flatMap((s) => s.points.filter((p) => p.length === 4).map((p) => p[3]));
    expect(spread(widths(0.5))).toBeGreaterThan(0.07);
    expect(spread(widths(0.25))).toBeLessThan(spread(widths(0.5)));
  });

  it('writes a letter differently each time, except the flawless hand', () => {
    const shapes = (skill: number) => writeText(opts('o o o', skill)).strokes.map((s) => Math.max(...s.points.map((p) => p[0])) - Math.min(...s.points.map((p) => p[0])));
    expect(spread(shapes(0.5))).toBeGreaterThan(0.01);
    expect(spread(shapes(1))).toBeLessThan(1e-6);
  });

  it('keeps the pen down between letters from the practised hand, not from a child', () => {
    const count = (skill: number) => writeText(opts('minimum', skill)).strokes.length;
    expect(count(0.75)).toBeLessThan(count(0.25));
  });

  it('is the same every time', () => {
    expect(writeText(opts('Hei på deg', 0.25))).toEqual(writeText(opts('Hei på deg', 0.25)));
  });
});
