import { describe, expect, it } from 'vitest';
import type { AreaLight3D } from '../../scene3d';
import { standingBounds } from '../ThreeRenderer';

const lamp = (x: number, y: number, z: number): AreaLight3D[] => [{ direction: [x, y, z] } as unknown as AreaLight3D];
const card = { widthMm: 100, heightMm: 150 };

describe('what the shadow maps of the tilted view cover', () => {
  it('a flat card: 20 mm round it, however low the lamp', () => {
    expect(standingBounds({ ...card, topMm: 3, lights: lamp(-0.9, 0.3, 0.3) })).toEqual({ x0: -20, x1: 120, y0: -170, y1: 20 });
  });
  it('a standing card: as far as its shadow falls, away from the lamp only', () => {
    const b = standingBounds({ ...card, topMm: 100, lights: lamp(-0.6, 0, 0.6) });
    expect(b.x0).toBeCloseTo(-20);
    expect(b.x1).toBeCloseTo(220);
    expect(b.y0).toBeCloseTo(-170);
  });
  it('never further than 250 mm: a lamp at the horizon does not blur every shadow', () => {
    expect(standingBounds({ ...card, topMm: 150, lights: lamp(-1, 0, 0) }).x1).toBeCloseTo(370);
  });
});
