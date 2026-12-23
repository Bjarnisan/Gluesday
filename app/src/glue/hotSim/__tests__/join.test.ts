import { describe, expect, it } from 'vitest';
import { joinFronts } from '../pressed';

/** Two flat bodies, 0.3 and 0.2 mm high, with `gap` empty columns between them. */
function two(gap: number): { height: Float32Array; w: number; h: number } {
  const w = 30, h = 12, height = new Float32Array(w * h);
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) height[j * w + i] = i < 12 ? 0.3 : i >= 12 + gap ? 0.2 : 0;
  return { height, w, h };
}
const sum = (a: Float32Array): number => a.reduce((s, v) => s + v, 0);

describe('two fronts of molten glue near each other run together (pressed.ts joinFronts)', () => {
  it('a gap of half a millimetre fills to a saddle below the lower front, and the volume stays', () => {
    const { height, w, h } = two(2), before = sum(height), was = Float32Array.from(height);
    const added = joinFronts(height, w, h, 0.25, new Uint8Array(w * h));
    expect(added).toBeGreaterThan(0);
    for (const i of [12, 13]) {
      expect(height[6 * w + i]).toBeGreaterThan(0.12);
      expect(height[6 * w + i]).toBeLessThanOrEqual(0.2);
    }
    expect(Math.abs(sum(height) - before)).toBeLessThan(1e-4 * before);
    // every cell that was no gap gave the same small share, and nothing else happened to it
    const share = height[6 * w + 5] / was[6 * w + 5];
    expect(share).toBeGreaterThan(0.9);
    expect(share).toBeLessThan(1);
    for (let k = 0; k < was.length; k++) if (was[k] > 0) expect(height[k] / was[k]).toBeCloseTo(share, 5);
  });
  it('a gap of a millimetre stays a gap', () => {
    const { height, w, h } = two(4), was = Float32Array.from(height);
    expect(joinFronts(height, w, h, 0.25, new Uint8Array(w * h))).toBe(0);
    expect(Array.from(height)).toEqual(Array.from(was));
  });
  it('a piece is no front: the gap between the film under it and the roll beside it stays as the press left it', () => {
    const { height, w, h } = two(2), covered = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < 12; i++) covered[j * w + i] = 1;
    const was = Float32Array.from(height);
    expect(joinFronts(height, w, h, 0.25, covered)).toBe(0);
    expect(Array.from(height)).toEqual(Array.from(was));
  });
  it('a gap between two free fronts right at a piece\'s side is left alone too, one cell further out it fills', () => {
    const { height, w, h } = two(2), covered = new Uint8Array(w * h);
    // (a piece over the upper rows, its side along row 4)
    for (let j = 0; j < 4; j++) for (let i = 0; i < w; i++) { covered[j * w + i] = 1; height[j * w + i] = 0.06; }
    joinFronts(height, w, h, 0.25, covered);
    expect(height[4 * w + 12]).toBe(0);
    expect(height[6 * w + 12]).toBeGreaterThan(0.12);
    for (let k = 0; k < covered.length; k++) if (covered[k]) expect(height[k]).toBeCloseTo(0.06, 6);
  });
});
