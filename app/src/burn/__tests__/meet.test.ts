import { describe, expect, it } from 'vitest';
import { decodeBurn, emptyGrid, encodeBurn, normalizeBurn, sampleBurn } from '../../model/burn';
import { blackStrip, holeFar, lipMm, meet, throughCells } from '../meet';

/** A card 40 x 40 mm, one cell to half a mm and one unit to a mm, with a round hole of 6 mm radius in the middle. */
function card() {
  const g = emptyGrid(0, 0, 0.5, 80, 80);
  for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) if (Math.hypot(i * 0.5 + 0.25 - 20, j * 0.5 + 0.25 - 20) < 6) g.gone[j * 80 + i] = 255;
  return encodeBurn(g);
}

const lips = (skill: number): number[] => Array.from({ length: 900 }, (_, i) => lipMm((i % 30) * 2.3, Math.floor(i / 30) * 2.3, skill, 7));

describe('two sheets burnt through meet at their edges', () => {
  it('God-like leaves both edges the same; an uneven hand leaves a narrow strip, here and there none', () => {
    expect(Math.max(...lips(1))).toBe(0);
    const weekend = lips(0.5).sort((a, b) => a - b);
    expect(weekend[0]).toBe(0);
    expect(weekend[450]).toBeGreaterThan(0.1);
    expect(weekend[450]).toBeLessThan(1.2);
    // (the rare wider spot)
    expect(weekend[899]).toBeGreaterThan(1.2);
    expect(weekend[899]).toBeLessThanOrEqual(3.2);
    const mean = (s: number): number => lips(s).reduce((a, b) => a + b, 0) / 900;
    expect(mean(0)).toBeGreaterThan(mean(0.75));
  });

  it('draws the upper hole from the card hole: paper a little past its edge, hole inside it', () => {
    const far = holeFar(card(), 1)!;
    const near = new Uint8Array(80 * 80).fill(1);
    const m = meet({ w: 80, cellPx: 0.5, mmPerPx: 1, skill: 1, seed: 7, near, far });
    // (the upper sheet had burnt 4 mm further than the card: that comes back)
    expect(m.piece(20 + 8, 20, [1, 1, 0])[1]).toBe(0);
    expect(m.piece(20 + 4, 20, [1, 0, 0])[1]).toBeGreaterThan(0.9);
    // (control: away from the holes that met nothing is touched)
    const off = meet({ w: 80, cellPx: 0.5, mmPerPx: 1, skill: 1, seed: 7, near: new Uint8Array(80 * 80), far });
    expect(off.piece(28, 20, [1, 1, 0])).toEqual([1, 1, 0]);
  });

  it('only a new hole that goes through both counts', () => {
    const all = Array.from({ length: 400 }, (_, i) => i);
    const hole = (i: number): boolean => i % 20 < 12 && i < 240;
    expect(throughCells(20, 20, 1, all, hole, hole, () => true)).not.toBeNull();
    expect(throughCells(20, 20, 1, all, hole, () => false, () => true)).toBeNull();
    expect(throughCells(20, 20, 1, all, hole, hole, () => false)).toBeNull();
  });

  it('blackens the card just beside its hole, and only under paper', () => {
    const made = decodeBurn(blackStrip(card(), () => true, holeFar(card(), 1)!, 1, 1, 7));
    expect(sampleBurn(made, made.scorch, 26, 20)).toBeGreaterThan(0.85);
    expect(sampleBurn(made, made.scorch, 31, 20)).toBe(0);
    const none = blackStrip(card(), () => false, holeFar(card(), 1)!, 1, 1, 7);
    expect(Math.max(...decodeBurn(none).scorch)).toBe(0);
  });

  it('keeps the mark of a met map through a file', () => {
    expect(normalizeBurn({ ...card(), met: 1 })!.met).toBe(1);
    expect(normalizeBurn(card())!.met).toBeUndefined();
  });
});
