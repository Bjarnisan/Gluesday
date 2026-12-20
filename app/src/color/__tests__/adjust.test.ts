import { describe, expect, it } from 'vitest';
import { ADJUST_FIELDS, adjustKey, applyAdjust, filterMultipliers, isNeutralAdjust, normalizeAdjust, toneCurve } from '../adjust';
import type { PhotoAdjust } from '../../model/types';

function ramp(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) d.set([i, i, i, 200], i * 4);
  return d;
}
const px = (r: number, g: number, b: number, a = 255) => new Uint8ClampedArray([r, g, b, a]);
const one = (p: Uint8ClampedArray, a: PhotoAdjust) => Array.from(applyAdjust(p, a));

describe('normalizeAdjust / neutral', () => {
  it('absent, empty, zero and junk are neutral (CLR-10: absent = unchanged)', () => {
    for (const a of [undefined, null, {}, { v: 1 as const }, { brightness: 0, contrast: 0 }, { brightness: NaN }]) {
      expect(isNeutralAdjust(a as PhotoAdjust)).toBe(true);
      expect(adjustKey(a as PhotoAdjust)).toBe('');
    }
  });
  it('clamps to -100..100 and drops zeros', () => {
    expect(normalizeAdjust({ brightness: 400, contrast: -400, colour: 0 })).toEqual({ v: 1, brightness: 100, contrast: -100 });
    expect(adjustKey({ brightness: 5 })).not.toBe(adjustKey({ brightness: 6 }));
  });
});

describe('identity (PA-G5)', () => {
  it('neutral leaves every byte, including the same array, untouched', () => {
    const d = ramp();
    const before = Uint8ClampedArray.from(d);
    expect(applyAdjust(d, undefined)).toBe(d);
    expect(applyAdjust(d, { brightness: 0, warmth: 0 })).toBe(d);
    expect(Array.from(d)).toEqual(Array.from(before));
  });
});

describe('ends fixed, alpha untouched', () => {
  it('black and white stay for brightness, contrast, shadows and highlights at both extremes', () => {
    for (const f of ['brightness', 'contrast', 'shadows', 'highlights'] as const) {
      for (const v of [-100, 100]) {
        const lut = toneCurve({ [f]: v });
        expect(lut[0], `${f} ${v} black`).toBe(0);
        expect(lut[255], `${f} ${v} white`).toBe(255);
      }
    }
  });
  it('alpha is never changed', () => {
    const p = px(120, 80, 40, 77);
    applyAdjust(p, { brightness: 50, colour: 60, warmth: 30 });
    expect(p[3]).toBe(77);
  });
});

describe('controls are monotonic (PA-G6)', () => {
  it('each tone curve is non-decreasing along the grey ramp at the extremes', () => {
    for (const f of ['brightness', 'contrast', 'shadows', 'highlights'] as const) {
      for (const v of [-100, -50, 50, 100]) {
        const lut = toneCurve({ [f]: v });
        for (let i = 1; i < 256; i++) expect(lut[i] >= lut[i - 1], `${f} ${v} at ${i}`).toBe(true);
      }
    }
    const both = toneCurve({ shadows: 100, highlights: -100 });
    for (let i = 1; i < 256; i++) expect(both[i] >= both[i - 1]).toBe(true);
  });
  it('brightness: more slider = lighter mid grey; contrast: more = darker shadows and lighter highlights', () => {
    const mids = [-100, -50, 0, 50, 100].map((v) => toneCurve({ brightness: v })[128]);
    for (let i = 1; i < mids.length; i++) expect(mids[i]).toBeGreaterThan(mids[i - 1]);
    for (const v of [30, 80]) {
      const l = toneCurve({ contrast: v });
      expect(l[64]).toBeLessThan(64);
      expect(l[192]).toBeGreaterThan(192);
    }
    expect(toneCurve({ contrast: -60 })[64]).toBeGreaterThan(64);
  });
  it('shadows lift the dark half more than the light half, highlights the reverse', () => {
    const s = toneCurve({ shadows: 100 });
    const h = toneCurve({ highlights: 100 });
    expect(s[64] - 64).toBeGreaterThan(s[224] - 224);
    expect(h[192] - 192).toBeGreaterThan(h[32] - 32);
  });
  it('Colour: -100 gives grey, + boosts a dull colour more than a vivid one, grey is unchanged', () => {
    const [r, g, b] = one(px(200, 120, 60), { colour: -100 });
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
    const dull = one(px(140, 120, 110), { colour: 60 });
    const vivid = one(px(250, 40, 20), { colour: 60 });
    const spread = (c: number[]) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
    expect(spread(dull) / (spread([140, 120, 110]))).toBeGreaterThan(spread(vivid) / spread([250, 40, 20]));
    expect(one(px(100, 100, 100), { colour: 100 }).slice(0, 3)).toEqual([100, 100, 100]);
  });
});

describe('warmth and colour cast act as a filter that never brightens white', () => {
  it('multipliers never exceed 1', () => {
    for (const w of [-100, 100]) for (const c of [-100, 100]) for (const m of filterMultipliers({ warmth: w, cast: c })) expect(m).toBeLessThanOrEqual(1 + 1e-12);
  });
  it('white never gets brighter in any channel; warmer lowers blue, cooler lowers red', () => {
    const warm = one(px(255, 255, 255), { warmth: 100 });
    expect(warm[0]).toBe(255);
    expect(warm[2]).toBeLessThan(255);
    const cool = one(px(255, 255, 255), { warmth: -100 });
    expect(cool[2]).toBe(255);
    expect(cool[0]).toBeLessThan(255);
    const pink = one(px(255, 255, 255), { cast: 100 });
    expect(pink[1]).toBeLessThan(255);
    const green = one(px(255, 255, 255), { cast: -100 });
    expect(green[0]).toBeLessThan(255);
    expect(green[1]).toBe(255);
  });
  it('black stays black', () => {
    expect(one(px(0, 0, 0), { warmth: 100, cast: 100, colour: 100 }).slice(0, 3)).toEqual([0, 0, 0]);
  });
});

describe('determinism and field coverage', () => {
  it('every slider changes something on a colourful ramp, and the same input gives the same output', () => {
    const src = ramp();
    for (let i = 0; i < 256; i++) src.set([i, (i * 3) & 255, 255 - i], i * 4);
    for (const f of ADJUST_FIELDS) {
      const a = applyAdjust(Uint8ClampedArray.from(src), { [f]: 60 });
      const b = applyAdjust(Uint8ClampedArray.from(src), { [f]: 60 });
      expect(Array.from(a)).toEqual(Array.from(b));
      expect(Array.from(a), f).not.toEqual(Array.from(src));
    }
  });
});
