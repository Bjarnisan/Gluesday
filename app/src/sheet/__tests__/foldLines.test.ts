/** Print on a wrinkled sheet is rubbed pale along the sharp folds of the relief that is drawn, as a net that hangs together (CUT-245): held to what was measured on a real print. */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { foldLines, foldRelief, foldWear } = await import('../foldLines');

const W = 54, H = 40, P = 10, SPOTS = Array.from({ length: 10 }, (_, s) => [s * 31.7 + 3, s * 77.1] as const);
type Wear = ((x: number, y: number) => number) | null;
type Lines = ReturnType<typeof foldLines>;
/** How much the slope changes across a spot, in the way it changes most, within 0.3 mm (by a measure of this test's own), and how much only the sharpest share of the sheet has. */
function bends(wrinkle: number, spot: readonly [number, number]): { at(x: number, y: number): number; top(share: number): number } {
  const relief = foldRelief(wrinkle, spot, W, H), a: [number, number] = [0, 0], b: [number, number] = [0, 0], WAYS = 12, all: number[] = [];
  const at = (x: number, y: number): number => { let most = 0; for (let q = 0; q < WAYS; q++) { const c = Math.cos((q * Math.PI) / WAYS), s = Math.sin((q * Math.PI) / WAYS); relief(x + 0.3 * c, y + 0.3 * s, a); relief(x - 0.3 * c, y - 0.3 * s, b); most = Math.max(most, Math.abs((a[0] - b[0]) * c + (a[1] - b[1]) * s)); } return most; };
  for (let y = 0.5; y < H - 0.5; y += 0.31) for (let x = 0.5; x < W - 0.5; x += 0.31) all.push(at(x, y));
  all.sort((p, q) => p - q);
  return { at, top: (share) => all[Math.floor((1 - share) * all.length)] };
}
/** Share of the sheet (%) where more than so much of the paper shows. */
const over = (f: Wear, ...most: number[]): number[] => {
  const n = most.map(() => 0);
  if (f) for (let y = 0.05; y < H; y += 1 / P) for (let x = 0.05; x < W; x += 1 / P) { const v = f(x, y); most.forEach((m, i) => { if (v > m) n[i]++; }); }
  return n.map((v) => (100 * v) / (W * H * P * P));
};
const near = (l: Lines[number], x: number, y: number): number => l.x.reduce((v, X, i) => Math.min(v, Math.hypot(X - x, l.y[i] - y)), Infinity);

