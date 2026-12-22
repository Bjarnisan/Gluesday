import { describe, expect, it } from 'vitest';
import { peakOf, SR } from '../../sound/dsp';
import { integrated } from '../../sound/loudness';
import { CEILING, FILM_LUFS } from '../../sound/mix';
import { playBox, toothSamples } from '../comb';
import { compose, cranking, punch, ROW_HZ, when, wrongNotes, type Piece } from '../tune';

const rect = (id: string, x0: number, y0: number, x1: number, y1: number): Piece => ({ id, material: 'card', ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const tree: Piece = { id: 'tree', material: 'card', ring: [[0.5, 0.1], [0.8, 0.8], [0.2, 0.8]] };
/** A hundred small letters in ten lines. */
const letters = Array.from({ length: 100 }, (_, i) => rect(`l${i}`, 0.08 + (i % 10) * 0.085, 0.08 + Math.floor(i / 10) * 0.085, 0.13 + (i % 10) * 0.085, 0.13 + Math.floor(i / 10) * 0.085));
const CARDS: [string, Piece[][]][] = [['empty', [[]]], ['one tree', [[tree]]], ['a hundred letters', [letters]], ['four pages', [[tree], [letters[0], letters[55]], [rect('a', 0.1, 0.3, 0.9, 0.6)], [rect('b', 0.4, 0.4, 0.6, 0.6)]]]];

/** The strength of one frequency in a signal (Goertzel). */
function power(x: Float32Array, hz: number): number {
  const w = (2 * Math.PI * hz) / SR, c = 2 * Math.cos(w);
  let a = 0, b = 0;
  for (const v of x) [a, b] = [v + c * a - b, a];
  return a * a + b * b - c * a * b;
}

describe('music box', () => {
  it.each(CARDS)('%s: a tune of a sensible length, on the scale, that ends on C', (_name, pages) => {
    const t = compose(pages);
    expect(t.notes.length).toBeGreaterThanOrEqual(8);
    expect(t.notes.length).toBeLessThan(250);
    expect(t.notes.every((n) => n.row >= 0 && n.row <= 14 && ![3, 6, 10, 13].includes(n.row))).toBe(true);
    expect(t.notes.slice(-3).map((n) => n.row).sort((a, b) => a - b)).toEqual([0, 2, 7]);
    // never more than 40 s of film
    expect(cranking(t.end, 0).length / 1000 + 1.8).toBeLessThan(40);
  });

  it('two different cards make two different tunes', () => {
    const tune = (p: Piece[][]) => compose(p).notes.map((n) => `${n.t}:${n.row}`).join();
    expect(tune([[tree]])).not.toBe(tune([letters]));
  });

  it('a young hand punches some notes on the wrong line, God-like none', () => {
    const { notes } = compose([letters]);
    const wrong = (skill: number) => punch(notes, skill, 4).filter((h) => h.wrong).length;
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) expect(wrong(skill)).toBe(wrongNotes(notes.length, skill));
    expect(wrong(0)).toBeGreaterThan(wrong(0.25));
    expect(wrong(0.25)).toBeGreaterThan(wrong(0.5));
    expect(wrong(0.5)).toBeGreaterThan(wrong(1));
    expect(wrong(1)).toBe(0);
    expect(punch(notes, 1, 4).map((h) => [h.t, h.row, h.y])).toEqual(notes.map((n) => [n.t, n.row, n.row]));
  });

  it('every tooth is in tune within 3 cents', () => {
    for (let row = 0; row < ROW_HZ.length; row++) {
      const x = toothSamples(row, 'card', 0).subarray(0, SR);
      const cents = Array.from({ length: 121 }, (_, i) => i / 2 - 30);
      const best = cents.reduce((a, b) => (power(x, ROW_HZ[row] * 2 ** (b / 1200)) > power(x, ROW_HZ[row] * 2 ** (a / 1200)) ? b : a));
      expect(Math.abs(best), `tooth ${row}`).toBeLessThanOrEqual(3);
    }
  });

  it('silent before the crank moves, loud enough, never clipped, no step at either end', () => {
    const t = compose([[tree]]);
    const strip = cranking(t.end, 0.5);
    const strikes = punch(t.notes, 0.5, 4).map((hole) => ({ at: when(strip, hole.t), hole }));
    const speed = Array.from({ length: Math.ceil(strip.length / 10) }, (_, i) => (i > 30 ? 0.2 : 0));
    const [L, R] = playBox(strikes, speed, strip.length / 1000 + 1.8);
    expect(peakOf(L.subarray(0, 0.29 * SR))).toBeLessThan(1e-4);
    expect(Math.max(peakOf(L), peakOf(R))).toBeLessThanOrEqual(CEILING + 1e-6);
    expect(integrated(L, R)).toBeGreaterThan(FILM_LUFS - 2);
    expect(integrated(L, R)).toBeLessThan(FILM_LUFS + 1);
    expect(Math.abs(L[0]) + Math.abs(L[L.length - 1])).toBeLessThan(1e-4);
  });
});
