/** The shadow of a carried piece is one picture: moved, not drawn again, while only the piece's place changes (fx/overlay/arrivals.ts). */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { movedBy, movedOnly, shiftedAlike } from '../overlay/arrivals';
import type { Layer } from '../../model/types';

describe('the carried shadow, kept', () => {
  const p = createProject(), a = createShapeLayer(p, 'rect'), b = createShapeLayer(p, 'star');
  const to = (l: Layer, t: Partial<Layer['transform']>): Layer => ({ ...l, transform: { ...l.transform, ...t } }) as Layer;
  it('kept while the pieces only move', () => {
    expect(movedOnly([a, b], [to(a, { x: 5 }), to(b, { y: 3 })])).toBe(true);
    expect(movedOnly([a, b], [to(a, { rotation: 0.1 }), b])).toBe(false);
    expect(movedOnly([a, b], [to(a, { scale: 2 }), b])).toBe(false);
    expect(movedOnly([a, b], [{ ...a, look: { ...a.look } } as Layer, b])).toBe(false);
    expect(movedOnly([a, b], [a])).toBe(false);
  });
  it('how far, from the layers alone', () => {
    expect(movedBy([a, b], [to(a, { x: a.transform.x + 10 }), to(b, { x: b.transform.x + 10 })], 0.5)).toEqual([5, 0]);
    expect(movedBy([a, b], [to(a, { x: a.transform.x + 10 }), b], 0.5)).toBeNull();
  });
  it('kept only while every piece moved by the same amount', () => {
    expect(shiftedAlike([[0, 0], [10, 4]], [[3, 2], [13, 6]])).toBe(true);
    expect(shiftedAlike([[0, 0], [10, 4]], [[3, 2], [13, 7]])).toBe(false);
    expect(shiftedAlike([[0, 0]], [[3, 2], [13, 6]])).toBe(false);
  });
});
