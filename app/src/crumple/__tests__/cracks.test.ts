import { describe, expect, it } from 'vitest';
import { cracksAlong, harmAt, harmOf, nearBits, type Torn } from '../cracks';

const W = 60, H = 40, PX = 10;
/** Shares of the sheet that show bare paper, inside `box` (mm). */
function bare(creases: Torn[], box = [0, 0, W, H], seed = 1): number {
  const d = new Float32Array(W * H * PX * PX).fill(4);
  nearBits(cracksAlong(creases, seed), W * PX, H * PX, PX, PX, (at, v) => { if (v < d[at]) d[at] = v; });
  let n = 0;
  for (let y = box[1] * PX; y < box[3] * PX; y++) for (let x = box[0] * PX; x < box[2] * PX; x++) if (d[y * W * PX + x] < 0) n++;
  return n / ((box[2] - box[0]) * (box[3] - box[1]) * PX * PX);
}
const crease = (harm: number, y = 20): Torn => ({ pts: Array.from({ length: 17 }, (_, i) => [6 + 3 * i, y]), harm: Array.from({ length: 17 }, () => harm) });

describe('how print cracks along a crease', () => {
  it('the sharper the bend, the more; hardly bent paper keeps its print, and an inward bend shows less', () => {
    expect(harmOf(0.4)).toBe(0);
    expect(harmOf(1.2)).toBeGreaterThan(0.25);
    expect(harmOf(-1.2)).toBeLessThan(harmOf(1.2));
    expect(bare([crease(0)])).toBe(0);
    const [weak, sharp] = [bare([crease(0.35)]), bare([crease(1)])];
    expect(weak).toBeGreaterThan(0);
    expect(sharp).toBeGreaterThan(3 * weak);
  });
  it('is a hair: 48 mm of the sharpest crease show a line some 0.2 to 0.4 mm wide, close to it', () => {
    const mm2 = bare([crease(1)], [0, 18, W, 22]) * W * 4;
    expect(mm2 / 48).toBeGreaterThan(0.15);
    expect(mm2 / 48).toBeLessThan(0.45);
  });
  it('is worst where creases meet', () => {
    const star: Torn[] = [0, 1, 2].map((k) => ({ pts: [0, 1, 2, 3, 4].map((i) => [30 + 4 * i * Math.cos(k * 2.1), 20 + 4 * i * Math.sin(k * 2.1)]), harm: [0.9, 0.9, 0.9, 0.9, 0.9] }));
    let middle = 0, along = 0;
    for (let seed = 1; seed <= 12; seed++) { middle += bare(star, [28, 18, 32, 22], seed); along += bare(star, [36, 18, 40, 22], seed); }
    expect(middle).toBeGreaterThan(1.3 * along);
  });
  it('does not pile up where many creases run side by side: the sheet gives way along the ones it has', () => {
    const [one, many] = [[crease(0.6)], Array.from({ length: 12 }, (_, i) => crease(0.6, 19 + i / 6))].map((q) => bare(q, [0, 17, W, 23]));
    expect(many).toBeGreaterThan(one);
    expect(many).toBeLessThan(6 * one);
  });
  it('is the same again for the same creases', () => {
    expect([...cracksAlong([crease(0.8)])]).toEqual([...cracksAlong([crease(0.8)])]);
  });
  it('how near it is tells how bad it was', () => {
    expect(harmAt(4)).toBe(0);
    expect(harmAt(-0.13)).toBeCloseTo(1, 1);
    expect(harmAt(-0.05)).toBeGreaterThan(harmAt(0));
  });
});
