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

  it('no ink runs out: skin and green keep their hue between the bands, at the top as at the bottom, clogged lines included', () => {
    // the share of each ink that is left in a row: the same for all three wherever no band lies
    const left = (d: Uint8ClampedArray, rgb: number[], y: number) => [0, 1, 2].map((c) => (PAPER[c] - d[(y * W + 30) * 4 + c]) / (PAPER[c] - rgb[c]));
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    for (const rgb of [[196, 140, 112], [40, 110, 60], [80, 80, 80]] as [number, number, number][])
      for (const amount of [0.5, 1])
        for (let seed = 1; seed < 24; seed++) {
          const d = run(flat(rgb), amount, seed), rows = Array.from({ length: H }, (_, y) => left(d, rgb, y));
          // (half a step of 255 of the faintest ink is 0.01 of it)
          const even = rows.map((v) => spread(v) < 0.012 * (250 - 80) / Math.min(...rgb.map((c, i) => PAPER[i] - c)));
          const share = (a: number, b: number) => even.slice(a, b).filter(Boolean).length / (b - a);
          expect(share(0, H)).toBeGreaterThan(0.55); // the bands are the rest: about a third
          expect(Math.abs(share(0, 5 * PPM * 5) - share(H - 5 * PPM * 5, H))).toBeLessThan(0.2);
          // the whole picture leans no further than its bands do: a light band is a little yellow, nothing else has a colour
          const m = [0, 1, 2].map((c) => (PAPER[c] - mean(d, c)) / (PAPER[c] - rgb[c]));
          expect(Math.abs(m[0] - m[1])).toBeLessThan(0.012);
          expect(spread(m)).toBeLessThan(0.05 * amount + 0.012);
        }
  });

  it('a copy stays grey', () => {
    for (let seed = 1; seed < 12; seed++) {
      const d = run(flat([80, 80, 80]), 1, seed, 'toner'), m = [0, 1, 2].map((c) => (PAPER[c] - mean(d, c)) / (PAPER[c] - 80));
      expect(Math.max(...m) - Math.min(...m)).toBeLessThan(0.02);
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
