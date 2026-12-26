/** The perforation of a stamp edge: holes as large as a stamp's, adjustable, and saved stamp cards as they were. */
import { describe, expect, it } from 'vitest';
import { area } from '../../geometry/polygon';
import { normalizeShape, STAMP_HOLE_USUAL } from '../../model/cardShapes';
import { Rng } from '../../util/random';
import { stampEdge, stampHoles } from '../cardOutline';
import { MM } from './fixtures';

const W = 105 * MM, H = 148 * MM;
const edge = (size?: number) => stampEdge(W, H, MM, 1, new Rng(1), undefined, size);
/** Paper punched away (mm2) and the number of teeth along the top. */
const teeth = (size?: number) => {
  const ring = edge(size);
  return { gone: (W * H - area(ring)) / (MM * MM), flat: ring.filter(([, y]) => y === 0).length };
};

describe('the stamp edge', () => {
  it('a new card has holes like a stamp: larger, with teeth narrower than the holes', () => {
    const { pitchMm, radius } = stampHoles(105, STAMP_HOLE_USUAL);
    expect(2 * radius * pitchMm).toBeGreaterThan(4);
    expect(2 * radius).toBeGreaterThan(0.65);
    expect(2 * radius).toBeLessThan(0.78);
    expect(teeth(STAMP_HOLE_USUAL).gone).toBeGreaterThan(1.4 * teeth(undefined).gone);
  });

  it('the right end of the slider is larger holes', () => {
    let before = 0;
    for (const size of [0, 0.25, 0.5, 0.75, 1]) {
      const { gone } = teeth(size);
      expect(gone).toBeGreaterThan(before);
      before = gone;
    }
  });

  it('a card saved without a size keeps its small holes; a size is kept in the file, for a stamp edge only', () => {
    expect(stampHoles(105)).toEqual({ pitchMm: 5.25, radius: 0.31 });
    expect(normalizeShape({ v: 1, kind: 'stamp' })).toEqual({ v: 1, kind: 'stamp' });
    expect(normalizeShape({ v: 1, kind: 'stamp', hole: 0.8 })).toEqual({ v: 1, kind: 'stamp', hole: 0.8 });
    expect(normalizeShape({ v: 1, kind: 'stamp', hole: 9 })).toEqual({ v: 1, kind: 'stamp', hole: 1 });
    expect(normalizeShape({ v: 1, kind: 'heart', hole: 0.8 })).toEqual({ v: 1, kind: 'heart' });
  });
});
