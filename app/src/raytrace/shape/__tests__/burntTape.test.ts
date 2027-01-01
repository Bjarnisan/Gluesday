/** Burnt masking tape stays brown in a photo: what the shader takes of its hue (matter/clear.ts CREPE_PALE) is put in beforehand, and only where it is burnt. */
import { describe, expect, it } from 'vitest';
import { toSrgb } from '../../../three/render/mixing';
import { srgbToLinear } from '../../../three/scene3d';
import type { RtFilm } from '../../films';
import { CREPE_PALE } from '../../matter/clear';
import { browned } from '../tapeReal';

const lin = (c: readonly number[]): number[] => c.map((v) => srgbToLinear(v / 255));
/** The colours as a film stores them: times the opacity. */
const film = (cs: readonly (readonly number[])[], a: number): RtFilm => ({
  tex: { width: cs.length, height: 1, data: Uint8Array.from(cs.flatMap((c) => [...lin(c).map((v) => Math.round(255 * toSrgb(v * a))), Math.round(255 * a)])) }, crop: [0, 0, 1, 1], cells: new Uint8Array(1),
});
/** What the shader makes of a texel, sRGB 0..255. */
const shown = (f: RtFilm, i: number): number[] => {
  const d = f.tex.data, a = d[4 * i + 3] / 255, c = [0, 1, 2].map((k) => srgbToLinear(d[4 * i + k] / 255) / a), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => 255 * toSrgb(v + (l - v) * CREPE_PALE));
};
const TAPE = [227, 211, 164];

describe('burnt masking tape in a photo', () => {
  it('is as brown as it was painted, at any opacity', () => {
    for (const a of [0.55, 1]) for (const c of [[161, 111, 58], [120, 75, 38], [70, 45, 28]]) {
      const plain = film([c], a), before = shown(plain, 0), now = shown(browned(plain, lin(TAPE)), 0);
      for (const k of [0, 1]) expect(Math.abs(now[k] - c[k]), `${c} ${k}`).toBeLessThan(5);
      // (blue ends at none: in the deepest amber not all of the grey goes)
      expect(before[2] - c[2], 'it was greyer').toBeGreaterThan(8);
      expect(now[2] - c[2], `${c} blue`).toBeLessThan(0.5 * (before[2] - c[2]));
    }
  });
  it('is left alone where it is not burnt, and where nothing is', () => {
    const f = film([TAPE, [220, 204, 156], [232, 216, 170]], 0.7), clear = film([[0, 0, 0]], 0);
    expect(browned(f, lin(TAPE)).tex.data).toEqual(f.tex.data);
    expect(browned(clear, lin(TAPE)).tex.data).toEqual(clear.tex.data);
  });
});
