/** The coat of a crumpled glossy sheet is cracked all over, along every ridge, as a photo of a real one was measured; a pressed fold breaks the print in one crisp line (CUT-248). */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { coatNet } = await import('../coatNet');
const { foldedAt } = await import('../foldLines');
const { CARD, crackedAt, GLOSSY, pressedCracks, sheetCracks, STEP_MM } = await import('../coatCracks');
const { paintRubbed } = await import('../../build/rubbed');
const { pinchRidges } = await import('../pinch');
type Crack = ReturnType<typeof sheetCracks>[number];
type Flakes = Parameters<typeof sheetCracks>[3];

const W = 56, H = 42, BOX = [0, 0, W, H] as const, SPOTS = Array.from({ length: 6 }, (_, s) => [s * 31.7 + 3, s * 77.1] as const);
const on = (wrinkle: number, n: number, off: Flakes = []): Crack[] => sheetCracks(coatNet(wrinkle, SPOTS[n], W, H), 7 + n, BOX, off);
const long = (c: Crack): number => c.x.reduce((n, x, i) => (i ? n + Math.hypot(x - c.x[i - 1], c.y[i] - c.y[i - 1]) : 0), 0);
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
/** Of a sheet, %: how much is clearly paler than the print, how much strongly white; and of its squares (1/14 of its height) how many have some of it, a good deal (a tenth), are full of it (a fifth). */
function measured(wrinkle: number, n: number, dot = 0.1): { pale: number; white: number; some: number; much: number; full: number } {
  const off: Flakes = [], f = crackedAt(on(wrinkle, n, off), W, H, off), side = H / 14, across = Math.round(W / side), cells = new Float32Array(14 * across);
  let pale = 0, white = 0, all = 0;
  for (let y = dot / 2; y < H; y += dot) for (let x = dot / 2; x < W; x += dot) { const v = f ? f(x, y, dot) : 0; all++; if (v > 0.55) white++; if (v > 0.2) { pale++; cells[Math.floor(y / side) * across + Math.floor(x / side)]++; } }
  const of = (least: number): number => (100 * cells.filter((v) => v * dot * dot > least * side * side).length) / cells.length;
  return { pale: (100 * pale) / all, white: (100 * white) / all, some: of(0.01), much: of(0.1), full: of(0.2) };
}

describe('the coat of a crumpled sheet', { timeout: 120000 }, () => {
  it('has as much of it as a real one, which was fine rather than broad: some in most squares, full ones few; a few ridges at Wrinkles 60 %, none at 30 %', () => {
    const at = (w: number, what: keyof ReturnType<typeof measured>): number => mean(SPOTS.map((_, n) => measured(w, n)[what]));
    for (const w of [0, 0.3]) expect(at(w, 'pale')).toBe(0);
    expect(at(0.8, 'pale')).toBeGreaterThan(5);
    expect(at(0.8, 'pale')).toBeLessThan(11);
    expect(at(0.8, 'white')).toBeGreaterThan(1);
    expect(at(0.8, 'white')).toBeLessThan(5);
    expect(at(0.8, 'some')).toBeGreaterThan(75);
    expect(at(0.8, 'full')).toBeGreaterThan(3);
    expect(at(0.8, 'full')).toBeLessThan(25);
    expect(at(0.6, 'pale')).toBeGreaterThan(0.2);
    expect(at(0.6, 'pale')).toBeLessThan(0.35 * at(0.8, 'pale'));
    expect(at(1, 'pale')).toBeGreaterThan(at(0.8, 'pale'));
  });

  it('gathers in the knots and a few ridges, with calm faces between', () => {
    for (const n of [0, 2, 4]) {
      const off: Flakes = [], f = crackedAt(on(0.8, n, off), W, H, off)!, side = 3, cells: number[] = [];
      for (let b = 0; b < H / side; b++) for (let a = 0; a < Math.floor(W / side); a++) { let v = 0; for (let y = 0.05; y < side; y += 0.1) for (let x = 0.05; x < side; x += 0.1) v += f(a * side + x, b * side + y, 0.1); cells.push(v); }
      cells.sort((x, y) => y - x);
      const all = cells.reduce((x, y) => x + y, 0), top = cells.slice(0, Math.round(cells.length / 5)).reduce((x, y) => x + y, 0), calm = cells.slice(Math.round(cells.length * 0.6)).reduce((x, y) => x + y, 0);
      expect(top / all).toBeGreaterThan(0.45);
      expect(calm / all).toBeLessThan(0.2);
    }
  });

  it('is one net: every line begins at a knot and goes straight along its ridge to the next, or fades out', () => {
    for (const n of SPOTS.keys()) {
      const { ridges, knots } = coatNet(0.8, SPOTS[n], W, H);
      for (const r of ridges) for (const [k, e] of [[r.ends[0], 0], [r.ends[1], r.x.length - 1]] as const) if (k >= 0) expect(Math.hypot(knots[k].x - r.x[e], knots[k].y - r.y[e])).toBeLessThan(1e-9);
      expect(ridges.every((r) => r.ends[0] >= 0 || r.ends[1] >= 0)).toBe(true);
      // (and most of them between two)
      expect(ridges.filter((r) => r.ends[0] >= 0 && r.ends[1] >= 0).length / ridges.length).toBeGreaterThan(0.7);
      for (const c of on(0.8, n)) if (!c.side) for (const e of [0, c.x.length - 1]) expect(knots.some((k) => Math.hypot(k.x - c.x[e], k.y - c.y[e]) < 0.12) || c.wide[e] * c.white[e] < 0.75 * Math.max(...c.wide.map((v, i) => v * c.white[i])) || long(c) < 2).toBe(true);
    }
    // (and on the ridges: the relief is bent there, more than elsewhere on the sheet)
    const { much, w, cell } = foldedAt(0.8, SPOTS[1], W, H, BOX), at = (x: number, y: number): number => { let v = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v = Math.max(v, much[(Math.round(y / cell) + b) * w + Math.round(x / cell) + a] ?? 0); return v; }, here: number[] = [], any: number[] = [];
    for (const r of coatNet(0.8, SPOTS[1], W, H).ridges) for (let k = 0; k + 1 < r.x.length; k++) here.push(at(0.5 * (r.x[k] + r.x[k + 1]), 0.5 * (r.y[k] + r.y[k + 1])));
    for (let y = 1; y < H - 1; y += 0.7) for (let x = 1; x < W - 1; x += 0.7) any.push(at(x, y));
    expect(mean(here)).toBeGreaterThan(1.25 * mean(any));
  });

  it('is hair-thin and ragged: a row of bits with gaps, no stroke', () => {
    // one ridge of middle strength, 30 mm long, seen at 0.03 mm a dot
    const net = { ridges: [{ x: [5, 35], y: [10, 10], hard: [0.9, 0.9], of: 0, ends: [0, 1] as [number, number] }], knots: [{ x: 5, y: 10, ways: 3, hard: 0.9 }, { x: 35, y: 10, ways: 3, hard: 0.9 }], much: 0.8 }, wide: number[] = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const line = sheetCracks(net, seed, BOX, []).filter((c) => !c.side), f = crackedAt(line, W, H);
      if (f) for (let x = 9; x < 31; x += 0.1) { let v = 0; for (let y = 9.7; y < 10.3; y += 0.03) if (f(x, y, 0.03) > 0.45) v += 0.03; wide.push(v); }
    }
    const open = wide.filter((v) => v > 0).sort((a, b) => a - b), q = (t: number): number => open[Math.floor(t * open.length)];
    expect(1 - open.length / wide.length).toBeGreaterThan(0.12); // (gaps)
    expect(q(0.5)).toBeLessThan(0.1);
    expect(q(0.95)).toBeLessThan(0.22);
    expect(q(0.9) / q(0.1)).toBeGreaterThan(2);
  });
});

