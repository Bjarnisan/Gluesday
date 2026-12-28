import { describe, expect, it } from 'vitest';
import { riseBox } from '../strokes';

const dome = (w: number, h: number, on: [number, number][]): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) d[k * 4 + 3] = 255;
  for (const [x, y] of on) d[(y * w + x) * 4] = 1;
  return d;
};

describe('where the soft rise over hot glue is', () => {
  it('holds every cell that lights anything, the shader looking two cells round and between cells', () => {
    expect(riseBox(dome(40, 30, [[10, 12], [25, 14], [18, 20]]), 40, 30)).toEqual([6, 8, 30, 25]);
  });
  it('is nowhere on glue that nothing lies on', () => {
    expect(riseBox(dome(40, 30, []), 40, 30)).toBeNull();
  });
});
