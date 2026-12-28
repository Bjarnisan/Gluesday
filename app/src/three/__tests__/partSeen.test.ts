// The part of a large film that is painted sharp on screen (render/decals.ts).
import { describe, expect, it } from 'vitest';
import { partSeen } from '../render/decals';

/** A film 100 x 80 mm at 40 dots per mm. */
const rect = [0, 0, 100, 80], w = 4000, h = 3200;

describe('partSeen', () => {
  it('takes the window and a margin, cut at whole blocks', () => {
    const b = partSeen(rect, [40, 30, 50, 40], w, h)!;
    expect(b.every((v) => v % 256 === 0)).toBe(true);
    // (10 mm round the window, and no more than a block beyond that)
    expect(b[0]).toBeLessThanOrEqual(30 * 40);
    expect(b[0]).toBeGreaterThan(30 * 40 - 256);
    expect(b[2]).toBeGreaterThanOrEqual(60 * 40);
    expect(b[2]).toBeLessThan(60 * 40 + 256);
  });

  it('ends where the film ends', () => {
    const b = partSeen(rect, [90, 70, 130, 120], w, h)!;
    expect([b[2], b[3]]).toEqual([w, h]);
  });

  it('is the whole film (null) when the window shows most of it', () => {
    expect(partSeen(rect, [5, 5, 95, 75], w, h)).toBeNull();
  });

  it('is nothing when the window is far from the film', () => {
    expect(partSeen(rect, [200, 30, 220, 40], w, h)).toEqual([0, 0, 0, 0]);
  });
});
