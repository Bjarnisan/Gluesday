import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { PixelImage } from '../../../engine/renderModes';
import { FINISH, finished, finishingOf, toneOf } from '../finish';

const image = (w: number, h: number, of: (x: number, y: number) => readonly number[]): PixelImage => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...of(x, y), 255], 4 * (y * w + x));
  return { width: w, height: h, data };
};
const at = (px: PixelImage, x: number, y: number): number[] => [...px.data.subarray(4 * (y * px.width + x), 4 * (y * px.width + x) + 3)];

describe('the last step of a photo', () => {
  it('at no strength the picture is the one it was', () => {
    const px = image(8, 8, (x) => [30 * x, 200, 90]);
    expect(finished(px, null)).toBe(px);
    expect(finished(px, { tone: 0, sharp: 0 })).toBe(px);
    expect([...toneOf(1.1, 150, 5, 0)]).toEqual(Array.from({ length: 256 }, (_, v) => v));
  });
  it('takes white paper up, never to flat white, and keeps its grain', () => {
    const px = image(64, 64, (x, y) => (x < 32 ? Array(3).fill(234 + ((x + y) % 5)) : [90, 80, 70]));
    const out = finished(px, { tone: 1, sharp: 0 });
    const white = Array.from({ length: 5 }, (_, k) => at(out, k, 0)[1]);
    expect(Math.min(...white)).toBeGreaterThan(244);
    expect(Math.max(...white)).toBeLessThan(255);
    expect(new Set(white).size).toBeGreaterThanOrEqual(4);
  });
  it('keeps the hue of a strong colour: it is lighter or darker as a whole, never brown or white', () => {
    const red = [190, 30, 35], yellow = [245, 205, 40];
    const px = image(60, 20, (x) => (x < 20 ? red : x < 40 ? yellow : [232, 230, 228]));
    const out = finished(px, { tone: 1, sharp: 0 });
    for (const [x, was] of [[5, red], [25, yellow]] as const) {
      const now = at(out, x, 5), by = now[0] / was[0];
      expect(by).toBeGreaterThan(0.95);
      expect(by).toBeLessThan(1.15);
      // (its strong parts go along, its weak ones stay where they were, within a few steps)
      expect(now[2]).toBeLessThanOrEqual(was[2] + 3);
      expect(Math.abs(now[1] - was[1])).toBeLessThanOrEqual(was[1] * 0.1 + 2);
    }
  });
  it('sharpens a soft edge without a halo', () => {
    const level = (x: number): number => (x < 98 ? 60 : x > 102 ? 200 : 60 + (x - 98) * 35);
    const px = image(200, 40, (x) => Array(3).fill(level(x)));
    const out = finished(px, { tone: 0, sharp: 1 });
    const row = Array.from({ length: 200 }, (_, x) => at(out, x, 20)[0]);
    expect(row[101] - row[99]).toBeGreaterThan(level(101) - level(99));
    expect(Math.min(...row)).toBeGreaterThanOrEqual(53);
    expect(Math.max(...row)).toBeLessThanOrEqual(207);
    expect([row[50], row[150]]).toEqual([60, 200]);
  });
  it('is the same at any size the edge is wide: a picture with more dots is sharpened wider', () => {
    const made = (k: number): number => {
      const px = image(1100 * k, 8, (x) => Array(3).fill(Math.round(60 + 140 * Math.min(1, Math.max(0, (x / k - 548) / 4)))));
      return at(finished(px, { tone: 0, sharp: 1 }), 548 * k + k, 4)[0];
    };
    expect(Math.abs(made(1) - made(3))).toBeLessThanOrEqual(6);
  });
  it('is for the photos of new cards, by a phone or the good camera', () => {
    const p = createProject();
    expect(finishingOf(p)).toEqual({ tone: FINISH, sharp: FINISH });
    expect(finishingOf({ ...p, finishedAs: undefined })).toBeNull();
    expect(finishingOf(p, 0)).toBeNull();
    expect(finishingOf(p, 0.5)).toEqual({ tone: 0.5, sharp: 0.5 });
    const camera = (body: 'dslr' | 'compact') => ({ ...p, finish: { ...p.finish, capture: { ...p.finish.capture!, mode: 'camera' as const, camera: { ...p.finish.capture!.camera, body } } } });
    expect(finishingOf(camera('dslr'))).toEqual({ tone: 1, sharp: 1 });
    expect(finishingOf(camera('compact'))).toBeNull();
  });
});
