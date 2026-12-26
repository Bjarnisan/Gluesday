import { describe, expect, it } from 'vitest';
import { CHAR, charredFilm } from '../shape/charred';
import { FILM_CELLS } from '../films';

/** A film 20 x 1 mm, one texel to a mm, all of it an opaque black mark. */
const black = () => {
  const data = new Uint8Array(4 * 20);
  for (let i = 0; i < 20; i++) data[4 * i + 3] = 255;
  return { tex: { width: 20, height: 1, data }, crop: [0, 0, 1, 1] as [number, number, number, number], cells: new Uint8Array(FILM_CELLS ** 2) };
};
const linear = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

describe('char in a photo', () => {
  it('beside a burn nothing is darker than real char; far from it black ink stays black', () => {
    // (the fire was at the left end: the distance is x, mm)
    const out = charredFilm(black(), [0, 0, 20, 1], (x) => x).tex.data;
    for (const texel of [0, 2, 3]) expect(linear(out[4 * texel])).toBeGreaterThan(0.9 * CHAR[0]);
    expect(out[4 * 12]).toBe(0);
    expect(out[4 * 19]).toBe(0);
  });
});
