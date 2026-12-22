import { describe, expect, it } from 'vitest';
import { compose, jingleBells, pluckHoles, punch, type CardPiece } from '../tune';
import { toothSamples, wav } from '../comb';

const box = { x0: 0, x1: 100, y0: 0, y1: 100 };
const piece = (id: string, ring: [number, number][]): CardPiece => ({ id, ring, material: 'card', color: '#fff' });
const tree = piece('tree', [[50, 10], [90, 90], [10, 90]]);
const ball = piece('ball', [[20, 40], [80, 40], [80, 90], [20, 90]]);

describe('music box', () => {
  it('a different card plays a different tune, the same card the same one', () => {
    expect(compose([tree], box)).toEqual(compose([tree], box));
    expect(compose([tree], box)).not.toEqual(compose([ball], box));
  });
  it('a clean punch plays exactly what was written', () => {
    const notes = jingleBells();
    const plucks = pluckHoles(punch(notes, 1));
    expect(plucks.map((p) => [p.t, p.row])).toEqual(notes.map((n) => [n.t, n.row]));
  });
  it('a young hand doubles notes and misses the time', () => {
    const notes = jingleBells();
    const plucks = pluckHoles(punch(notes, 0));
    expect(plucks.length).toBeGreaterThan(notes.length * 1.15);
    expect(plucks.some((p) => Math.abs(p.t - Math.round(p.t)) > 0.2)).toBe(true);
    expect(plucks.every((p) => p.row >= 0 && p.row <= 14)).toBe(true);
  });
  it('a tooth dies away and a WAV has its header', () => {
    const s = toothSamples(7, 'card', 0);
    const rms = (a: number) => Math.sqrt(s.slice(a, a + 2400).reduce((x, v) => x + v * v, 0) / 2400);
    expect(rms(48000)).toBeLessThan(rms(2400) * 0.3);
    expect(wav(s).length).toBe(44 + s.length * 2);
  });
});
