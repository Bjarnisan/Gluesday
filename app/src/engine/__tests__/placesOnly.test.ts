/** A drag that only moves pieces asks the builder nothing until the hand lets go (Engine.setProject, placesOnly). */
import { describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { Engine, placesOnly } from '../Engine';
import type { Project } from '../../model/types';

function card(): Project {
  const p = createProject();
  p.layers = [createShapeLayer(p, 'rect'), createShapeLayer(p, 'star')];
  return p;
}
const moved = (p: Project, dx: number): Project => ({ ...p, updatedAt: p.updatedAt + 1, layers: [{ ...p.layers[0], transform: { ...p.layers[0].transform, x: p.layers[0].transform.x + dx } }, p.layers[1]] });

describe('placesOnly', () => {
  it('a moved piece is only a place; anything else is not', () => {
    const p = card();
    expect(placesOnly(p, moved(p, 5))).toBe(true);
    expect(placesOnly(p, { ...moved(p, 5), styleId: 'other' })).toBe(false);
    // (turned is a place; resized, stretched or flipped is built anew: buildKey reads scale and aspect)
    const t = (x: object): Project => ({ ...p, layers: [{ ...p.layers[0], transform: { ...p.layers[0].transform, ...x } }, p.layers[1]] });
    expect(placesOnly(p, t({ rotation: 1 }))).toBe(true);
    for (const x of [{ scale: 2 }, { aspect: 2 }, { flipX: true }]) expect(placesOnly(p, t(x))).toBe(false);
    expect(placesOnly(p, { ...p, layers: [{ ...p.layers[0], look: { ...p.layers[0].look } }, p.layers[1]] })).toBe(false);
    expect(placesOnly(p, { ...p, layers: [p.layers[1], p.layers[0]] })).toBe(false);
    expect(placesOnly(p, { ...p, layers: [p.layers[0]] })).toBe(false);
    expect(placesOnly(p, { ...p, peels: [] })).toBe(false);
  });

  it('while the hand drags, the builder is asked nothing; on letting go, once', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    try {
      const e = new Engine(), at = e as unknown as { builder: { ensure: (...a: unknown[]) => Promise<null> } };
      const ensure = vi.spyOn(at.builder, 'ensure').mockResolvedValue(null);
      let p = card();
      e.setProject(p);
      const first = ensure.mock.calls.length;
      expect(first).toBeGreaterThan(0);
      e.setInteracting(true);
      for (let i = 1; i <= 5; i++) e.setProject((p = moved(p, i)));
      expect(ensure.mock.calls.length).toBe(first);
      e.setInteracting(false);
      expect(ensure.mock.calls.length).toBe(2 * first);
      // (resized while held: built anew on the way)
      e.setInteracting(true);
      e.setProject((p = { ...p, layers: [{ ...p.layers[0], transform: { ...p.layers[0].transform, scale: 2 } }, p.layers[1]] }));
      expect(ensure.mock.calls.length).toBe(3 * first);
      e.setInteracting(false);
      ensure.mockClear();
      // (not dragging: every change is looked at)
      e.setProject((p = moved(p, 1)));
      expect(ensure.mock.calls.length).toBe(first);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
