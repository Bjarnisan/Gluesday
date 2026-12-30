import { describe, expect, it } from 'vitest';
import type { Scene3D } from '../../../three/scene3d/types';
import { dustOn, DUST } from '../dust';

/** A card of 100 x 140 mm, one dark sheet of two triangles. */
const card = {
  sheets: [{ id: 'card', kind: 'card', material: { faceColor: [0.03, 0.04, 0.06] }, mesh: {
    position: Float32Array.from([0, 0, 0, 100, 0, 0, 100, -140, 0, 0, -140, 0]), index: Uint32Array.from([0, 1, 2, 0, 2, 3]), groups: [{ start: 0, count: 6 }] } }],
} as unknown as Scene3D;

describe('dust on a photographed card', () => {
  it('is off unless asked for, and then adds nothing', () => {
    expect(DUST.strength).toBe(0);
    expect(dustOn(card, 0, 7)).toEqual([]);
  });
  it('is the same on every photo of a card, different on another card, and lies on the card', () => {
    const a = dustOn(card, 2, 7);
    expect(a.length).toBeGreaterThan(2);
    expect(a.length).toBeLessThan(12);
    expect(dustOn(card, 2, 7)).toEqual(a);
    expect(dustOn(card, 2, 8)).not.toEqual(a);
    for (const { mesh } of a) for (let i = 0; i < mesh.positions.length; i += 3) {
      expect(mesh.positions[i]).toBeGreaterThan(-3);
      expect(mesh.positions[i]).toBeLessThan(103);
      expect(mesh.positions[i + 2]).toBeGreaterThan(0);
      expect(mesh.positions[i + 2]).toBeLessThan(1);
    }
  });
});
