/** Ink on a wrinkled sheet is worn along the sharpest folds of the relief that is drawn: straight from crossing to crossing, rubbed pale beside them, and bare only in flakes (CUT-245). */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { foldLines, foldRelief, foldWear } = await import('../foldLines');

const W = 54, H = 40, P = 10, SPOTS = Array.from({ length: 10 }, (_, s) => [s * 31.7 + 3, s * 77.1] as const);
/** What is seen of black ink (linear 0.01) where so much of it is gone, 0..255: above two thirds it reads as white paper, from 45 on (whole ink: 25) as rubbed. */
const seen = (gone: number): number => { const v = 0.01 + 0.9 * gone; return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }, WHITE = 170, PALE = 45;
type Wear = ((x: number, y: number) => number) | null;
/** How much the slope changes across a spot, in the way it changes most, within 0.3 mm (by a measure of this test's own), and how much only the sharpest tenth of the sheet has. */
function bends(wrinkle: number, spot: readonly [number, number]): { at(x: number, y: number): number; sharp: number } {
  const relief = foldRelief(wrinkle, spot, W, H), a: [number, number] = [0, 0], b: [number, number] = [0, 0], WAYS = 12, all: number[] = [];
  const at = (x: number, y: number): number => { let most = 0; for (let q = 0; q < WAYS; q++) { const c = Math.cos((q * Math.PI) / WAYS), s = Math.sin((q * Math.PI) / WAYS); relief(x + 0.3 * c, y + 0.3 * s, a); relief(x - 0.3 * c, y - 0.3 * s, b); most = Math.max(most, Math.abs((a[0] - b[0]) * c + (a[1] - b[1]) * s)); } return most; };
  for (let y = 0.5; y < H - 0.5; y += 0.31) for (let x = 0.5; x < W - 0.5; x += 0.31) all.push(at(x, y));
  return { at, sharp: all.sort((p, q) => p - q)[Math.floor(0.9 * all.length)] };
}
/** On a black print: shares (%) that are white paper, and rubbed or half off. */
function look(f: Wear): { white: number; pale: number } {
  let white = 0, pale = 0;
  if (f) for (let y = 0.05; y < H; y += 1 / P) for (let x = 0.05; x < W; x += 1 / P) { const v = seen(f(x, y)); if (v > WHITE) white++; else if (v > PALE) pale++; }
  const all = (W * H * P * P) / 100;
  return { white: white / all, pale: pale / all };
}
type Lines = ReturnType<typeof foldLines>;
const endsOf = (l: Lines[number]): [number, number][] => [[l.x[0], l.y[0]], [l.x[l.x.length - 1], l.y[l.y.length - 1]]];

