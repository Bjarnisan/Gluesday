/**
 * Filling and tracing outlines pass over what is all inside or all outside in whole stretches (raster.ts, contour.ts), and a sheet is changed only where the cut
 * is (cutAway.ts). What comes out is what comes out of asking every point, wherever in a stretch an outline runs.
 */
import { describe, expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { mulberry32 } from '../../util/random';
import { marchingSquares } from '../contour';
import { cutAway, keptInside } from '../cutAway';
import { fbm2D } from '../noise';
import { pointInRings, type Ring } from '../polygon';
import { rasterizeCoverage } from '../raster';

const area = (rings: readonly Ring[]): number => rings.reduce((all, r) => all + r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + (x * v - u * y) / 2; }, 0), 0);
/** Blots of all sizes in an empty picture, a few points and whole stretches. */
function picture(seed: number, w: number, h: number): Float32Array {
  const r = mulberry32(seed), blots = Array.from({ length: 14 }, () => [r() * w, r() * h, 0.6 + 0.25 * w * r() ** 3]);
  return Float32Array.from({ length: w * h }, (_, k) => { const x = k % w, y = Math.floor(k / w); return Math.max(...blots.map(([a, b, R]) => R - Math.hypot(x - a, y - b))) + 0.4 * fbm2D(x, y, seed, 5, 2); });
}

describe('tracing', () => {
  it('is the same wherever in the row the picture lies', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = 90 + seed, h = 60, f = picture(seed, w, h), was = marchingSquares(f, w, h, 0);
      expect(was.length).toBeGreaterThan(2);
      for (const left of [1, 2, 3, 5]) for (const right of [0, 1, 2, 3]) {
        const W = w + left + right, g = new Float32Array(W * h).fill(-1);
        for (let j = 0; j < h; j++) g.set(f.subarray(j * w, (j + 1) * w), j * W + left);
        // (a blot that is cut off at the side of the picture is closed there, between the two columns: those are another thing)
        const whole = (rings: Ring[], off: number): string[] => rings.filter((r) => r.every(([x]) => x - off > 1 && x - off < w - 1)).map((r) => JSON.stringify(r.map(([x, y]) => [Math.round(1e6 * (x - off)), Math.round(1e6 * y)])));
        expect(whole(marchingSquares(g, W, h, 0), left)).toEqual(whole(was, 0));
      }
    }
  });
  it('has every point that is inside within its outlines, and no other', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = 101 + seed, h = 77, f = picture(seed, w, h), rings = marchingSquares(f, w, h, 0);
      let wrong = 0;
      for (let k = 0; k < f.length; k++) if (Math.abs(f[k]) > 1e-3 && pointInRings((k % w) + 0.5, Math.floor(k / w) + 0.5, rings) !== f[k] > 0) wrong++;
      expect(wrong).toBe(0);
    }
  });
});

describe('filling', () => {
  it('covers as much as the outline holds, and every row of it, wherever it lies', () => {
    const r = mulberry32(5);
    for (let k = 0; k < 60; k++) {
      // (sides that run far in one row, steep ones, and a hole)
      const x = 3 + 300 * r(), y = 3 + 20 * r(), w = 2 + 290 * r(), h = 2 + 60 * r(), lean = 20 * (r() - 0.5), ring: Ring = [[x, y], [x + w, y + 0.3 * r()], [x + w + lean, y + h], [x + lean * 0.1, y + h * (0.9 + 0.1 * r())]];
      const hole: Ring = [[x + 0.3 * w, y + 0.3 * h], [x + 0.3 * w, y + 0.6 * h], [x + 0.6 * w, y + 0.6 * h], [x + 0.6 * w, y + 0.3 * h]], W = 640, H = 100, c = rasterizeCoverage([ring, hole], W, H);
      expect(c.reduce((a, b) => a + b, 0)).toBeCloseTo(Math.abs(area([ring])) - Math.abs(area([hole])), 1);
      let wrong = 0;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = c[j * W + i]; if ((v === 0 || v === 1) && pointInRings(i + 0.5, j + 0.5, [ring, hole]) !== (v === 1)) wrong++; }
      expect(wrong).toBe(0);
    }
  });
});

describe('a cut in a sheet', () => {
  const page: Ring[] = [[[0, 0], [60, 0], [60, -80], [0, -80]]], disc = (x: number, y: number, R: number): Ring => Array.from({ length: 48 }, (_, i) => [x + R * Math.cos((i * Math.PI) / 24), y + R * Math.sin((i * Math.PI) / 24)]);
  it.each([['in its middle', 30, -40], ['over its left side', 0.4, -40], ['over its top', 30, 0], ['at a corner', 60, -80], ['beside it', 64.9, -40]])('%s takes what lies under it, and leaves the rest', (_, x, y) => {
    const hole = [disc(x, y, 5)], left = cutAway(hole, page), kept = keptInside(hole, page);
    let under = 0;
    for (let j = 0; j < 400; j++) for (let i = 0; i < 300; i++) { const X = 0.2 * i + 0.1, Y = -0.2 * j - 0.1; if (pointInRings(X, Y, hole)) under += 0.04; }
    expect(Math.abs(Math.abs(area(left)) - (4800 - under))).toBeLessThan(1);
    expect(Math.abs(Math.abs(area(kept)) - under)).toBeLessThan(1);
  });
});

// (the last test of the file: util/__tests__/workOf.ts)
it('what is empty costs next to nothing', async () => {
  const ring: Ring = [[400, 400], [460, 400], [460, 460], [400, 460]], W = 900, H = 900;
  await counted(async () => ({ ...(await import('../raster')), ...(await import('../contour')) }), (m, workOf) => {
    let c!: Float32Array;
    // (0.1 and 2.8 for each point when written: whether it is inside is still asked of every one. They were 3 and 4)
    expect(workOf(() => (c = m.rasterizeCoverage([ring], W, H))) / (W * H)).toBeLessThan(0.2);
    expect(workOf(() => m.marchingSquares(c, W, H, 0.5)) / (W * H)).toBeLessThan(3.3);
  });
});
