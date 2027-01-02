/** A glossy coat splits over sharp folds into white hairlines: fine, branched, broken, never straight or even, and only on the folds (CUT-248). */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { foldLines, hardOf } = await import('../foldLines');
const { crackedAt, cracksOf, PRESSED, STEP_MM } = await import('../coatCracks');
const { paintRubbed } = await import('../../build/rubbed');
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

describe('a fold that was pressed in a printed sheet', { timeout: 60000 }, () => {
  const K = 20, w = 60 * K, h = 24 * K, CORE = 246, INK = 30;
  /** A dark sheet of 60 x 24 mm with a fold along its middle from 5 to 55 mm, and with `across` one over it: how far each dot is on the way from the ink to the core. */
  const sheet = (much: number, strength: number, seed: number, across = false): Float32Array => {
    const d = new Uint8ClampedArray(4 * w * h).fill(INK);
    paintRubbed(d, w, h, 0, 0, { rings: [], creases: [{ a: [5 * K, 12 * K], b: [55 * K, 12 * K], strength }, ...(across ? [{ a: [26 * K, 2 * K] as [number, number], b: [34 * K, 22 * K] as [number, number], strength }] : [])] }, { mm: K, much, seed, ridge: seed + 60, core: [CORE, CORE, CORE], splits: true });
    return Float32Array.from({ length: w * h }, (_, i) => (d[4 * i] - INK) / (CORE - INK));
  };
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8], BARE = 0.6;
  /** Of every tenth of a mm of its length: is the core bare anywhere within a mm of it? */
  const open = (v: Float32Array): boolean[] => Array.from({ length: 440 }, (_, i) => { const x = Math.round((8 + i * 0.1) * K); for (let y = 11 * K; y < 13 * K; y++) if (v[y * w + x] > BARE) return true; return false; });
  const share = (o: boolean[]): number => o.filter(Boolean).length / o.length;

  it('is bare for 15 to 40 % of its length, more of it where it is worn, in pieces of some mm with gaps', () => {
    const all = SEEDS.map((n) => share(open(sheet(0.5, 0.35, n)))), little = SEEDS.map((n) => share(open(sheet(0.2, 0.2, n)))), worn = SEEDS.map((n) => share(open(sheet(1, 0.6, n))));
    expect(mean(all)).toBeGreaterThan(0.15);
    expect(mean(all)).toBeLessThan(0.4);
    expect(mean(little)).toBeLessThan(mean(all));
    expect(mean(worn)).toBeGreaterThan(mean(all));
    expect(Math.max(...worn)).toBeLessThan(0.7);
    const runs = SEEDS.flatMap((s) => { const o = open(sheet(0.5, 0.35, s)), out: number[] = []; for (let i = 0, n = 0; i <= o.length; i++) { if (o[i]) n++; else { if (n) out.push(n / 10); n = 0; } } return out; });
    expect(Math.max(...runs)).toBeLessThan(9);
    expect(runs.filter((r) => r >= 1).length).toBeGreaterThan(2 * SEEDS.length);
  });

  it('is only paler along most of it, softly; its flakes are small and close to it', () => {
    for (const seed of SEEDS) {
      const v = sheet(0.5, 0.35, seed);
      let pale = 0, white = 0, far = 0;
      for (let i = 0; i < v.length; i++) { const y = Math.abs(Math.floor(i / w) / K - 12); if (v[i] > BARE) { white++; if (y > 2.2) far++; } else if (v[i] > 0.05) pale++; }
      expect(pale).toBeGreaterThan(5 * white);
      expect(far / white).toBeLessThan(0.1);
    }
  });

  it('joins with another that crosses it into a small net: more is bare there than along the rest', () => {
    const at = SEEDS.map((n) => { const v = sheet(0.6, 0.4, n, true); let here = 0, else2 = 0; for (let y = 10 * K; y < 14 * K; y++) { for (let x = 28 * K; x < 32 * K; x++) if (v[y * w + x] > BARE) here++; for (let x = 10 * K; x < 22 * K; x++) if (v[y * w + x] > BARE) else2++; } return [here, else2 / 3]; });
    expect(mean(at.map((q) => q[0]))).toBeGreaterThan(1.5 * mean(at.map((q) => q[1])));
  });

  it('has flakes with corners, most of them under half a mm', () => {
    const off: { x: number[]; y: number[] }[] = [], n = 400;
    cracksOf([{ x: Array.from({ length: n }, (_, i) => i * STEP_MM), y: new Array(n).fill(0), hard: new Array(n).fill(0.7) }], 9, PRESSED, off);
    const size = off.map((f) => Math.max(...f.x.flatMap((x, i) => f.x.map((u, k) => Math.hypot(u - x, f.y[k] - f.y[i])))));
    expect(off.length).toBeGreaterThan(20);
    expect(off.every((f) => f.x.length >= 3 && f.x.length <= 5)).toBe(true);
    expect(size.filter((s) => s < 0.5).length / size.length).toBeGreaterThan(0.8);
    expect(off.every((f) => f.y.every((y) => Math.abs(y) < 1.3))).toBe(true);
  });
});