/** Along a line from (x, y) in steps of 0.1 mm: is anything white within `far` mm of it? */
const openAlong = (f: (x: number, y: number, dot: number) => number, x: number, y: number, slope: number, mm: number, far: number): boolean[] => Array.from({ length: Math.round(mm * 10) }, (_, i) => { for (let v = -far; v <= far; v += 0.05) if (f(x + i * 0.1, y + i * 0.1 * slope + v, 0.05) > 0.5) return true; return false; });
const share = (o: readonly boolean[]): number => o.filter(Boolean).length / o.length;

describe('a crease made by hand', { timeout: 60000 }, () => {
  const line = (glossy: boolean, n: number): { cracks: Crack[]; f: NonNullable<ReturnType<typeof crackedAt>> } => { const off: Flakes = [], cracks = pressedCracks(pinchRidges([{ kind: 'crease', x: 4, y: 20, x2: 50, y2: 22, much: 0.9, skill: 0.5, n }], (x, y) => [x, y], STEP_MM), n, glossy ? GLOSSY : CARD, off); return { cracks, f: crackedAt(cracks, W, H, off)! }; };
  it('is one crisp line: near unbroken in a glossy coat, with more gaps in card', () => {
    const at = (glossy: boolean): number => mean([1, 2, 3, 4, 5, 6].map((n) => share(openAlong(line(glossy, n).f, 9, 20.2, 0.043, 36, 1.2))));
    expect(at(true)).toBeGreaterThan(0.6);
    expect(at(true)).toBeLessThan(0.92);
    expect(at(false)).toBeGreaterThan(0.15);
    expect(at(false)).toBeLessThan(0.45);
  });
  it('has only very short cracks across it, which stay close', () => {
    for (const glossy of [true, false]) for (const n of [1, 2, 3]) {
      const { cracks } = line(glossy, n), main = cracks.filter((c) => !c.side && c.wide[0] > 0), side = cracks.filter((c) => c.side);
      expect(side.length).toBeGreaterThan(5);
      expect(Math.max(...side.map(long))).toBeLessThan(0.5);
      for (const c of main) for (const v of c.wide) expect(v).toBeLessThan(0.33);
    }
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
    pressedCracks([{ x: Array.from({ length: n }, (_, i) => i * STEP_MM), y: new Array(n).fill(0), hard: new Array(n).fill(0.7) }], 9, CARD, off);
    const size = off.map((f) => Math.max(...f.x.flatMap((x, i) => f.x.map((u, k) => Math.hypot(u - x, f.y[k] - f.y[i])))));
    expect(off.length).toBeGreaterThan(20);
    expect(off.every((f) => f.x.length >= 3 && f.x.length <= 5)).toBe(true);
    expect(size.filter((s) => s < 0.5).length / size.length).toBeGreaterThan(0.8);
    expect(off.every((f) => f.y.every((y) => Math.abs(y) < 1.3))).toBe(true);
  });
});
