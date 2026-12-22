import { describe, expect, it } from 'vitest';
import { applyWatercolourPrint, inkBleedScale, inkBleedSliderShown, isRectangularPiece } from '../watercolour';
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
    // a cut-out (one corner is off): all of it is the subject, so neither side is left out as background
    const mask = { width: 64, height: 32, data: Uint8Array.from({ length: 64 * 32 }, (_, i) => ((i % 64) + Math.floor(i / 64) > 72 ? 0 : 255)) };
    applyWatercolourPrint(d, 64, 32, 0, 0, 12, 3, [245, 240, 230], p, { mask });
    const jump1 = Math.abs(d[row + 31 * 4] - d[row + 32 * 4]);
    expect(jump1).toBeLessThan(jump0 * 0.7);
    // away from the edge the pure green lost saturation; averaged, because a painter leaves light patches in it
    const m = [0, 0, 0];
    for (let y = 4; y < 28; y++) for (let x = 4; x < 24; x++) for (let c = 0; c < 3; c++) m[c] += d[(y * 64 + x) * 4 + c] / 480;
    expect(Math.max(...m) - Math.min(...m)).toBeLessThan(100);
    expect(m[1]).toBeGreaterThan(m[0] + 10);
  });
  it('Water slider: shown only for a picture on watercolour paper', () => {
    expect(inkBleedSliderShown(true, 'watercolor')).toBe(true);
    expect(inkBleedSliderShown(false, 'watercolor')).toBe(false); // no picture
    for (const t of ['cardstock', 'printer', 'matte-photo', 'tissue', 'kraft']) expect(inkBleedSliderShown(true, t)).toBe(false);
  });
  it('Water slider: 0 = crisp (byte-identical), default = 50 % look, 100 % = twice, right = more', () => {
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
      // over all rows: on a picture of 5 mm a single one is chance
      let s = 0;
      for (let y = 2; y < 30; y++) s += Math.abs(e[(y * 64 + 28) * 4] - e[(y * 64 + 36) * 4]) / 28;
      return s;
    };
    expect(jump(1)).toBeLessThan(jump(0.5));
    expect(jump(0.5)).toBeLessThan(jump(0.1));
    expect(jump(undefined)).toBe(jump(0.5));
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
    applyWatercolourPrint(d, w, h, 0, 0, 12, 5, [245, 240, 230], { ...p, granulation: 0 }, { uniform: true });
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
  describe('painted from white paper', () => {
    const PAPER: [number, number, number] = [245, 240, 230];
    /** A brown animal with a white chest and dark eyes before a blurred green wall, 60 x 80 mm at ppm px/mm. */
    const animal = (ppm: number) => {
      const w = Math.round(60 * ppm), h = Math.round(80 * ppm), d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = ((x + 0.5) / ppm) * 1.5, v = ((y + 0.5) / ppm) * 1.5, fur = 14 * Math.sin(u * 5) * Math.sin(v * 4);
          let c = [90 + v * 0.4, 130 - v * 0.3, 60];
          if (((u - 45) / 20) ** 2 + ((v - 72) / 42) ** 2 < 1) c = [176 + fur, 104 + fur, 52 + fur];
          if (((u - 45) / 9) ** 2 + ((v - 88) / 20) ** 2 < 1) c = [238, 234, 226];
          if (Math.hypot(u - 38, v - 48) < 2.2 || Math.hypot(u - 52, v - 48) < 2.2) c = [22, 16, 14];
          d.set([...c, 255], (y * w + x) * 4);
        }
      }
      return { d, w, h };
    };
    const paint = (ppm: number, skill: number, seed = 5) => {
      const a = animal(ppm);
      applyWatercolourPrint(a.d, a.w, a.h, 0, 0, ppm, seed, PAPER, getInkBleed('watercolor')!, { skill });
      return a;
    };
    let kept: ReturnType<typeof animal> | undefined;
    const weekend = () => (kept ??= paint(4, 0.5));
    const lum = (d: Uint8ClampedArray, i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const bare = (a: { d: Uint8ClampedArray; w: number; h: number }, inside: (u: number, v: number) => boolean) => {
      let c = 0, t = 0;
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        if (!inside(x / a.w, y / a.h)) continue;
        t++;
        if (lum(a.d, (y * a.w + x) * 4) > 0.97 * lum(Uint8ClampedArray.from(PAPER), 0)) c++;
      }
      return c / t;
    };
    it('leaves a good part of the sheet bare, all of its outer edge, and the white chest', () => {
      const a = weekend();
      expect(bare(a, () => true)).toBeGreaterThan(0.25);
      expect(bare(a, () => true)).toBeLessThan(0.75);
      expect(bare(a, (u, v) => u < 0.008 || u > 0.992 || v < 0.006 || v > 0.994)).toBe(1);
      expect(bare(a, (u, v) => ((u * 90 - 45) / 5) ** 2 + ((v * 120 - 88) / 13) ** 2 < 1)).toBeGreaterThan(0.8);
    }, 30000);
    it('is never black, and its darkest washes are far lighter than the picture', () => {
      const a = weekend();
      let lo = 255;
      for (let i = 0; i < a.d.length; i += 4) lo = Math.min(lo, lum(a.d, i));
      expect(lo).toBeGreaterThan(28);
    });
    it('is the same painting at the scale of the screen and of the export', () => {
      const a = weekend(), b = paint(8, 0.5);
      let far = 0;
      // 2 mm blocks
      const mean = (p: typeof a, side: number, u: number, v: number) => {
        let s = 0;
        for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) s += lum(p.d, ((v * side + y) * p.w + u * side + x) * 4);
        return s / (side * side);
      };
      for (let v = 0; v < 40; v++) for (let u = 0; u < 30; u++) if (Math.abs(mean(a, 8, u, v) - mean(b, 16, u, v)) > 12) far++;
      expect(far / 1200).toBeLessThan(0.02);
    }, 30000);
    it('skill changes the painting; the same hand and sheet always paint the same one', () => {
      const m = paint(4, 0.75).d, c = paint(4, 0).d;
      expect(paint(4, 0.75).d.every((v, i) => v === m[i])).toBe(true);
      let diff = 0;
      for (let i = 0; i < m.length; i += 4) if (Math.abs(lum(m, i) - lum(c, i)) > 15) diff++;
      expect(diff / (m.length / 4)).toBeGreaterThan(0.1);
    }, 30000);
    it('a cut-out has no background: nothing is painted outside its mask', () => {
      const a = animal(5), mask = { width: a.w, height: a.h, data: new Uint8Array(a.w * a.h) };
      const inside = (u: number, v: number, grow: number) => ((u * 90 - 45) / (20 + grow)) ** 2 + ((v * 120 - 72) / (42 + grow)) ** 2 < 1;
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if (inside(x / a.w, y / a.h, 0)) mask.data[y * a.w + x] = 255;
      applyWatercolourPrint(a.d, a.w, a.h, 0, 0, 5, 5, PAPER, getInkBleed('watercolor')!, { skill: 0.5, mask });
      expect(bare(a, (u, v) => !inside(u, v, 3))).toBe(1);
      expect(bare(a, (u, v) => inside(u, v, 0))).toBeLessThan(0.6);
    }, 30000);
  });
});
