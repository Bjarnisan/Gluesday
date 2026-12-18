import { describe, expect, it } from 'vitest';
import type { BuiltLayer, BuiltPiece } from '../../build/types';
import { mat3Translate } from '../../render/glkit';
import { footprintsOverlap, layerFootprints, layersOverlap } from '../stacking';

const piece = (rings: [number, number][][], x = 0, y = 0, w = 100, h = 100): BuiltPiece =>
  ({ key: 'p', x, y, width: w, height: h, rings, elevationMm: 0 }) as unknown as BuiltPiece;
const layer = (...pieces: BuiltPiece[]): BuiltLayer => ({ layerId: 'l', buildScale: 1, pieces, version: 'v' });
const square = (x0: number, y0: number, s: number): [number, number][] => [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]];
const I = mat3Translate(0, 0);

describe('layer stacking by piece outlines (R2)', () => {
  it('a piece inside the empty corner of a triangle\'s box does not rest on the triangle', () => {
    const tri = layerFootprints(layer(piece([[[0, 0], [200, 0], [0, 200]]])), I);
    const word = layerFootprints(layer(piece([square(150, 150, 40)])), I);
    expect(tri[0].box.x1).toBeGreaterThan(150); // the boxes overlap...
    expect(layersOverlap(word, tri)).toBe(false); // ...the paper does not
  });

  it('overlap by a vertex inside, by containment and by crossing edges', () => {
    const a = layerFootprints(layer(piece([square(0, 0, 100)])), I)[0];
    const corner = layerFootprints(layer(piece([square(90, 90, 50)])), I)[0];
    const inner = layerFootprints(layer(piece([square(20, 20, 10)])), I)[0];
    const cross = layerFootprints(layer(piece([[[40, -20], [60, -20], [60, 120], [40, 120]]])), I)[0];
    expect(footprintsOverlap(a, corner)).toBe(true);
    expect(footprintsOverlap(a, inner)).toBe(true);
    expect(footprintsOverlap(inner, a)).toBe(true);
    expect(footprintsOverlap(a, cross)).toBe(true); // a plus sign: no vertex of either inside the other
  });

  it('a piece in a hole (even-odd ring) does not rest on the ring', () => {
    const frame = layerFootprints(layer(piece([square(0, 0, 100), square(20, 20, 60)])), I);
    const inHole = layerFootprints(layer(piece([square(40, 40, 10)])), I);
    expect(layersOverlap(inHole, frame)).toBe(false);
  });

  it('uses the layer matrix', () => {
    const a = layerFootprints(layer(piece([square(0, 0, 10)])), mat3Translate(500, 0));
    const b = layerFootprints(layer(piece([square(0, 0, 10)])), I);
    expect(layersOverlap(a, b)).toBe(false);
    expect(a[0].box.x0).toBe(500);
  });
});
