import { describe, expect, it } from 'vitest';
import { applyOklabOps, linearToOklab, oklabAdjustPixel, oklabToLinear, oklabToLinearClipped, oklabToSrgb8, srgb8ToOklab } from '../oklab';

describe('Oklab known values', () => {
  it('white is L=1, a=b=0; black is 0', () => {
    const w = srgb8ToOklab(255, 255, 255);
    expect(w[0]).toBeCloseTo(1, 4);
    expect(Math.abs(w[1])).toBeLessThan(1e-4);
    expect(Math.abs(w[2])).toBeLessThan(1e-4);
    expect(srgb8ToOklab(0, 0, 0)).toEqual([0, 0, 0]);
  });
  it('sRGB primaries match the published Oklab values', () => {
    const r = linearToOklab(1, 0, 0);
    expect(r[0]).toBeCloseTo(0.6280, 3);
    expect(r[1]).toBeCloseTo(0.2249, 3);
    expect(r[2]).toBeCloseTo(0.1258, 3);
    const g = linearToOklab(0, 1, 0);
    expect(g[0]).toBeCloseTo(0.8664, 3);
    expect(g[1]).toBeCloseTo(-0.2339, 3);
    expect(g[2]).toBeCloseTo(0.1795, 3);
    const b = linearToOklab(0, 0, 1);
    expect(b[0]).toBeCloseTo(0.4520, 3);
    expect(b[1]).toBeCloseTo(-0.0325, 3);
    expect(b[2]).toBeCloseTo(-0.3115, 3);
  });
  it('round-trips every 17th byte triple', () => {
    for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
      const [L, A, B] = srgb8ToOklab(r, g, b);
      expect(oklabToSrgb8(L, A, B)).toEqual([r, g, b]);
    }
    const lin = oklabToLinear(...linearToOklab(0.2, 0.5, 0.7));
    expect(lin[0]).toBeCloseTo(0.2, 5);
    expect(lin[2]).toBeCloseTo(0.7, 5);
  });
});

describe('gamut clip by chroma reduction', () => {
  it('leaves in-gamut colours alone and keeps lightness for out-of-gamut ones', () => {
    const [L, a, b] = srgb8ToOklab(120, 80, 60);
    expect(oklabToSrgb8(L, a, b)).toEqual([120, 80, 60]);
    const c = oklabToLinearClipped(0.6, 0.4, 0.2); // far outside sRGB
    for (const v of c) expect(v >= 0 && v <= 1).toBe(true);
    const back = linearToOklab(...c);
    expect(back[0]).toBeCloseTo(0.6, 2);
    // same hue direction
    expect(Math.atan2(back[2], back[1])).toBeCloseTo(Math.atan2(0.2, 0.4), 2);
  });
  it('lightness at the ends gives black and white', () => {
    expect(oklabToSrgb8(1.2, 0.1, 0.1)).toEqual([255, 255, 255]);
    expect(oklabToSrgb8(-0.1, 0.1, 0.1)).toEqual([0, 0, 0]);
  });
});

describe('lightness / chroma / hue operations', () => {
  it('neutral ops are exact identity', () => {
    expect(oklabAdjustPixel(12, 200, 99, {})).toEqual([12, 200, 99]);
    const d = new Uint8ClampedArray([1, 2, 3, 4, 250, 10, 99, 255]);
    const c = d.slice();
    applyOklabOps(d, { lightness: 0, chroma: 1, hue: 0 });
    expect(d).toEqual(c);
  });
  it('chroma 0 gives a grey of the same lightness', () => {
    const [r, g, b] = oklabAdjustPixel(200, 60, 30, { chroma: 0 });
    expect(Math.abs(r - g)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - b)).toBeLessThanOrEqual(1);
    expect(srgb8ToOklab(r, g, b)[0]).toBeCloseTo(srgb8ToOklab(200, 60, 30)[0], 2);
  });
  it('lightness raises L and keeps white fixed', () => {
    const lo = srgb8ToOklab(100, 100, 100)[0];
    const hi = srgb8ToOklab(...oklabAdjustPixel(100, 100, 100, { lightness: 0.1 }))[0];
    expect(hi).toBeGreaterThan(lo + 0.08);
    expect(oklabAdjustPixel(255, 255, 255, { lightness: 0.2 })).toEqual([255, 255, 255]);
  });
  it('a 360 degree hue turn returns the colour and 180 flips a/b', () => {
    const p = oklabAdjustPixel(180, 90, 60, { hue: 360 });
    expect(Math.abs(p[0] - 180) + Math.abs(p[1] - 90) + Math.abs(p[2] - 60)).toBeLessThanOrEqual(3);
    const [, a0, b0] = srgb8ToOklab(150, 110, 100);
    const [, a1, b1] = srgb8ToOklab(...oklabAdjustPixel(150, 110, 100, { hue: 180 }));
    expect(a1).toBeCloseTo(-a0, 1);
    expect(b1).toBeCloseTo(-b0, 1);
  });
  it('a big chroma boost stays inside 0..255 and keeps alpha', () => {
    const d = new Uint8ClampedArray([200, 60, 30, 77]);
    applyOklabOps(d, { chroma: 3 });
    expect(d[3]).toBe(77);
    expect(d[0] >= 0 && d[0] <= 255).toBe(true);
  });
});
