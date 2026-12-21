import { describe, expect, it } from 'vitest';
import { applyBlackPoint, blackPointLut } from '../blackpoint';
import { applyAdjust } from '../adjust';

describe('black-point compensation (CLR-06)', () => {
  it('black 0 is the identity table and leaves data untouched', () => {
    const lut = blackPointLut(0);
    for (let i = 0; i < 256; i++) expect(lut[i]).toBe(i);
    const d = new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 7]);
    const copy = d.slice();
    applyBlackPoint(d, 0);
    expect(Array.from(d)).toEqual(Array.from(copy));
  });
  it('file black lands on the medium black, white stays white', () => {
    const lut = blackPointLut(0.02);
    expect(lut[0]).toBeGreaterThan(20); // sRGB of 2 % linear is about 39
    expect(lut[0]).toBeLessThan(60);
    expect(lut[255]).toBe(255);
  });
  it('keeps shadow detail: monotonic, and the darkest steps stay distinct', () => {
    const lut = blackPointLut(0.03);
    for (let i = 1; i < 256; i++) expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1]);
    // compressed, but not collapsed: well-separated dark inputs stay distinct (8-bit rounding merges neighbours)
    expect(lut[10]).toBeGreaterThan(lut[0]);
    expect(lut[30]).toBeGreaterThan(lut[10]);
  });
  it('leaves alpha alone', () => {
    const d = new Uint8ClampedArray([0, 0, 0, 77]);
    applyBlackPoint(d, 0.02);
    expect(d[3]).toBe(77);
    expect(d[0]).toBeGreaterThan(0);
  });
  it('default photoAdjust is still byte-identical (no black point in the pipeline)', () => {
    const d = new Uint8ClampedArray([12, 99, 250, 255]);
    const c = d.slice();
    applyAdjust(d, { v: 1 });
    expect(Array.from(d)).toEqual(Array.from(c));
  });
});