describe('rubbed print on a wrinkled sheet', { timeout: 120000 }, () => {
  it.each(SPOTS.map((s, i) => [i, s] as const))('Wrinkles 80, sheet %i: much of it, and pale', (_i, spot) => {
    const [pale, light, white] = over(foldWear(0.8, spot, W, H), 0.05, 0.35, 0.7);
    expect(pale).toBeGreaterThanOrEqual(8);
    expect(pale).toBeLessThanOrEqual(16);
    expect(light).toBeLessThanOrEqual(1.2);
    expect(white).toBeLessThanOrEqual(0.1);
  });

  it('lies on the sharp folds, and is paler the sharper they are', () => {
    for (const spot of SPOTS) {
      const b = bends(0.8, spot), lines = foldLines(0.8, spot, W, H), sharp = b.top(0.1), fold = b.top(0.35), strong = { on: 0, all: 0 }, all = { on: 0, all: 0 }, pairs: [number, number][] = [];
      for (const l of lines) for (let i = 0; i < l.x.length; i++) {
        const v = b.at(l.x[i], l.y[i]);
        pairs.push([v, l.rubbed[i]]);
        if (l.rubbed[i] < 0.05) continue;
        all.all++; if (v >= fold) all.on++;
        if (l.rubbed[i] > 0.25) { strong.all++; if (v >= sharp) strong.on++; }
      }
      expect(all.on / all.all).toBeGreaterThan(0.9);
      expect(strong.on / strong.all).toBeGreaterThan(0.85);
      pairs.sort((p, q) => p[0] - q[0]);
      const mean = (q: [number, number][]): number => q.reduce((n, p) => n + p[1], 0) / q.length, third = Math.floor(pairs.length / 3);
      expect(mean(pairs.slice(-third))).toBeGreaterThan(1.3 * mean(pairs.slice(0, third)));
    }
  });

  it('is one net, or a few: no line stands alone, and a free end has nearly nothing left', () => {
    for (const spot of SPOTS) {
      const lines = foldLines(0.8, spot, W, H), net = lines.map((_, i) => i), root = (i: number): number => (net[i] === i ? i : root(net[i]));
      for (const [i, l] of lines.entries()) for (let k = 0; k < i; k++) if (l.x.some((x, m) => near(lines[k], x, l.y[m]) < 0.35)) net[root(i)] = root(k);
      const long = new Map<number, number>();
      lines.forEach((l, i) => long.set(root(i), (long.get(root(i)) ?? 0) + l.x.length * 0.25));
      expect(lines.length).toBeGreaterThan(4);
      expect(Math.min(...long.values())).toBeGreaterThan(12);
      for (const [i, l] of lines.entries()) for (const m of [0, l.x.length - 1]) {
        const x = l.x[m], y = l.y[m];
        if (Math.min(x, y, W - x, H - y) < 1 || lines.some((q, k) => k !== i && near(q, x, y) < 0.35)) continue;
        expect(l.rubbed[m]).toBeLessThan(0.1);
      }
    }
  });

  it('is soft: brightest in the middle, run out within 3 mm, a fine speckle and no veil', () => {
    for (const spot of SPOTS.slice(0, 4)) {
      const f = foldWear(0.8, spot, W, H)!, lines = foldLines(0.8, spot, W, H), sum = [0, 0, 0, 0, 0];
      let rough = 0, mean = 0, n = 0;
      for (const l of lines) for (let i = 2; i + 2 < l.x.length; i++) {
        expect(l.wide[i]).toBeLessThanOrEqual(3);
        if (l.rubbed[i] < 0.1) continue;
        const dx = (l.x[i + 2] - l.x[i - 2]), dy = (l.y[i + 2] - l.y[i - 2]), long = Math.hypot(dx, dy);
        // (only where no other line is)
        if (lines.some((q) => q !== l && near(q, l.x[i], l.y[i]) < 4)) continue;
        for (const side of [-1, 1]) [0, 0.35, 0.7, 1.3, 3].forEach((d, k) => (sum[k] += f(l.x[i] - (side * d * dy) / long, l.y[i] + (side * d * dx) / long)));
        // (from one dot to the next a tenth of a mm on)
        for (let k = 0; k < 4; k++) { const a = f(l.x[i] + 0.1 * k, l.y[i]), b = f(l.x[i] + 0.1 * k + 0.1, l.y[i]); rough += Math.abs(a - b); mean += (a + b) / 2; n++; }
      }
      expect(n).toBeGreaterThan(50);
      for (let k = 1; k < 5; k++) expect(sum[k]).toBeLessThan(sum[k - 1]);
      expect(sum[1]).toBeGreaterThan(0.45 * sum[0]); // (no hard side)
      expect(sum[4]).toBeLessThan(0.05 * sum[0]);
      expect(rough / mean).toBeGreaterThan(0.1);
    }
  });

  it('keeps to the paper: the picture of a piece is half as wide again as the piece', () => {
    const box = [13, 12, 13 + W, 12 + H] as const;
    for (const spot of SPOTS) {
      const f = foldWear(0.8, spot, W + 26, H + 24, 0.13, box)!;
      const [pale] = over((x, y) => f(x + 13, y + 12), 0.05);
      expect(pale).toBeGreaterThanOrEqual(8);
      expect(pale).toBeLessThanOrEqual(16);
      for (const l of foldLines(0.8, spot, W + 26, H + 24, box)) for (let i = 0; i < l.x.length; i++) expect(l.x[i] >= 12.9 && l.y[i] >= 11.9 && l.x[i] <= 13.1 + W && l.y[i] <= 12.1 + H).toBe(true);
    }
  });

  it('is nothing at 30 %, a few faint folds at half, and more the more it is wrinkled', () => {
    const sum = (w: number): number => SPOTS.reduce((n, spot) => n + over(foldWear(w, spot, W, H), 0.05)[0] / SPOTS.length, 0);
    for (const spot of SPOTS) { expect(foldWear(0.3, spot, W, H)).toBeNull(); expect(over(foldWear(0.5, spot, W, H), 0.25)[0]).toBeLessThan(0.1); }
    const [a, b, c] = [0.5, 0.65, 0.9].map(sum);
    expect(a).toBeGreaterThan(0.1);
    expect(a).toBeLessThan(4);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });
});
