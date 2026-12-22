import { describe, expect, it } from 'vitest';
import { expand, hasGlyph } from '../alphabet';
import { writeText, type WriteOptions } from '../write';

const ALL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ abcdefghijklmnopqrstuvwxyzæøå 0123456789 .,:;!?\'"-–_()/\\&+=*#%@€£$<>°♥★☺ ' +
  'ÉÈÊËÁÀÂÄÃÍÌÎÏÓÒÔÖÕÚÙÛÜÝÑÇŠŽ éèêëáàâäãíìîïóòôöõúùûüýÿñçšžčřěőűąęłśźżŁĐđÞþÐðŒœß ¿¡ “”’‘…—«»';

const opts = (text: string, skill: number, seed = 1): WriteOptions => ({
  text, skill, seed, handSeed: 7, tool: 'felt', sizeMm: 8, maxWidthMm: 130, align: 'center',
  letterSpacing: 0.08, lineSpacing: 1.35, wonkiness: 0.4, colorOf: () => '#222222',
});
const typed = (t: string) => [...t.normalize('NFC')].map((c) => expand(c)).join('').replace(/\s/g, '');

describe('handwriting', () => {
  it('has its own shape for every character it promises', () => {
    const missing = [...ALL.replace(/\s/g, '')].filter((c) => ![...expand(c)].every(hasGlyph));
    expect(missing).toEqual([]);
  });

  it('never loses a character, at any skill, also unknown ones', () => {
    const text = 'Grandma, merry Christmas from me! 中 ß ' + ALL;
    for (const skill of [0, 0.25, 0.5, 0.75, 1])
      for (let seed = 1; seed <= 20; seed++) {
        const w = writeText(opts(text, skill, seed));
        expect(w.lines.join('')).toBe(typed(text));
      }
  });

  it('every written letter has ink of a readable size, even at Daycare', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const w = writeText(opts('rmrmrm', 0, seed));
      expect(w.strokes.length).toBeGreaterThanOrEqual(6);
      for (const s of w.strokes.filter((s) => s.points.length > 3)) {
        const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
        expect(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeGreaterThan(0.8);
      }
    }
  });

  it('breaks long text into lines that fit, also a single very long word', () => {
    const w = writeText(opts('We wish you a very merry Christmas and a happy new year, dear Grandma and Grandpa', 0.5));
    expect(w.lines.length).toBeGreaterThan(1);
    expect(w.box[2] - w.box[0]).toBeLessThan(145);
    const long = writeText(opts('a'.repeat(120), 0.5));
    expect(long.lines.length).toBeGreaterThan(2);
    expect(long.box[2] - long.box[0]).toBeLessThan(145);
  });

  it('stays on the card: more lines first, then a child crams smaller letters at the end', () => {
    const text = 'We wish you a very merry Christmas and a happy new year, dear Grandma and Grandpa. '.repeat(4);
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      const w = writeText({ ...opts(text, skill), maxHeightMm: 140 });
      expect(w.box[3] - w.box[1]).toBeLessThanOrEqual(140);
      expect(w.lines.join('')).toBe(typed(text));
      const [last, first] = w.squeeze;
      if (skill === 0) expect(last).toBeLessThan(first);
      if (skill >= 0.75) expect(last).toBe(first);
    }
    // a short message is not squeezed
    expect(writeText({ ...opts('Hei', 0), maxHeightMm: 140 }).squeeze).toEqual([1, 1]);
  });

  it('writes calligraphy from Master upwards: a broad nib and joined letters', () => {
    const at = (skill: number) => writeText(opts('minimum', skill)).strokes;
    expect(at(0.5).some((s) => s.nib)).toBe(false);
    expect(at(0.75).every((s) => s.clean !== true)).toBe(true);
    expect(at(0.75).some((s) => s.nib)).toBe(true);
    expect(at(1).every((s) => s.clean)).toBe(true);
  });

  it('is the same every time, and steadier with skill', () => {
    expect(writeText(opts('Hei på deg', 0.25))).toEqual(writeText(opts('Hei på deg', 0.25)));
    expect(writeText(opts('Hei', 0)).box[3] - writeText(opts('Hei', 0)).box[1]).toBeGreaterThan(writeText(opts('Hei', 1)).box[3] - writeText(opts('Hei', 1)).box[1]);
  });
});
