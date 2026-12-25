/** Hot glue on its paper (GLU-165, ../meet.ts): which paper does what, and that glue without the mark is as before. */
import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../../model/papers';
import { buildHotLayerMap } from '../../strokes';
import { meetAt, meetOf, wanderer, type MeetOn } from '../meet';

const rough = meetOf(getPaperType('watercolor')), board = meetOf(getPaperType('cardstock')), slick = meetOf(getPaperType('glossy-photo'));

describe('hot glue on its paper', () => {
  it('rough, soft paper holds the outline back and lets it run; the glue lies flatter and soaks in', () => {
    expect(rough.wander).toBeGreaterThan(board.wander);
    expect(board.wander).toBeGreaterThan(slick.wander);
    expect(rough.tan).toBeLessThan(board.tan);
    expect(board.tan).toBeLessThan(slick.tan);
    expect(slick.soak).toBe(0);
    expect(rough.soak).toBeGreaterThan(0.8);
  });

  it('asks the topmost piece under the point, else the card', () => {
    const on: MeetOn = { base: rough, pieces: [{ rings: [[[0, 0], [10, 0], [10, 10], [0, 10]]], meet: board }, { rings: [[[5, 0], [10, 0], [10, 10], [5, 10]]], meet: slick }] };
    expect(meetAt(on, 2, 2)).toBe(board);
    expect(meetAt(on, 7, 2)).toBe(slick);
    expect(meetAt(on, 20, 2)).toBe(rough);
  });

  it('moves the outline less than a millimetre, the same every time, and less for a faultless hand', () => {
    const on: MeetOn = { base: rough, pieces: [] }, w = wanderer(on, 0.5), calm = wanderer(on, 1);
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37, y = i * 0.21, [dx, dy] = w(x, y);
      expect(Math.hypot(dx, dy)).toBeLessThan(0.8);
      expect(wanderer(on, 0.5)(x, y)).toEqual([dx, dy]);
      expect(calm(x, y)[0]).toBeCloseTo(dx * 0.3, 9);
    }
  });

  it('glue without the mark is drawn as it was: the map has no paper in it', () => {
    const map = buildHotLayerMap([{ points: [[100, 100], [400, 120]], widthMm: 4 }], 10, 5, 0.5, { above: [], below: [] })!;
    expect(map.sim).toBeUndefined();
  });
});
