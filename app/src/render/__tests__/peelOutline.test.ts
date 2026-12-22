import { describe, expect, it } from 'vitest';
import { normalizePeels } from '../../model/peelMarks';
import type { PeelMark, Vec2 } from '../../model/types';
import { bakePeelMarks } from '../peelBake';

// A triangle piece in a 30 x 30 mm box: its top corners are empty paper.
const triangle: Vec2[][] = [[[0, -15], [15, 15], [-15, 15]]];
const mark: PeelMark = { x: 30, y: 30, rotation: 0, w: 30, h: 30, kind: 'residue', strength: 0.8, seed: 3, glue: 'glue-stick', layerId: 'a', skill: 0.2, outline: triangle };

/** Bakes the mark once and counts the marked spots (every 0.5 mm) of a rectangle in mm. */
const counter = (m: PeelMark) => {
  const b = bakePeelMarks([m], 60, 60)!;
  return (x0: number, y0: number, x1: number, y1: number): number => {
    let n = 0;
    for (let y = y0; y < y1; y += 0.5)
      for (let x = x0; x < x1; x += 0.5) {
        const i = (Math.floor(y * b.pxPerMm) * b.width + Math.floor(x * b.pxPerMm)) * 4;
        if (b.data[i] > 0 || b.data[i + 1] > 0 || b.data[i + 2] !== 128 || b.data[i + 3] > 0) n++;
      }
    return n;
  };
};

describe('a peel mark follows the cut outline', () => {
  it('leaves the corners of the box untouched and marks inside the shape', () => {
    const count = counter(mark);
    expect(count(16, 16, 21, 21)).toBe(0);
    expect(count(39, 16, 44, 21)).toBe(0);
    expect(count(27, 33, 33, 39)).toBeGreaterThan(0);
  });

  it('without an outline is the box, as before', () => {
    const box: PeelMark = { ...mark };
    delete box.outline;
    expect(counter(box)(16, 16, 21, 21)).toBeGreaterThan(0);
  });

  it('is kept by project loading, and a broken outline is dropped', () => {
    expect(normalizePeels([mark])![0].outline).toEqual(triangle);
    expect(normalizePeels([{ ...mark, outline: [[[0, 0], [1, 'x'], [2, 2]]] }])![0].outline).toBeUndefined();
  });
});
