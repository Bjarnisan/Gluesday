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
    const { height, w, h } = two(2), before = sum(height);
    const added = joinFronts(height, w, h, 0.25, new Uint8Array(w * h));
    expect(added).toBeGreaterThan(0);
    for (const i of [12, 13]) {
      expect(height[6 * w + i]).toBeGreaterThan(0.12);
      expect(height[6 * w + i]).toBeLessThanOrEqual(0.2);
    }
    expect(Math.abs(sum(height) - before)).toBeLessThan(1e-4 * before);
  });
  it('a gap of a millimetre stays a gap', () => {
    const { height, w, h } = two(4), was = Float32Array.from(height);
    expect(joinFronts(height, w, h, 0.25, new Uint8Array(w * h))).toBe(0);
    expect(Array.from(height)).toEqual(Array.from(was));
  });
  it('the gap between the film under a piece and the roll beside it fills by the roll, not by the thin film', () => {
    const { height, w, h } = two(2), covered = new Uint8Array(w * h);
    // (the left body is the film under a piece, 0.06 mm; the right one the roll, 0.2 mm)
    for (let j = 0; j < h; j++) for (let i = 0; i < 12; i++) { covered[j * w + i] = 1; if (height[j * w + i] > 0) height[j * w + i] = 0.06; }
    joinFronts(height, w, h, 0.25, covered);
    for (const i of [12, 13]) expect(height[6 * w + i]).toBeGreaterThan(0.14);
    expect(height[6 * w + 11]).toBeCloseTo(0.06, 6);
  });
  it('nothing changes under a piece', () => {
    const { height, w, h } = two(2), covered = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < 14; i++) covered[j * w + i] = 1;
    const was = Float32Array.from(height);
    joinFronts(height, w, h, 0.25, covered);
    for (let k = 0; k < covered.length; k++) if (covered[k]) expect(height[k]).toBe(was[k]);
  });
});
