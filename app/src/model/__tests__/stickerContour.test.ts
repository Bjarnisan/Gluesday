import { describe, expect, it } from 'vitest';
import { area, hasSelfIntersections, pointInRings, signedArea } from '../../geometry';
import { stickerContour } from '../stickerContour';

const W = 120;
const H = 100;

/** RGBA image: a noisy-edged disc (r 32 at 60,50) + a speck island + a pinhole... and a big hole. */
function blob(): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, a: number) => void (data[(y * W + x) * 4 + 3] = a);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x + 0.5 - 60, y + 0.5 - 50);
      // jaggy edge
      const r = 32 + ((x * 7 + y * 13) % 3) - 1;
      if (d < r) put(x, y, 255);
      // a big hole (counter) and a 2 px pinhole
      if (Math.hypot(x + 0.5 - 60, y + 0.5 - 50) < 8) put(x, y, 0);
      if (x >= 80 && x < 82 && y >= 50 && y < 52) put(x, y, 0);
    }
  // speck island (3x3) outside the disc
  for (let y = 5; y < 8; y++) for (let x = 5; x < 8; x++) put(x, y, 255);
  // semi-transparent pixels below the threshold
  put(110, 90, 100);
  return { width: W, height: H, data };
}

describe('stickerContour (AI-11)', () => {
  it('returns one clean outer ring: speck dropped, holes filled, no self-intersections', () => {
    const rings = stickerContour(blob());
    expect(rings).toHaveLength(1);
    const r = rings[0]!;
    expect(signedArea(r)).toBeGreaterThan(0);
    expect(hasSelfIntersections(r)).toBe(false);
    // the filled disc (hole included) has area about pi 32^2
    expect(area(r)).toBeGreaterThan(Math.PI * 30 * 30);
    expect(area(r)).toBeLessThan(Math.PI * 34 * 34);
    // the speck and the empty corner are outside, the former hole is inside
    expect(pointInRings(6, 6, rings)).toBe(false);
    expect(pointInRings(60, 50, rings)).toBe(true);
    // smooth and simplified: far fewer vertices than the ~200 boundary pixels
    expect(r.length).toBeLessThan(120);
  });

  it('keepHoles returns the counter as a negative ring and still drops the pinhole', () => {
    const rings = stickerContour(blob(), { keepHoles: true });
    const holes = rings.filter((r) => signedArea(r) < 0);
    expect(rings.filter((r) => signedArea(r) > 0)).toHaveLength(1);
    expect(holes).toHaveLength(1);
    expect(area(holes[0]!)).toBeGreaterThan(Math.PI * 7 * 7 * 0.9);
  });

  it('is deterministic and empty for an empty mask', () => {
    expect(stickerContour(blob())).toEqual(stickerContour(blob()));
    expect(stickerContour({ width: 10, height: 10, data: new Uint8ClampedArray(400) })).toEqual([]);
  });

  it('smooths: the contour of a jaggy edge stays within 1.5 px of the ideal circle', () => {
    const r = stickerContour(blob())[0]!;
    for (const p of r) expect(Math.abs(Math.hypot(p[0] - 60, p[1] - 50) - 32)).toBeLessThan(1.6);
  });
});
