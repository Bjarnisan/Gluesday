import { describe, expect, it } from 'vitest';
import { airHeight, airUnder, bubbleMean, pressedStickers } from '../stickerPiece';
import { rubbedDown } from '../stickerSource';
import { normalizeSticker, stickerOutline, stickerRim } from '../../model/sticker';
import { getPaperType } from '../../model/papers';
import { bounds, pointInRing, type Ring } from '../../geometry';
import type { BuiltPiece } from '../types';

const circle = (cx: number, cy: number, r: number, n = 96): Ring => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)] as [number, number]);
/** A round sticker of 60 mm: mm inside its edge. */
const round = (x: number, y: number): number => 30 - Math.hypot(x - 30, y - 30);
const many = (rub: number): number => Array.from({ length: 60 }, (_, s) => airUnder(s + 1, rub, 60, 60, round).bubbles.length).reduce((a, b) => a + b, 0) / 60;

describe('the die-cut rim of a newer sticker', () => {
  it('bridges a narrow notch and a small gap, and keeps parts far apart', () => {
    const two = [circle(0, 0, 8), circle(23, 0, 8)];
    expect(stickerOutline(two, 2.5)).toHaveLength(2);
    expect(stickerRim(two, 2.5)).toHaveLength(1);
    expect(stickerRim([circle(0, 0, 8), circle(45, 0, 8)], 2.5)).toHaveLength(2);
  });
  it('has no thin spike, and is never nearer the picture than most of the border', () => {
    // a disc with a hair of 0.4 mm standing out of it
    const hair: Ring = [[9, -0.2], [22, -0.2], [22, 0.2], [9, 0.2]];
    const [ring] = stickerRim([circle(0, 0, 10), hair], 2.5);
    expect(pointInRing(21, 1.6, ring)).toBe(true);
    for (const [x, y] of circle(0, 0, 11.6)) expect(pointInRing(x, y, ring)).toBe(true);
    const b = bounds([ring]);
    expect(b.minX).toBeGreaterThan(-13);
    expect(b.minX).toBeLessThan(-12);
  });
  it('keeps the marks of the newer looks, and only those', () => {
    for (const v of [2, 3]) expect(normalizeSticker({ outlineMm: 2, backing: 'white', gloss: 0.5, v })?.v).toBe(v);
    expect('v' in normalizeSticker({ outlineMm: 2, backing: 'white', gloss: 0.5, v: 4 })!).toBe(false);
  });
});

describe('air under a sticker', () => {
  it('none from the best hands, several from the clumsiest, fewer with every level', () => {
    expect(many(1)).toBe(0);
    expect(bubbleMean(1, 3600)).toBe(0);
    const [day, kinder, week, master] = [0, 0.25, 0.5, 0.75].map(many);
    expect(day).toBeGreaterThan(4);
    expect(kinder).toBeGreaterThan(2);
    expect(kinder).toBeLessThan(day);
    expect(week).toBeLessThan(kinder);
    expect(week).toBeLessThan(2);
    expect(master).toBeLessThan(0.5);
  });
  it('is the same every time, small, low and inside the edge', () => {
    for (let s = 1; s <= 30; s++) {
      const a = airUnder(s, 0, 60, 60, round);
      expect(airUnder(s, 0, 60, 60, round)).toEqual(a);
      for (const b of a.bubbles) {
        expect(2 * b.r).toBeGreaterThanOrEqual(1);
        expect(2 * b.r).toBeLessThanOrEqual(6);
        expect(b.high).toBeLessThan(0.5);
        expect(round(b.x, b.y)).toBeGreaterThan(b.r);
        expect(airHeight(a, b.x, b.y)).toBeGreaterThan(0.6 * b.high);
      }
    }
  });
  it('a short pleat now and then from a clumsy hand, hardly ever from a fair one', () => {
    const creased = (rub: number) => Array.from({ length: 100 }, (_, s) => airUnder(s + 1, rub, 60, 60, round).pleats.length).reduce((a, b) => a + b, 0);
    expect(creased(0)).toBeGreaterThan(35);
    expect(creased(0.5)).toBeLessThan(10);
    expect(creased(0.75)).toBe(0);
  });
  it('how well it was rubbed follows the skill, and a Pressing that was set', () => {
    const glue = { type: 'none' as const, amount: 0.5, mess: 0, lift: 0 };
    expect(rubbedDown(0.5, glue)).toBe(0.5);
    expect(rubbedDown(0.5, { ...glue, pressing: 0, pressingV: 2 })).toBeLessThan(0.1);
    expect(rubbedDown(0.25, { ...glue, pressing: 1, pressingV: 2 })).toBeGreaterThan(0.5);
    expect(rubbedDown(1, { ...glue, pressing: 0, pressingV: 2 })).toBe(1);
  });
  it('goes into the piece: raised in the lift field and in mm for the bent views; other pieces are left alone', () => {
    const w = 240, k = 4;
    const fields = new Float32Array(4 * w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) fields[4 * (y * w + x)] = round((x + 0.5) / k, (y + 0.5) / k) * k;
    const data = new Uint8ClampedArray(4 * w * w).fill(150);
    const piece = { key: 'main', seed: 7, width: w, height: w, fields, albedo: { width: w, height: w, data }, version: 'v', paper: getPaperType('glossy-photo'), look: { paper: { vinyl: 0, gloss: 0.7 } } } as unknown as BuiltPiece;
    const plain = { ...piece, look: { paper: {} } } as unknown as BuiltPiece;
    const [a, b] = pressedStickers([piece, plain], k);
    expect(b).toBe(plain);
    expect(a.version).not.toBe('v');
    let high = 0;
    for (let i = 0; i < w * w; i++) high = Math.max(high, a.worn![4 * i + 1]);
    expect(high).toBeGreaterThan(0.1);
    expect(high).toBeLessThan(0.6);
    expect(a.albedo.data.some((v, i) => i % 4 !== 3 && v !== 150)).toBe(true);
    expect(a.plain!.data.every((v) => v === 150)).toBe(true);
    expect(data.every((v) => v === 150)).toBe(true);
  });
});
