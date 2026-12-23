import { describe, expect, it } from 'vitest';
import { srgbToLinear } from '../../three/scene3d';
import { CREASE_FLOATS, creaseTexture } from './crease';
import { MATTER_FLOATS, matterRows } from './table';

describe('creases', () => {
  const c = { width: 2, height: 1, data: Uint8Array.from([255, 0, 7, 128, 128, 255, 0, 10]) };
  it('go into the atlas so that the shader reads what was written; the distance stays as it is', () => {
    const t = creaseTexture(c);
    expect([t.data[3], t.data[7]]).toEqual([128, 10]);
    for (const i of [0, 1, 4, 5]) expect(Math.abs(srgbToLinear(t.data[i] / 255) - c.data[i] / 255)).toBeLessThan(0.006);
    expect(creaseTexture(c)).toBe(t);
  });
  it('are found by their material, also on one without matter (foil), and nowhere else', () => {
    const base = { color: [1, 1, 1] as [number, number, number], transmit: 0, thicknessMm: 0.1, roughness: 0.5, f0: 0.04, tooth: 0 };
    const rows = matterRows([base, { ...base, creases: { texture: 4, uv: [0.5, 0.5, 0, 1], core: [0.9, 0.8, 0.7] } }], ['coarse', 'fine'], (i) => [0.1 * i, 0.2, 0.2, 0.1, 3]);
    const end = (k: number): number[] => [...rows.slice((k + 1) * MATTER_FLOATS - CREASE_FLOATS, (k + 1) * MATTER_FLOATS)].map((v) => +v.toFixed(4));
    expect(end(0)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(end(1)).toEqual([0.5, 0.2, 0.1, 0.1, 0.9, 0.8, 0.7, 4]);
  });
});
