import { describe, expect, it } from 'vitest';
import { decodeBurn, emptyGrid, encodeBurn, normalizeBurn, sampleBurn } from '../../model/burn';
import { blackStrip, holeFar, joinedGone, joinedScorch, lipMm } from '../meet';

/** A card 40 x 40 mm, one cell to half a mm and one unit to a mm, with a round hole of 6 mm radius in the middle. */
function card() {
  const g = emptyGrid(0, 0, 0.5, 80, 80);
  for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) if (Math.hypot(i * 0.5 + 0.25 - 20, j * 0.5 + 0.25 - 20) < 6) g.gone[j * 80 + i] = 255;
  return encodeBurn(g);
}

const lips = (skill: number): number[] => Array.from({ length: 900 }, (_, i) => lipMm((i % 30) * 2.3, Math.floor(i / 30) * 2.3, skill, 7));

describe('glued paper burns as one thicker sheet with the card', () => {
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

  it('has no hole where the card has none, and nothing comes back while the hole grows', () => {
    // (no card hole: far away)
    expect(joinedGone(99, 1)).toBe(0);
    expect(joinedGone(0, 0)).toBeGreaterThan(0.9);
    expect(joinedGone(3, 0.5)).toBe(0);
    // the card's hole only grows, so a spot only ever gets nearer to it, and hotter: gone and brown never fall
    let gone = 0, brown = 0;
    for (let step = 0; step <= 40; step++) {
      const g = joinedGone(8 - step * 0.2, 0.7), b = joinedScorch(step / 40, Math.min(1, step / 10), 8 - step * 0.2);
      expect(g).toBeGreaterThanOrEqual(gone);
      expect(b).toBeGreaterThanOrEqual(brown);
      (gone = g), (brown = b);
    }
    // (its own flame alone browns it, but does not char it black)
    expect(joinedScorch(0, 1, 0)).toBeLessThan(0.5);
    expect(joinedScorch(0, 1, 99)).toBeLessThan(joinedScorch(0, 1, 0));
  });

  it('blackens the card just beside its hole, and only under paper', () => {
    const made = decodeBurn(blackStrip(card(), () => true, holeFar(card(), 1)!, 1, 1, 7));
    expect(sampleBurn(made, made.scorch, 26, 20)).toBeGreaterThan(0.85);
    expect(sampleBurn(made, made.scorch, 31, 20)).toBe(0);
    const none = blackStrip(card(), () => false, holeFar(card(), 1)!, 1, 1, 7);
    expect(Math.max(...decodeBurn(none).scorch)).toBe(0);
  });

  it('keeps the mark of such a map through a file', () => {
    expect(normalizeBurn({ ...card(), met: 1 })!.met).toBe(1);
    expect(normalizeBurn(card())!.met).toBeUndefined();
  });
});
