/** Craft box things: a hard one gets its picture as an opaque surface, fibres become films by their coverage. */
import { describe, expect, it } from 'vitest';
import { srgbToLinear, type Skin3D } from '../../three/scene3d';
import { hardSkin, isSoft, softSkin } from '../craft';

/** 4 x 4: one red texel, half covered, in the middle of nothing. */
function skin(o: Partial<Skin3D>): Skin3D {
  const n = 16 * 4, at = 4 * 5;
  const albedo = new Uint8Array(n), normal = new Uint8Array(n).fill(255), surface = new Uint8Array(n);
  albedo.set([200, 0, 0, 128], at);
  surface.set([230, 51, 255, 0], at);
  return { version: '1', part: 'body', width: 4, height: 4, albedo, normal, light: new Uint8Array(n), surface, turn: [1, 0, 0, 1], sizeMm: [4, 4], topMm: 1, topZ: 1, airy: false, wool: false, opacity: 1, ...o };
}

describe('craft skins', () => {
  it('a button is opaque and as glossy as its picture says', () => {
    const s = skin({}), k = hardSkin(s);
    expect(isSoft(s)).toBe(false);
    expect([...k.tex.data.slice(20, 24)]).toEqual([200, 0, 0, 255]);
    // tilt x, y; half of how much it mirrors, sRGB-encoded; GGX alpha = roughness squared
    const [x, y, much, alpha] = k.skin.data.slice(20, 24);
    expect(x).toBeGreaterThan(200); // the picture's normal leans right and up: y down is less than level (188)
    expect(y).toBeLessThan(188);
    expect(srgbToLinear(much / 255)).toBeCloseTo((0.5 * 230) / 255, 2);
    expect(alpha / 255).toBeCloseTo(0.2 ** 2, 2);
    expect(hardSkin(s)).toBe(k);
  });
  it('a clear dome mirrors with its own surface, not with what lies below it', () => {
    const s = skin({ light: new Uint8Array(64).fill(255) });
    s.normal.fill(0);
    s.surface.fill(255);
    expect(hardSkin(s).skin.data[20]).toBeGreaterThan(200);
  });
  it('wool is seen by its coverage; loose fibres not where the body is', () => {
    const wool = skin({ airy: true });
    expect(isSoft(wool)).toBe(true);
    expect(Math.max(...softSkin(wool)!.tex.data.filter((_, i) => i % 4 === 3))).toBe(128);
    expect(softSkin({ ...wool, part: 'fuzz' })).toBeNull();
    expect(softSkin({ ...wool, opacity: 0 })).toBeNull();
  });
});
