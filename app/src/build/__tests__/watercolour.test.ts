import { describe, expect, it } from 'vitest';
import { applyWatercolourPrint, boxRadiusFor } from '../watercolour';
import { getInkBleed } from '../../model/papers';

function tile(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const left = x < w / 2;
      d[i] = left ? 20 : 230; d[i + 1] = left ? 120 : 40; d[i + 2] = left ? 40 : 40; d[i + 3] = 255;
    }
  return d;
}

describe('watercolour print', () => {
  it('only the watercolour paper has an ink-bleed row', () => {
    expect(getInkBleed('watercolor')).toBeDefined();
    for (const id of ['cardstock', 'printer', 'matte-photo', 'glossy-photo', 'magazine', 'tissue', 'construction', 'kraft'] as const) expect(getInkBleed(id)).toBeUndefined();
  });
  it('is deterministic and keeps alpha', () => {
    const p = getInkBleed('watercolor')!;
    const a = tile(64, 32), b = tile(64, 32);
    applyWatercolourPrint(a, 64, 32, 5, 9, 12, 77, [245, 240, 230], p);
    applyWatercolourPrint(b, 64, 32, 5, 9, 12, 77, [245, 240, 230], p);
    expect(Array.from(a)).toEqual(Array.from(b));
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
  });
  it('softens a hard edge, mutes chroma and keeps the sides apart', () => {
    const p = getInkBleed('watercolor')!;
    const d = tile(64, 32);
    const row = 16 * 64 * 4;
    const jump0 = Math.abs(d[row + 31 * 4] - d[row + 32 * 4]);
    applyWatercolourPrint(d, 64, 32, 0, 0, 12, 3, [245, 240, 230], p);
    const jump1 = Math.abs(d[row + 31 * 4] - d[row + 32 * 4]);
    expect(jump1).toBeLessThan(jump0 * 0.7);
    // far from the edge the pure green lost saturation
    const i = row + 8 * 4;
    expect(Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])).toBeLessThan(100);
    expect(d[row + 8 * 4 + 1]).toBeGreaterThan(d[row + 8 * 4]);
  });
  it('box radius grows with sigma', () => {
    expect(boxRadiusFor(0)).toBe(0);
    expect(boxRadiusFor(6)).toBeGreaterThan(boxRadiusFor(2));
  });
});
