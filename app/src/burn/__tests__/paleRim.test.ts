/**
 * The picture check for pale lines round burnt holes (tests/burn/paleRim.mjs): it still finds a pale line, and no longer
 * calls a brown slope on the page behind, cut off by the black rim of the hole in front, a pale line.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain script
import { paleRim } from '../../../tests/burn/paleRim.mjs';

const W = 120, H = 120;
type RGB = [number, number, number];

/** A picture of upright stripes: `at(x)` is the colour of column x. */
function look(at: (x: number) => RGB) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([...at(i % W), 255], 4 * i);
  vi.stubGlobal('fetch', async () => ({ blob: async () => null }));
  vi.stubGlobal('createImageBitmap', async () => ({ width: W, height: H }));
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return { drawImage() {}, getImageData: () => ({ data }) }; } });
  return paleRim('', [0, 0, W, H]) as Promise<{ total: number; runs: number[] }>;
}

const SCORCH: RGB = [130, 70, 30], CHAR: RGB = [34, 20, 12], CREAM: RGB = [225, 212, 190], MAT: RGB = [90, 92, 90];

describe('paleRim', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('finds a pale line between the char and what is seen through the hole', async () => {
    const r = await look((x) => (x < 40 ? SCORCH : x < 46 ? CHAR : x < 48 ? CREAM : MAT));
    expect(r.runs[0]).toBeGreaterThan(50);
  });

  it('does not take a brown slope behind the black rim for one', async () => {
    // the black rim in front, then the page behind: tan at the rim, falling to its own char
    const slope = (k: number): RGB => [Math.max(34, 200 - 16 * k), Math.max(20, 152 - 14 * k), Math.max(12, 100 - 10 * k)];
    const r = await look((x) => (x < 40 ? SCORCH : x < 46 ? CHAR : x < 62 ? slope(x - 46) : CHAR));
    expect(r.total).toBe(0);
  });
});
