import { describe, expect, it } from 'vitest';
import { tuckPads } from '../rasterize';

describe('a careful hand keeps its foam pads under the piece', () => {
  it('drops what sticks out (G, B) and keeps what is under the paper (R)', () => {
    const map = new Uint8ClampedArray([200, 0, 0, 0, 0, 255, 180, 0]);
    tuckPads(map);
    expect([...map]).toEqual([200, 0, 0, 0, 0, 0, 0, 0]);
  });
});
