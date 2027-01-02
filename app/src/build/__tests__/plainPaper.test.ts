/** Paper of one colour is filled, not drawn on a canvas and read back (rasterize.ts drawFillBase): that made a letter wait for the browser. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../model/papers';
import { drawFillBase, plainRgba } from '../rasterize';
import type { PieceSource } from '../types';

const paper = getPaperType('construction');
const piece = (color: string) => ({ fill: { kind: 'color', color }, look: { paper: { type: 'construction' } }, mask: { width: 8, height: 8 } }) as unknown as PieceSource;
const dots = (d: Uint8ClampedArray) => [...new Set(Array.from({ length: d.length / 4 }, (_, i) => d.subarray(i * 4, i * 4 + 4).join()))];

describe('plain paper', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for no canvas and is the colour in every pixel, in the order red, green, blue, opaque', () => {
    vi.stubGlobal('OffscreenCanvas', class { constructor() { throw new Error('a canvas'); } });
    for (const [c, want] of [['#c1121f', '193,18,31,255'], ['#FFF', '255,255,255,255'], ['#0a0B0c', '10,11,12,255'], ['#000', '0,0,0,255']]) {
      const d = drawFillBase(piece(c), paper, 7, 5, -2, 3);
      expect(d).toBeInstanceOf(Uint8ClampedArray);
      expect([d.length, d.byteOffset, d.buffer.byteLength]).toEqual([140, 0, 140]);
      expect(dots(d)).toEqual([want]);
    }
  });

  it('any other way to say a colour is still the browser\u2019s to read', () => {
    for (const c of ['red', 'rgb(1,2,3)', '#11223380', '#1234', '', '#12345g', ' #112233']) expect(plainRgba(c), c).toBeNull();
    const asked = vi.fn();
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return { fillRect() {}, getImageData: (_x: number, _y: number, w: number, h: number) => (asked(), { data: new Uint8ClampedArray(w * h * 4) }) }; } });
    drawFillBase(piece('rgb(1,2,3)'), paper, 4, 4, 0, 0);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
