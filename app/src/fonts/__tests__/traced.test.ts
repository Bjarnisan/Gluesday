/** The outline of a letter from its picture (geom.ts traceMask) passes over what is all paper or all empty: the same outline wherever in a row the letter lies, and all of it. */
import { expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { fbm2D } from '../../geometry/noise';
import { pointInRings } from '../../geometry/polygon';
import { mulberry32 } from '../../util/random';
import { rasterizeRings, traceMask } from '../geom';

type Raster = Parameters<typeof traceMask>[0];

/** Blots with soft edges, some of them a dot, in a picture that is empty at its rim. */
function blots(seed: number, w: number, h: number): Raster {
  const r = mulberry32(seed), all = Array.from({ length: 11 }, () => [r() * w, r() * h, 1 + 0.16 * w * r() ** 2]), data = new Uint8ClampedArray(w * h);
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) data[j * w + i] = 127.5 + 200 * (Math.max(...all.map(([x, y, R]) => R - Math.hypot(i - x, j - y))) + 0.5 * fbm2D(i, j, seed, 4, 2));
  return { width: w, height: h, data: new Uint8Array(data.buffer) } as Raster;
}

it('is the same wherever the letter lies', () => {
  let parts = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const w = 80 + seed, h = 50, m = blots(seed, w, h), was = traceMask(m, 127.5, 0);
    expect(was.length).toBeGreaterThan(0);
    parts += was.length;
    for (const left of [1, 2, 3, 6]) for (const right of [0, 1, 2]) {
      const W = w + left + right, data = new Uint8Array(W * h);
      for (let j = 0; j < h; j++) data.set(m.data.subarray(j * w, (j + 1) * w) as Uint8Array, j * W + left);
      const now = traceMask({ width: W, height: h, data } as Raster, 127.5, 0);
      expect(now.map((r) => r.length)).toEqual(was.map((r) => r.length));
      expect(Math.max(...now.flatMap((r, n) => r.map(([x, y], i) => Math.hypot(x - left - was[n][i][0], y - was[n][i][1]))))).toBeLessThan(1e-4);
    }
  }
  expect(parts).toBeGreaterThan(24);
});

it('has all that is paper within it and nothing else', () => {
  for (let seed = 20; seed < 28; seed++) {
    const w = 97 + seed, h = 66, m = blots(seed, w, h), rings = traceMask(m, 127.5, 0);
    let wrong = 0, paper = 0;
    for (let k = 0; k < w * h; k++) {
      const on = m.data[k] > 127.5;
      paper += +on;
      if (pointInRings((k % w) + 0.5, Math.floor(k / w) + 0.5, rings) !== on) wrong++;
    }
    expect(paper).toBeGreaterThan(200);
    // (specks of less than half a pixel are left out)
    expect(wrong).toBeLessThan(0.002 * paper + 2);
  }
});

it('two bits that touch at a corner are one where there is paper between them, and else two', () => {
  for (const mirrored of [false, true]) for (const [between, parts] of [[60, 1], [0, 2]] as const) {
    const data = new Uint8Array(144).fill(0), at = (x: number, y: number, v: number): void => void (data[y * 12 + (mirrored ? 11 - x : x)] = v);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) at(2 + i, 2 + j, 250), at(6 + i, 6 + j, 250);
    at(6, 5, between), at(5, 6, between);
    expect(traceMask({ width: 12, height: 12, data } as Raster, 127.5, 0).length, `${mirrored} ${between}`).toBe(parts);
  }
});

it('a filled letter has the area of its outline, in every row', () => {
  const m = rasterizeRings([[[10.3, 5.2], [130.6, 5.2], [130.6, 60.7], [10.3, 60.7]], [[40, 20], [40, 40], [90, 40], [90, 20]]], 150, 70);
  for (let j = 0; j < 70; j++) {
    let sum = 0;
    for (let i = 0; i < 150; i++) sum += m.data[j * 150 + i] / 255;
    const tall = Math.max(0, Math.min(j + 1, 60.7) - Math.max(j, 5.2)), wide = 120.3 - (j >= 20 && j < 40 ? 50 : 0);
    expect(Math.abs(sum - tall * wide), `row ${j}`).toBeLessThan(0.35);
  }
});

// (the last test of the file: util/__tests__/workOf.ts)
it('what is empty costs next to nothing', async () => {
  const W = 600, H = 400, data = new Uint8Array(W * H);
  for (let j = 190; j < 210; j++) data.fill(255, j * W + 290, j * W + 310);
  await counted(() => import('../geom'), (m, workOf) => {
    // (1.8 for each point when written: whether it is paper is asked of every one. It was 27)
    expect(workOf(() => m.traceMask({ width: W, height: H, data } as Raster)) / (W * H)).toBeLessThan(2.5);
  });
});
