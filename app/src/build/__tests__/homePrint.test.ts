/** A home printer's faults (PAP-45): none at 0, ink only taken away or moved, bands of about 5 mm, the same every time. */
import { describe, expect, it } from 'vitest';
import { applyHomePrint, homePrintKind } from '../homePrint';

const W = 60, H = 400, PPM = 8;
const PAPER: [number, number, number] = [250, 248, 240];
const flat = (rgb: [number, number, number]) => {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) d.set([...rgb, 77], i * 4);
  return d;
};
const run = (d: Uint8ClampedArray, amount: number, seed = 5, kind: 'ink' | 'toner' = 'ink') => {
  applyHomePrint(d, W, H, -W / 2, -H / 2, PPM, seed, PAPER, amount, kind);
  return d;
};
const mean = (d: Uint8ClampedArray, c: number) => {
  let s = 0;
  for (let i = c; i < d.length; i += 4) s += d[i];
  return s / (W * H);
};

describe('a picture off a home printer', () => {
  it('is untouched at 0 and alpha never changes', () => {
    expect(run(flat([90, 60, 120]), 0)).toEqual(flat([90, 60, 120]));
    for (const kind of ['ink', 'toner'] as const) {
      const d = run(flat([90, 60, 120]), 1, 5, kind);
      for (let i = 3; i < d.length; i += 4) expect(d[i]).toBe(77);
    }
  });

  it('is the same every time, and another sheet comes out differently', () => {
    expect(run(flat([90, 60, 120]), 1)).toEqual(run(flat([90, 60, 120]), 1));
    expect(run(flat([90, 60, 120]), 1, 6)).not.toEqual(run(flat([90, 60, 120]), 1));
  });

  it('only ever loses ink, more so the worse the print; blank paper stays blank', () => {
    for (const kind of ['ink', 'toner'] as const)
      for (let seed = 1; seed < 12; seed++) {
        const [half, full] = [0.5, 1].map((a) => run(flat([90, 60, 120]), a, seed, kind));
        for (let c = 0; c < 3; c++) {
          expect(mean(half, c)).toBeGreaterThan([90, 60, 120][c]);
          expect(mean(full, c)).toBeGreaterThan(mean(half, c));
        }
        expect(run(flat(PAPER), 1, seed, kind)).toEqual(flat(PAPER));
      }
  });

  it('leans towards two of the inks, and a copy stays grey', () => {
    const cast = (d: Uint8ClampedArray) => { const m = [0, 1, 2].map((c) => (PAPER[c] - mean(d, c)) / (PAPER[c] - 80)); return Math.max(...m) - Math.min(...m); };
    for (let seed = 1; seed < 12; seed++) {
      expect(cast(run(flat([80, 80, 80]), 1, seed))).toBeGreaterThan(0.15);
      expect(cast(run(flat([80, 80, 80]), 1, seed, 'toner'))).toBeLessThan(0.02);
    }
  });

  it('has light bands across the sheet, one per 5 mm', () => {
    const d = run(flat([40, 40, 40]), 1, 9);
    const row = Array.from({ length: H }, (_, y) => d[y * W * 4] + d[y * W * 4 + 1]);
    for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) expect(d[(y * W + x) * 4]).toBe(d[y * W * 4]);
    const lag = (n: number) => { let s = 0; const m = row.reduce((a, b) => a + b, 0) / H; for (let y = 0; y + n < H; y++) s += (row[y] - m) * (row[y + n] - m); return s / (H - n); };
    expect(lag(5 * PPM)).toBeGreaterThan(lag(2.5 * PPM));
  });

  it('stays sharp: an edge between two colours is still one step wide in every ink', () => {
    const d = flat([200, 200, 200]);
    for (let y = 0; y < H; y++) for (let x = 30; x < W; x++) d.set([30, 30, 30], (y * W + x) * 4);
    run(d, 1, 3);
    for (let c = 0; c < 3; c++) {
      const steps = Array.from({ length: W - 1 }, (_, x) => Math.abs(d[(100 * W + x + 1) * 4 + c] - d[(100 * W + x) * 4 + c])).filter((v) => v > 1);
      expect(steps.length).toBe(1);
    }
  });

  it('happens to what a home printer or a copier makes, not to a printed page or dyed paper', () => {
    expect((['photo', 'inkjet', 'photocopy', 'none', 'silhouette'] as const).map(homePrintKind)).toEqual(['ink', 'ink', 'toner', null, null]);
  });
});
