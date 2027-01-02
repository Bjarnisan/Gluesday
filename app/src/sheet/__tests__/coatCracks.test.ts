/** A glossy coat splits over sharp folds into white hairlines: fine, branched, broken, never straight or even, and only on the folds (CUT-248). */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { foldLines, hardOf } = await import('../foldLines');
const { crackedAt, cracksOf, STEP_MM } = await import('../coatCracks');
const { pinchRidges } = await import('../pinch');
type Crack = ReturnType<typeof cracksOf>[number];

const W = 54, H = 40, SPOTS = Array.from({ length: 8 }, (_, s) => [s * 31.7 + 3, s * 77.1] as const);
const on = (wrinkle: number, n: number): Crack[] => cracksOf(foldLines(wrinkle, SPOTS[n], W, H).map((l) => ({ x: l.x, y: l.y, hard: hardOf(l) })), 7 + n);
const long = (c: Crack): number => c.x.reduce((n, x, i) => (i ? n + Math.hypot(x - c.x[i - 1], c.y[i] - c.y[i - 1]) : 0), 0);
/** Share of the sheet that is white, %. */
function white(cracks: Crack[], dot = 0.1): number {
  const f = crackedAt(cracks, W, H);
  let n = 0;
  if (f) for (let y = dot / 2; y < H; y += dot) for (let x = dot / 2; x < W; x += dot) n += f(x, y, dot);
  return (100 * n * dot * dot) / (W * H);
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('a split coat', { timeout: 60000 }, () => {
  it('has so much white: none at Wrinkles 30 % and where the sheet is flat, a little at 60 %, under 2 % at 100 %', () => {
    const at = (w: number): number[] => SPOTS.map((_, n) => white(on(w, n)));
    expect(Math.max(...at(0), ...at(0.3))).toBe(0);
    expect(mean(at(0.6))).toBeGreaterThan(0.1);
    expect(mean(at(0.6))).toBeLessThan(0.6);
    expect(mean(at(1))).toBeGreaterThan(0.7);
    expect(Math.max(...at(1))).toBeLessThan(2);
  });

  it('is hairlines of 0.05 to 0.2 mm, of uneven width and never straight, broken into pieces, with short ones to the side', () => {
    const all = SPOTS.flatMap((_, n) => on(0.8, n)), main = all.filter((c) => !c.side), side = all.filter((c) => c.side), wide = all.flatMap((c) => c.wide).sort((a, b) => a - b);
    expect(wide[0]).toBeGreaterThanOrEqual(0.045);
    expect(wide[wide.length - 1]).toBeLessThanOrEqual(0.25);
    expect(wide[Math.floor(0.9 * wide.length)] / wide[Math.floor(0.1 * wide.length)]).toBeGreaterThan(1.8);
    const runs = main.map(long).sort((a, b) => a - b);
    expect(runs[Math.floor(0.5 * runs.length)]).toBeGreaterThan(0.8);
    expect(runs[runs.length - 1]).toBeLessThan(9); // (with its zigzag)
    expect(mean(side.map(long))).toBeLessThan(1.5);
    expect(side.length).toBeGreaterThan(0.2 * main.length);
    // (a line of some length strays from the straight one between its ends)
    const astray = main.filter((c) => long(c) > 2).map((c) => { const n = c.x.length - 1, dx = c.x[n] - c.x[0], dy = c.y[n] - c.y[0], l = Math.hypot(dx, dy) || 1; return Math.max(...c.x.map((x, i) => Math.abs((x - c.x[0]) * dy - (c.y[i] - c.y[0]) * dx) / l)); });
    expect(astray.filter((v) => v > 0.08).length / astray.length).toBeGreaterThan(0.95);
  });

  it('lies on the folds and close to them, and the coat between them is whole', () => {
    for (const n of [0, 3, 6]) {
      const lines = foldLines(0.8, SPOTS[n], W, H);
      for (const c of on(0.8, n)) for (let i = 0; i < c.x.length; i++) {
        let d = Infinity;
        for (const l of lines) for (let k = 0; k < l.x.length; k++) d = Math.min(d, Math.hypot(l.x[k] - c.x[i], l.y[k] - c.y[i]));
        expect(d).toBeLessThan(c.side ? 3.6 : 1.5);
      }
    }
  });

  it('splits along a crease made by hand: a line with gaps, not a row of dots', () => {
    const ridge = pinchRidges([{ kind: 'crease', x: 4, y: 20, x2: 50, y2: 22, much: 0.9, skill: 0.5, n: 5 }], (x, y) => [x, y], STEP_MM), f = crackedAt(cracksOf(ridge, 3), W, H)!;
    // (along it, half a mm to either side: where anything is white)
    const open: boolean[] = [];
    for (let s = 8; s < 46; s += 0.1) { let most = 0; for (let v = -1; v <= 1; v += 0.05) most = Math.max(most, f(s, 20.3 + (s - 8) * 0.043 + v, 0.05)); open.push(most > 0.5); }
    const share = open.filter(Boolean).length / open.length, runs: number[] = [];
    for (let i = 0, n = 0; i <= open.length; i++) { if (open[i]) n++; else { if (n) runs.push(n * 0.1); n = 0; } }
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.97);
    expect(runs.length).toBeGreaterThan(2);
    expect(Math.max(...runs)).toBeGreaterThan(1.5);
  });
});
