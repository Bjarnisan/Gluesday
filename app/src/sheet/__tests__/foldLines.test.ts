/** Ink on a wrinkled sheet breaks along the sharpest folds of the relief that is drawn, in joined lines, and hardly any of it goes down to white paper (CUT-245). */
import { describe, expect, it, vi } from 'vitest';
import { decodeSmoothed } from '../../raytrace/smoothed';

// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
const { foldLines, foldRelief, foldWear } = await import('../foldLines');

const W = 54, H = 40, P = 10, SPOTS = Array.from({ length: 10 }, (_, s) => [s * 31.7 + 3, s * 77.1] as const);
/** What is seen of black ink (linear 0.01) where so much of it is gone, 0..255: above two thirds it reads as white paper. */
const seen = (gone: number): number => { const v = 0.01 + 0.9 * gone; return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }, WHITE = 170;
type Wear = ((x: number, y: number) => number) | null;
/** The folds of the relief, by a measure of their own: how the slope turns within 0.3 mm in the way it turns most; the sharpest fifth of its crests, on a grid of 0.2 mm. */
function folds(wrinkle: number, spot: readonly [number, number]): (x: number, y: number) => boolean {
  const C = 0.2, w = Math.round(W / C), h = Math.round(H / C), relief = foldRelief(wrinkle, spot, W, H), a: [number, number] = [0, 0], b: [number, number] = [0, 0], WAYS = 12;
  const much = new Float32Array(w * h), way = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let q = 0; q < WAYS; q++) {
    const c = Math.cos((q * Math.PI) / WAYS), s = Math.sin((q * Math.PI) / WAYS), x = i * C, y = j * C;
    relief(x + 0.3 * c, y + 0.3 * s, a); relief(x - 0.3 * c, y - 0.3 * s, b);
    const v = Math.abs((a[0] - b[0]) * c + (a[1] - b[1]) * s), o = j * w + i;
    if (v > much[o]) { much[o] = v; way[o] = q; }
  }
  const crests: number[] = [];
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) { const o = j * w + i, p = Math.round(1.4 * Math.cos((way[o] * Math.PI) / WAYS)), q = Math.round(1.4 * Math.sin((way[o] * Math.PI) / WAYS)); if (much[o] >= much[o + q * w + p] && much[o] > much[o - q * w - p]) crests.push(o); }
  crests.sort((p, q) => much[q] - much[p]);
  const on = new Set(crests.slice(0, Math.round(0.2 * crests.length)));
  return (x, y) => { const p = Math.round(x / C), q = Math.round(y / C); for (let v = q - 2; v <= q + 2; v++) for (let u = p - 2; u <= p + 2; u++) if (on.has(v * w + u) && Math.hypot(u * C - x, v * C - y) <= 0.3) return true; return false; };
}
/** On a black print: shares (%) that are white paper and half worn, and how much (%) of the white lies within 0.3 mm of a fold. */
function look(f: Wear, near?: (x: number, y: number) => boolean): { white: number; worn: number; near: number } {
  let white = 0, worn = 0, at = 0;
  if (f) for (let y = 0.05; y < H; y += 1 / P) for (let x = 0.05; x < W; x += 1 / P) { const v = seen(f(x, y)); if (v > WHITE) { white++; if (near?.(x, y)) at++; } else if (v > 60) worn++; }
  const all = (W * H * P * P) / 100;
  return { white: white / all, worn: worn / all, near: white ? (100 * at) / white : 100 };
}

describe('worn ink on a wrinkled sheet', { timeout: 120000 }, () => {
  it.each(SPOTS.map((s, i) => [i, s] as const))('Wrinkles 80 %%, sheet %i: under 0.8 %% is white, and that lies on the folds', (_i, spot) => {
    const q = look(foldWear(0.8, spot, W, H), folds(0.8, spot));
    expect(q.white).toBeGreaterThan(0.1);
    expect(q.white).toBeLessThan(0.8);
    expect(q.near).toBeGreaterThanOrEqual(70);
    // (most of a line is only half worn)
    expect(q.worn).toBeGreaterThan(2 * q.white);
  });
  it('comes in lines of 8 to 40 mm, 0.1 to 0.25 mm wide, that bend with the fold and have gaps', () => {
    for (const spot of SPOTS.slice(0, 5)) {
      const lines = foldLines(0.8, spot, W, H);
      expect(lines.length).toBeGreaterThan(8);
      let whole = 0, points = 0;
      for (const l of lines) {
        let long = 0;
        for (let i = 1; i < l.x.length; i++) long += Math.hypot(l.x[i] - l.x[i - 1], l.y[i] - l.y[i - 1]);
        expect(long).toBeGreaterThan(7.5);
        expect(long).toBeLessThan(44);
        for (let i = 0; i < l.x.length; i++) { points++; if (l.gone[i] < 0.02) whole++; expect(2 * l.half[i]).toBeLessThanOrEqual(0.2501); }
        expect(Math.max(...l.half) * 2).toBeGreaterThan(0.1);
      }
      expect(whole / points).toBeGreaterThan(0.03);
      expect(whole / points).toBeLessThan(0.4);
    }
  });
  it('is nothing at 30 %, a few faint lines at half, and more the more it is wrinkled', () => {
    for (const spot of SPOTS.slice(0, 5)) {
      expect(foldWear(0.3, spot, W, H)).toBeNull();
      const [a, b, c] = [0.5, 0.65, 0.9].map((w) => look(foldWear(w, spot, W, H)));
      expect(a.white).toBeLessThan(0.01);
      expect(a.worn).toBeGreaterThan(0.05);
      expect(a.worn).toBeLessThan(1);
      expect(b.white + b.worn).toBeGreaterThan(a.worn);
      expect(c.white + c.worn).toBeGreaterThan(b.white + b.worn);
    }
  });
});
