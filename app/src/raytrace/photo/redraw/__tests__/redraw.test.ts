import { describe, expect, it } from 'vitest';
import type { PixelImage } from '../../../../engine/renderModes';
import type { RtCamera } from '../../../scene';
import { sameness } from '../check';
import { workSize } from '../client';
import { compose, detailBack } from '../compose';
import { keepMask, smoothOut, type KeepMask } from '../keepMask';

const W = 300, H = 400;
type RGB = [number, number, number];
/** A white card with coloured squares: [x, y, side, colour]. */
function card(squares: [number, number, number, RGB][], light = 1): PixelImage {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c: RGB = [225, 222, 215];
      for (const [sx, sy, side, col] of squares) if (x >= sx && x < sx + side && y >= sy && y < sy + side) c = col;
      data.set([c[0] * light, c[1] * light, c[2] * light, 255], 4 * (y * W + x));
    }
  }
  return { width: W, height: H, data };
}
const RED: RGB = [170, 30, 40], GREEN: RGB = [30, 110, 60], YELLOW: RGB = [235, 190, 60];
const base: [number, number, number, RGB][] = [[40, 60, 80, RED], [160, 200, 90, GREEN], [220, 60, 8, YELLOW]];
const box = (x0: number, y0: number, x1: number, y1: number): KeepMask => ({ width: W, height: H, data: Uint8Array.from({ length: W * H }, (_, p) => (p % W >= x0 && p % W < x1 && ((p / W) | 0) >= y0 && ((p / W) | 0) < y1 ? 255 : 0)) });

describe('the same card', () => {
  it('is the same in another light, and with an edge that moved a dot', () => {
    expect(sameness(card(base), card(base)).same).toBe(true);
    expect(sameness(card(base), card(base, 0.85)).same).toBe(true);
    expect(sameness(card(base), card([[41, 61, 80, RED], base[1], base[2]])).same).toBe(true);
  });
  it('is not when a piece is gone, new or of another colour', () => {
    expect(sameness(card(base), card(base.slice(1))).same).toBe(false);
    expect(sameness(card(base), card([...base, [100, 320, 40, RED]])).same).toBe(false);
    expect(sameness(card(base), card([[40, 60, 80, GREEN], base[1], base[2]])).same).toBe(false);
  });
  it('is not when a small yellow light turned grey', () => {
    const got = sameness(card(base), card([base[0], base[1], [220, 60, 8, [150, 148, 146]]]));
    expect(got.same).toBe(false);
    expect(got.at![0]).toBeCloseTo(224 / W, 1);
  });
  it('does not look off the card, or where a photo is put back', () => {
    const changed = card([...base, [10, 340, 40, RED]]);
    expect(sameness(card(base), changed, null, box(30, 30, 270, 320)).same).toBe(true);
    expect(sameness(card(base), changed, box(0, 330, 60, 400)).same).toBe(true);
  });
});

describe('photos put back', () => {
  const exact = card([[60, 80, 150, [200, 140, 110]], [100, 120, 30, [40, 30, 25]]]);
  // the generator drew another face there, and made everything a tenth darker
  const redrawn = card([[60, 80, 150, [120, 160, 90]]], 0.9);
  const keep = box(55, 75, 215, 235);
  const out = compose(exact, redrawn, keep);

  it('inside the mask nothing but the brightness differs from the exact photo', () => {
    let gains = [Infinity, -Infinity];
    for (let y = 80; y < 230; y++) {
      for (let x = 60; x < 210; x++) {
        const i = 4 * (y * W + x), k = [0, 1, 2].map((c) => out.data[i + c] / exact.data[i + c]);
        for (let c = 0; c < 3; c++) expect(Math.abs(out.data[i + c] - exact.data[i + c] * k[1])).toBeLessThanOrEqual(2);
        gains = [Math.min(gains[0], k[1]), Math.max(gains[1], k[1])];
      }
    }
    // (as dark as the card around it became, and evenly so)
    expect(gains[0]).toBeGreaterThan(0.86);
    expect(gains[1]).toBeLessThan(0.94);
  });
  it('outside it, away from the edge, it is the redrawn picture', () => {
    const i = 4 * (300 * W + 40);
    expect([...out.data.slice(i, i + 3)]).toEqual([...redrawn.data.slice(i, i + 3)]);
  });
  it('without photos it is the redrawn picture', () => {
    expect(compose(exact, redrawn, null).data).toEqual(redrawn.data);
  });
});

describe('fine detail', () => {
  const grain = card([base[0]]);
  for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) grain.data[4 * p + c] += (p + ((p / W) | 0)) % 2 ? 6 : -6;
  const flat = card([base[0]]);
  const at = (px: PixelImage, x: number, y: number) => px.data[4 * (y * W + x)];

  it('comes back where the redrawn picture shows the same', () => {
    const out = detailBack(grain, flat, 2);
    expect(at(out, 201, 300) - at(out, 200, 300)).toBeGreaterThan(6);
  });
  it('not where it shows something else, and not when nothing was made smaller', () => {
    const other = card([base[0], [150, 250, 100, GREEN]]);
    const out = detailBack(grain, other, 2);
    expect(Math.abs(at(out, 201, 300) - at(out, 200, 300))).toBeLessThan(2);
    expect(detailBack(grain, flat, 1)).toBe(flat);
  });
});

describe('the mask', () => {
  // straight down from 1000 mm: a sheet of 100 x 100 mm fills half of the picture each way
  const cam: RtCamera = { eye: [0, 0, 1000], forward: [0, 0, -1], right: [0.1, 0, 0], down: [0, -0.1, 0] };
  const square = new Float32Array([-50, -50, 0, 50, -50, 0, 50, 50, 0, -50, -50, 0, 50, 50, 0, -50, 50, 0]);
  it('covers the sheet and a little more', () => {
    const m = keepMask(square, cam, 200, 200)!;
    expect(m.data[100 * 200 + 100]).toBe(255);
    expect(m.data[100 * 200 + 50]).toBe(255);
    expect(m.data[100 * 200 + 40]).toBe(0);
    expect(keepMask(new Float32Array(0), cam, 200, 200)).toBeNull();
  });
  it('has no teeth along its side', () => {
    const w = 60, h = 60, data = Uint8Array.from({ length: w * h }, (_, p) => {
      const x = p % w, y = (p / w) | 0;
      return y >= 10 && y < 50 && x >= (y % 8 < 4 ? 20 : 24) && x < 45 ? 255 : 0;
    });
    smoothOut(data, w, h, 4);
    for (let y = 16; y < 44; y++) expect(data[y * w + 21]).toBe(data[(y + 4) * w + 21]);
    expect(data[30 * w + 50]).toBe(0);
  });
  it('the size sent is the size the helper works at', () => {
    expect(workSize(1500, 2000)).toEqual([1152, 1536]);
    expect(workSize(672, 896)).toEqual([672, 896]);
    expect(workSize(100, 100)).toEqual([256, 256]);
  });
});
