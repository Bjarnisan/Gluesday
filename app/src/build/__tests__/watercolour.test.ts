import { describe, expect, it } from 'vitest';
import { applyWatercolourPrint, boxRadiusFor, inkBleedScale, inkBleedSliderShown, isRectangularPiece } from '../watercolour';
import { getInkBleed } from '../../model/papers';

function tile(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const left = x < w / 2;
      d[i] = left ? 20 : 230; d[i + 1] = left ? 120 : 40; d[i + 2] = left ? 40 : 40; d[i + 3] = 255;
    }
  return d;
}

describe('watercolour print', () => {
  it('only the watercolour paper has an ink-bleed row', () => {
    expect(getInkBleed('watercolor')).toBeDefined();
    for (const id of ['cardstock', 'printer', 'matte-photo', 'glossy-photo', 'magazine', 'tissue', 'construction', 'kraft'] as const) expect(getInkBleed(id)).toBeUndefined();
  });
  it('is deterministic and keeps alpha', () => {
    const p = getInkBleed('watercolor')!;
    const a = tile(64, 32), b = tile(64, 32);
    applyWatercolourPrint(a, 64, 32, 5, 9, 12, 77, [245, 240, 230], p);
    applyWatercolourPrint(b, 64, 32, 5, 9, 12, 77, [245, 240, 230], p);
    expect(Array.from(a)).toEqual(Array.from(b));
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
  });
  it('softens a hard edge, mutes chroma and keeps the sides apart', () => {
    const p = getInkBleed('watercolor')!;
    const d = tile(64, 32);
    const row = 16 * 64 * 4;
    const jump0 = Math.abs(d[row + 31 * 4] - d[row + 32 * 4]);
    applyWatercolourPrint(d, 64, 32, 0, 0, 12, 3, [245, 240, 230], p);
    const jump1 = Math.abs(d[row + 31 * 4] - d[row + 32 * 4]);
    expect(jump1).toBeLessThan(jump0 * 0.7);
    // far from the edge the pure green lost saturation
    const i = row + 8 * 4;
    expect(Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])).toBeLessThan(100);
    expect(d[row + 8 * 4 + 1]).toBeGreaterThan(d[row + 8 * 4]);
  });
  it('Ink bleed slider: shown only for a picture on watercolour paper', () => {
    expect(inkBleedSliderShown(true, 'watercolor')).toBe(true);
    expect(inkBleedSliderShown(false, 'watercolor')).toBe(false); // no picture
    for (const t of ['cardstock', 'printer', 'matte-photo', 'tissue', 'kraft']) expect(inkBleedSliderShown(true, t)).toBe(false);
  });
  it('Ink bleed slider: 0 = crisp (byte-identical), default = 50 % look, 100 % = twice, right = more', () => {
    const p = getInkBleed('watercolor')!;
    expect(inkBleedScale(0)).toBe(0);
    expect(inkBleedScale(undefined)).toBe(1);
    expect(inkBleedScale(0.5)).toBe(1); // 50 % = the default look
    expect(inkBleedScale(1)).toBe(2);
    expect(inkBleedScale(0.75)).toBeGreaterThan(inkBleedScale(0.25));
    // 0 -> the renderer scales amount to 0 -> pixels untouched
    const d = tile(64, 32), before = Array.from(d);
    applyWatercolourPrint(d, 64, 32, 3, 4, 12, 9, [245, 240, 230], { ...p, amount: p.amount * inkBleedScale(0) });
    expect(Array.from(d)).toEqual(before);
    // more slider = a softer edge (monotonic) and an undefined value equals 50 %
    const jump = (ink: number | undefined) => {
      const e = tile(64, 32);
      applyWatercolourPrint(e, 64, 32, 0, 0, 12, 3, [245, 240, 230], { ...p, amount: p.amount * inkBleedScale(ink) });
      const row = 16 * 64 * 4;
      return Math.abs(e[row + 28 * 4] - e[row + 36 * 4]);
    };
    expect(jump(1)).toBeLessThan(jump(0.5));
    expect(jump(0.5)).toBeLessThan(jump(0.1));
    expect(jump(undefined)).toBe(jump(0.5));
  });
  it('dry-brush white only where the wash runs out near the corners, never scattered over the picture', () => {
    const p = getInkBleed('watercolor')!;
    const w = 400, h = 400;
    const two = () => {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(x < 200 ? [30, 90, 200, 255] : [230, 190, 60, 255], (y * w + x) * 4);
      return d;
    };
    const a = two(), b = two();
    applyWatercolourPrint(a, w, h, 0, 0, 12, 5, [245, 240, 230], p);
    applyWatercolourPrint(b, w, h, 0, 0, 12, 5, [245, 240, 230], { ...p, dryBrush: 0 });
    let inside = 0, outer = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (a[i] - b[i] + (a[i + 1] - b[i + 1]) + (a[i + 2] - b[i + 2]) <= 30) continue;
      if (Math.hypot(x / 200 - 1, y / 200 - 1) < 0.65) inside++;
      else outer++;
    }
    expect(outer).toBeGreaterThan(20);
    expect(inside).toBe(0);
  });
  it('darks stay transparent: black is painted as a mid-dark', () => {
    const p = getInkBleed('watercolor')!;
    const d = new Uint8ClampedArray(120 * 120 * 4);
    for (let i = 0; i < 120 * 120; i++) d.set([0, 0, 0, 255], i * 4);
    applyWatercolourPrint(d, 120, 120, 0, 0, 12, 5, [245, 240, 230], p);
    const c = (60 * 120 + 60) * 4;
    expect(d[c]).toBeGreaterThan(40);
    expect(d[c]).toBeLessThan(130);
  });
  it('a painted colour is a smooth wash: no fine mottle, only a slow drift', () => {
    const p = getInkBleed('watercolor')!;
    const w = 240, h = 240;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) d.set([40, 120, 70, 255], i * 4);
    applyWatercolourPrint(d, w, h, 0, 0, 12, 5, [245, 240, 230], { ...p, dryBrush: 0, granulation: 0 }, undefined, true);
    // 2 mm block means next to each other differ by very little
    const block = (bx: number, by: number) => {
      let s = 0;
      for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) s += d[((by * 24 + y) * w + bx * 24 + x) * 4 + 1];
      return s / 576;
    };
    for (let by = 0; by < 10; by++) for (let bx = 1; bx < 10; bx++) expect(Math.abs(block(bx, by) - block(bx - 1, by))).toBeLessThan(6);
  });
  it('a dry edge keeps a darker rim on the pigmented side', () => {
    const p = getInkBleed('watercolor')!;
    const w = 240, h = 120;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(x < 120 ? [60, 110, 180, 255] : [255, 255, 255, 255], (y * w + x) * 4);
    applyWatercolourPrint(d, w, h, 0, 0, 12, 5, [245, 240, 230], { ...p, dryBrush: 0, granulation: 0, gradient: 0, fade: 0 });
    let rim = 255, inner = 0;
    for (let y = 10; y < h - 10; y++) {
      let darkest = 255;
      for (let x = 100; x < 135; x++) darkest = Math.min(darkest, d[(y * w + x) * 4]);
      rim = Math.min(rim, darkest);
      inner += d[(y * w + 40) * 4];
    }
    expect(rim).toBeLessThan((inner / (h - 20)) * 0.92);
  });
  it('only a rectangular piece (a whole picture) may run out at its corners', () => {
    const mask = (inside: (x: number, y: number) => boolean) => ({ width: 100, height: 100, data: Uint8Array.from({ length: 10000 }, (_, i) => (inside(i % 100, Math.floor(i / 100)) ? 255 : 0)) });
    expect(isRectangularPiece(mask(() => true))).toBe(true);
    expect(isRectangularPiece(mask((x, y) => x >= 10 && x < 90 && y >= 5 && y < 95))).toBe(true);
    expect(isRectangularPiece(mask((x, y) => Math.hypot(x - 50, y - 50) < 45))).toBe(false);
    expect(isRectangularPiece(mask((x, y) => y > x))).toBe(false);
    expect(isRectangularPiece(mask(() => false))).toBe(false);
  });
  it('box radius grows with sigma', () => {
    expect(boxRadiusFor(0)).toBe(0);
    expect(boxRadiusFor(6)).toBeGreaterThan(boxRadiusFor(2));
  });
});
