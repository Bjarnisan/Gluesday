/**
 * Photo colour speed-up: the fast path (nodes worked out when needed, the picture's colours remembered between steps) gives the
 * same bytes as the code before it (adjustReference.ts: the whole cube, every pixel on its own), for every colour, on every path.
 */
import { describe, expect, it } from 'vitest';
import { applyAdjust, forgetRememberedPicture } from '../adjust';
import { applyAdjustReference } from './adjustReference';
import type { ConditionId } from '../media';
import type { PhotoAdjust } from '../../model/types';

const CONDITIONS: Array<ConditionId | null> = [null, 'crpc7', 'crpc6', 'crpc5', 'crpc4', 'crpc3', 'crpc1'];
const FIELDS = ['brightness', 'contrast', 'colour', 'warmth', 'shadows', 'highlights', 'cast'] as const;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Something like a photo: smooth light and colour over the frame, grain, some flat and clipped areas, varied alpha. */
function photo(w: number, h: number, seed: number, alpha = false): Uint8ClampedArray {
  const r = rng(seed);
  const d = new Uint8ClampedArray(w * h * 4);
  const [a, b, c] = [r() * 6, r() * 6, r() * 6];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const u = x / w, v = y / h;
      const grain = (r() - 0.5) * 18;
      const L = 128 + 120 * Math.sin(a * u + b * v) * Math.cos(c * v);
      d[i] = L + 60 * Math.sin(5 * u + a) + grain;
      d[i + 1] = L + 50 * Math.cos(4 * v + b) + grain;
      d[i + 2] = L - 70 * Math.sin(3 * (u + v) + c) + grain;
      if (u > 0.8 && v > 0.8) d.fill(250, i, i + 3); // a blown-out corner
      d[i + 3] = alpha ? (x * 7 + y * 3) & 255 : 255;
    }
  return d;
}

function setting(r: () => number): PhotoAdjust {
  const a: PhotoAdjust = {};
  for (const f of FIELDS) if (r() < 0.6) a[f] = Math.round(r() * 200 - 100);
  return a;
}

/** Applies `a` with both and expects the same bytes (and the input array back). */
function same(src: Uint8ClampedArray | Uint8Array, a: PhotoAdjust, cond: ConditionId | null, what: string): void {
  const fast = src.slice();
  const slow = src.slice();
  expect(applyAdjust(fast, a, cond)).toBe(fast);
  applyAdjustReference(slow, a, cond);
  let bad = -1;
  for (let i = 0; i < fast.length && bad < 0; i++) if (fast[i] !== slow[i]) bad = i;
  expect(bad, `${what}: first different byte`).toBe(-1);
}

describe('the fast path gives the old bytes', () => {
  it('for every 24-bit colour: 16 pictures of a million colours each, a new picture and then a second step on it', () => {
    forgetRememberedPicture();
    const r = rng(7);
    const W = 1 << 20;
    for (let part = 0; part < 16; part++) {
      const d = new Uint8ClampedArray(W * 4);
      for (let i = 0; i < W; i++) {
        const k = part * W + i;
        d[4 * i] = k & 255;
        d[4 * i + 1] = (k >>> 8) & 255;
        d[4 * i + 2] = k >>> 16;
        d[4 * i + 3] = 255;
      }
      const cond = CONDITIONS[part % CONDITIONS.length];
      same(d, setting(r), cond, `part ${part}, first step`);
      same(d, setting(r), cond, `part ${part}, second step`);
    }
  }, 300_000);

  it('for a picture with too many colours to remember (every colour at once: each pixel on its own)', () => {
    const d = new Uint8ClampedArray((1 << 24) * 4);
    for (let k = 0; k < 1 << 24; k++) {
      d[4 * k] = k >>> 16;
      d[4 * k + 1] = k & 255;
      d[4 * k + 2] = (k >>> 8) & 255;
      d[4 * k + 3] = k & 255;
    }
    same(d, { brightness: 37, contrast: -22, colour: 55, warmth: -40, shadows: 30, highlights: -25, cast: 18 }, 'crpc1', 'all colours');
  }, 300_000);

  it('for drags on every slider, on every paper', () => {
    forgetRememberedPicture();
    const src = photo(320, 240, 11);
    let n = 0;
    for (const f of FIELDS)
      for (let v = -100; v <= 100; v += 25) {
        const cond = CONDITIONS[n++ % CONDITIONS.length];
        same(src, { [f]: v, colour: f === 'colour' ? v : 15 }, cond, `${f} ${v} ${cond}`);
      }
  }, 300_000);

  it('for many settings on several photos, with see-through pixels', () => {
    const r = rng(3);
    for (let p = 0; p < 4; p++) {
      const src = photo(200 + 40 * p, 150, 100 + p, p % 2 === 1);
      for (let s = 0; s < 8; s++) same(src, setting(r), CONDITIONS[(p + s) % CONDITIONS.length], `photo ${p} setting ${s}`);
    }
  }, 300_000);

  it('when the same setting comes again, and when it comes back after another', () => {
    forgetRememberedPicture();
    const src = photo(256, 192, 5);
    const a = { brightness: 40, warmth: -30 }, b = { contrast: 60, cast: 20 };
    same(src, a, 'crpc4', 'a');
    same(src, a, 'crpc4', 'a again');
    same(src, b, 'crpc4', 'b');
    same(src, a, 'crpc4', 'a after b');
    same(src, a, null, 'a on another paper');
  });

  it('when some pixels changed between steps, and for another picture of the same size', () => {
    forgetRememberedPicture();
    const src = photo(256, 192, 21);
    same(src, { brightness: 20 }, 'crpc7', 'first');
    const touched = src.slice();
    for (let i = 0; i < 2000; i++) touched[(i * 977) % touched.length] = (i * 31) & 255;
    same(touched, { brightness: 21 }, 'crpc7', 'some pixels changed');
    const other = photo(256, 192, 22);
    same(other, { brightness: 22 }, 'crpc7', 'another picture');
    same(other, { brightness: 23 }, 'crpc7', 'another picture, next step');
    same(src, { brightness: 24 }, 'crpc7', 'the first picture again');
  });

  it('for plain bytes, an array that does not start on a 4-byte boundary, and a length that ends in part of a pixel', () => {
    const src = photo(64, 48, 9);
    same(new Uint8Array(src), { colour: 70, shadows: -40 }, 'crpc3', 'Uint8Array');
    const big = new Uint8ClampedArray(src.length + 8);
    big.set(src, 1);
    const view = big.subarray(1, 1 + src.length);
    const want = applyAdjustReference(src.slice(), { highlights: 45 }, 'crpc5');
    applyAdjust(view, { highlights: 45 }, 'crpc5');
    expect(Array.from(view)).toEqual(Array.from(want));
    expect([big[0], big[big.length - 1]]).toEqual([0, 0]);
    same(src.subarray(0, src.length - 2), { warmth: 80 }, null, 'two bytes over');
  });

  it('neutral settings still leave the array untouched', () => {
    const src = photo(32, 32, 1);
    const d = src.slice();
    expect(applyAdjust(d, { brightness: 0 }, 'crpc1')).toBe(d);
    expect(Array.from(d)).toEqual(Array.from(src));
  });
});