describe('worn ink on a wrinkled sheet', { timeout: 120000 }, () => {
  it.each(SPOTS.map((s, i) => [i, s] as const))('Wrinkles 80, sheet %i: on its sharpest folds, hardly any white, and little that is pale', (_i, spot) => {
    const q = look(foldWear(0.8, spot, W, H)), b = bends(0.8, spot);
    expect(q.white).toBeGreaterThan(0.05);
    expect(q.white).toBeLessThan(0.8);
    expect(q.pale).toBeGreaterThan(2 * q.white);
    expect(q.pale).toBeLessThan(4.5);
    // at nine of ten points of the lines the slope changes as in the sharpest tenth of the sheet
    let on = 0, points = 0;
    for (const l of foldLines(0.8, spot, W, H)) for (let i = 0; i < l.x.length; i++) { points++; if (b.at(l.x[i], l.y[i]) >= b.sharp) on++; }
    expect(points).toBeGreaterThan(150);
    expect(on / points).toBeGreaterThanOrEqual(0.9);
  });

  it('runs straight between corners and crossings, and hangs on another fold or the edge of the sheet', () => {
    let straight = 0, pieces = 0;
    for (const spot of SPOTS) {
      const lines = foldLines(0.8, spot, W, H), b = bends(0.8, spot);
      for (const l of lines) {
        const loose = endsOf(l).filter(([x, y], k) => {
          if (Math.min(x, y, W - x, H - y) < 1) return false;
          // (round its end: a fold of the relief that comes in from another side than the line and its going on)
          const n = l.x.length, m = k ? n - 5 : 4, way = Math.atan2(y - l.y[m], x - l.x[m]);
          for (const r of [0.7, 1, 1.3]) for (let q = 0; q < 36; q++) { const a = way + (q * Math.PI) / 18; if (Math.abs(Math.sin(a - way)) > 0.5 && b.at(x + r * Math.cos(a), y + r * Math.sin(a)) > 0.5 * b.sharp) return false; }
          return true;
        });
        expect(loose.length).toBeLessThan(2);
        // (one or two straight pieces: how far it strays from the best pair of them)
        const n = l.x.length, off = (from: number, to: number): number => { const dx = l.x[to] - l.x[from], dy = l.y[to] - l.y[from], long = Math.hypot(dx, dy) || 1; let v = 0; for (let i = from + 1; i < to; i++) v = Math.max(v, Math.abs((l.x[i] - l.x[from]) * dy - (l.y[i] - l.y[from]) * dx) / long); return v; };
        let least = off(0, n - 1);
        for (let k = 1; k + 1 < n; k++) least = Math.min(least, Math.max(off(0, k), off(k, n - 1)));
        // (one that runs on over several crossings may turn at each)
        if (n * 0.25 > 8) continue;
        pieces++;
        if (least < 0.25) straight++;
      }
    }
    expect(pieces).toBeGreaterThan(100);
    expect(straight / pieces).toBeGreaterThan(0.85);
  });

  it('has no clean border: the bare core is in flakes, and the rubbed zone lies to one side', () => {
    const spot = SPOTS[1], f = foldWear(0.8, spot, W, H)!, lines = foldLines(0.8, spot, W, H);
    let up = 0, down = 0, turns = 0, mm = 0;
    for (const l of lines) for (let i = 1; i + 1 < l.x.length; i++) {
      const dx = (l.x[i + 1] - l.x[i - 1]) / (2 * 0.25), dy = (l.y[i + 1] - l.y[i - 1]) / (2 * 0.25);
      // (beside another fold both sides are rubbed)
      if (!lines.some((q) => q !== l && q.x.some((X, k) => Math.hypot(X - l.x[i], q.y[k] - l.y[i]) < 2.5))) for (const d of [0.4, 0.6, 0.8]) { up += f(l.x[i] - d * l.side * dy, l.y[i] + d * l.side * dx); down += f(l.x[i] + d * l.side * dy, l.y[i] - d * l.side * dx); }
      if (l.bare[i] < 0.3) continue;
      // (along its side, a hair from the middle: bare and not bare take turns)
      mm += 0.25;
      let was = false;
      for (let t = 0; t < 5; t++) { const is = f(l.x[i] + 0.05 * t * dx - 0.07 * dy, l.y[i] + 0.05 * t * dy + 0.07 * dx) > 0.5; if (t && is !== was) turns++; was = is; }
    }
    expect(up).toBeGreaterThan(1.5 * down);
    expect(mm).toBeGreaterThan(20);
    expect(turns / mm).toBeGreaterThan(0.8);
  });

  it('is nothing at 30 %, a few faint folds at half, and more the more it is wrinkled', () => {
    const sum = (w: number): { white: number; pale: number } => SPOTS.reduce((n, spot) => { const q = look(foldWear(w, spot, W, H)); return { white: n.white + q.white / SPOTS.length, pale: n.pale + q.pale / SPOTS.length }; }, { white: 0, pale: 0 });
    for (const spot of SPOTS) expect(foldWear(0.3, spot, W, H)).toBeNull();
    const [a, b, c] = [0.5, 0.65, 0.9].map(sum);
    expect(a.white).toBeLessThan(0.03);
    expect(a.pale).toBeGreaterThan(0.05);
    expect(a.pale).toBeLessThan(1);
    expect(b.white + b.pale).toBeGreaterThan(a.white + a.pale);
    expect(c.white + c.pale).toBeGreaterThan(b.white + b.pale);
  });
});
