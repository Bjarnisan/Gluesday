/** What lies under paper that burnt through is char (burn/layered.ts). */
import { describe, expect, it } from 'vitest';
import { decodeBurn, emptyGrid, encodeBurn, sampleBurn } from '../../model/burn';
import { underChar } from '../layered';

const map = (fill: (x: number, y: number) => [number, number]) => {
  const g = emptyGrid(0, 0, 2, 100, 100);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) [g.scorch[j * g.w + i], g.gone[j * g.w + i]] = fill(2 * i + 1, 2 * j + 1);
  return encodeBurn(g);
};
const at = (m: ReturnType<typeof map>, x: number, y: number): number => { const g = decodeBurn(m); return sampleBurn(g, g.scorch, x, y); };
const IDENTITY = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

describe('paper under a burnt-through piece', () => {
  // the card scorched all over, the piece over it burnt away in a disc
  const card = map(() => [100, 0]), piece = map((x, y) => [200, Math.hypot(x - 100, y - 100) < 40 ? 255 : 0]);
  const under = underChar(card, [{ map: piece, matrix: IDENTITY }], 5);

  it('is char where the piece is gone, and as it was elsewhere', () => {
    let least = 1;
    for (let x = 75; x < 126; x += 3) least = Math.min(least, at(under, x, 100));
    expect(least).toBeGreaterThan(0.64);
    expect(at(under, 20, 20)).toBeCloseTo(100 / 255, 2);
  });
  it('opens no hole and leaves the saved marks alone', () => {
    expect(decodeBurn(under).gone.some((v) => v > 0)).toBe(false);
    expect(at(card, 100, 100)).toBeCloseTo(100 / 255, 2);
  });
  it('is the same object for the same things, and the card itself where nothing lies on it', () => {
    expect(underChar(card, [{ map: piece, matrix: IDENTITY }], 5)).toBe(under);
    expect(underChar(card, [], 5)).toBe(card);
    expect(underChar(card, [{ map: map(() => [50, 0]), matrix: IDENTITY }], 5)).toBe(card);
  });
});
