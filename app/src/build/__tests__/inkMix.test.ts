import { describe, expect, it } from 'vitest';
import { soaked, split, waxResist } from '../inkMix';
import type { InkResult } from '../inkRun';

const solid = (w: number, h: number, rgba: number[], multiply = false): InkResult => ({
  x: 0, y: 0, width: w, height: h, box: [0, 0, w, h], multiply,
  rgba: new Uint8ClampedArray(Array.from({ length: w * h }, () => rgba).flat()),
  map: new Uint8ClampedArray(w * h * 4),
});

describe('ink on what it was drawn on', () => {
  it('parts a stroke along the outlines, the topmost piece winning', () => {
    const top = [[0, 0, 4, 0, 4, 2, 0, 2]];
    const under = [[2, 0, 6, 0, 6, 2, 2, 2]];
    const [card, a, b] = split(solid(10, 2, [200, 0, 0, 255]), [top, under]);
    expect([a!.x, a!.width, b!.x, b!.width, card!.x, card!.width]).toEqual([0, 4, 4, 2, 6, 4]);
  });

  it('leaves out what has no ink left and keeps one part for the card alone', () => {
    const ink = solid(4, 4, [1, 2, 3, 255]);
    expect(split(ink, [])).toEqual([ink]);
    const [card, all] = split(ink, [[[-1, -1, 9, -1, 9, 9, -1, 9]]]);
    expect(card).toBeNull();
    expect(all!.width).toBe(4);
  });

  it('wax lets little of the felt-tip in, bare paper takes it all', () => {
    const felt = solid(20, 4, [0, 0, 255, 255], true);
    const wax = solid(10, 4, [200, 0, 0, 255]);
    waxResist(felt, wax, 12);
    expect(felt.rgba[3 + 4 * 15]).toBe(255);
    const onWax = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => felt.rgba[4 * x + 3]);
    expect(Math.max(...onWax)).toBeLessThan(160);
    expect(felt.rgba[0]).toBeGreaterThan(100); // nearly clear: not black
  });

  it('a second stroke of the same pen is only a little deeper, another colour still mixes', () => {
    const blue = (): InkResult => solid(4, 4, [40, 150, 220, 215], true);
    const again = blue();
    soaked(again, blue(), 0.6);
    // deeper than once, well short of twice
    const once = 40 / 255, both = (once * again.rgba[0]) / 255;
    expect(both).toBeLessThan(0.7 * once);
    expect(both).toBeGreaterThan(2 * once * once);
    expect(again.rgba[3]).toBe(255 - again.rgba[0]);
    const over = blue();
    soaked(over, solid(4, 4, [250, 215, 30, 225], true), 0.6);
    // (yellow takes no red: the blue pen still takes it all there, and the two are green)
    expect(over.rgba[0]).toBeLessThan(46);
    expect(over.rgba[2]).toBeGreaterThan(220);
  });
});
