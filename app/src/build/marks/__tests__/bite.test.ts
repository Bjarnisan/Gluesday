/** Writing that takes hold of its sheet (WrittenText.bite): what stays is up to the bumps; writing from before is drawn dot for dot as it was. */
import { describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../../model/papers';
import type { MarkTool } from '../types';

// (the paper's tooth comes from the graphics card: here a fixed rough pattern stands in)
vi.mock('../tooth', () => ({
  paperData: () => ({}),
  toothSampler: () => (x: number, y: number, o: { tooth: number; fib: number; cell: number }) => {
    const h = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    o.tooth = h(Math.floor(x * 5), Math.floor(y * 5)) - 0.5;
    o.fib = h(Math.floor(x * 7), Math.floor(y * 2));
    o.cell = h(Math.floor(x * 3), Math.floor(y * 3));
  },
}));

const { renderInk, noise2 } = await import('../media');
const { held, heldInk, isLead, layGrip, reachOf, roughOf } = await import('../bite');
const { layWrite } = await import('../../inkRun');

const PX = 300 / 25.4, W = 420, H = 200;
const sum = (a: Uint8ClampedArray): number => { let h = 2166136261; for (const v of a) h = Math.imul(h ^ v, 16777619); return h >>> 0; };
const line = (tool: MarkTool, color: string, widthMm = 2.2) => ({ tool, color, widthMm, seed: 5, skill: 0.5, points: Array.from({ length: 30 }, (_, i) => [3 + i, 8 + 2 * Math.sin(i / 5), 0.75]) }) as never;
const lay = (tool: MarkTool, color = '#b01c22', paper = 'construction') => layGrip(W, H, 0, 0, PX, [line(tool, color)], getPaperType(paper as never));

describe('writing from before', () => {
  it('is drawn dot for dot as it was', () => {
    const of = (tool: MarkTool, paper: string, edge?: 4) => sum(renderInk(W, H, 0, 0, PX, getPaperType(paper as never), 7, [{ ...(line(tool, '#31506f') as object), edge } as never]).rgba);
    expect([of('crayon', 'construction'), of('crayon', 'printer', 4), of('pencil', 'watercolor'), of('pencil', 'cardstock', 4), of('felt', 'kraft', 4)]).toEqual(BEFORE);
  });

  it('has its letters where they were', () => {
    const job = { write: { text: 'Hi gran', tool: 'crayon' as const, sizeMm: 8, skill: 0.5, handSeed: 1, seed: 1, align: 'left' as const, letterSpacing: 0, lineSpacing: 1.3, wonkiness: 0.4, flow: 1 as const }, palette: ['#222222'], letterColors: [], single: true, cardW: 100, cardH: 140, cx: 50, cy: 70, scale: 1, pxPerMm: PX, paper: 'printer' as const, edge: 4 as const };
    const s = layWrite(job).strokes.flatMap((q) => q.points.flat()).map((v) => Math.round(v * 1e4));
    expect(sum(new Uint8ClampedArray(new Int32Array(s).buffer))).toBe(WORDS);
  });
});

const BEFORE = [4114373760, 1960195318, 3861744460, 3465734143, 2123563821], WORDS = 3275688328;

describe('what a sheet holds', () => {
  it('lies on what stands high and leaves the hollows, more so on a rough sheet', () => {
    for (const tool of ['crayon', 'pencil'] as const) {
      const rough = roughOf('watercolor'), smooth = roughOf('printer');
      for (let h = 0.05; h < 1; h += 0.05) expect(held(tool, 0.6, rough, h)).toBeGreaterThanOrEqual(held(tool, 0.6, rough, h - 0.05));
      expect(held(tool, 0.5, rough, 0.05)).toBeLessThan(0.25 * held(tool, 0.5, rough, 0.95));
      expect(reachOf(tool, 0.6, smooth)).toBeGreaterThan(reachOf(tool, 0.6, rough));
      // pressed harder it reaches deeper
      expect(reachOf(tool, 0.8, rough)).toBeGreaterThan(reachOf(tool, 0.4, rough));
    }
  });

  it('has its gaps exactly where the bumps it is given are low', () => {
    const n = noise2(9), high = (i: number) => n((i % W) / 5, Math.floor(i / W) / 5), g = lay('crayon');
    const ink = heldInk(g, W * H, (i) => ({ rough: 0.9, high: high(i) }));
    let up = 0, low = 0, ups = 0, lows = 0;
    for (let i = 0; i < W * H; i++) {
      if (g.press[i] < 90 || g.press[i] > 170) continue;
      const a = ink.rgba[i * 4 + 3] / Math.max(1, g.rgba[i * 4 + 3]);
      if (high(i) > 0.7) (up += a), ups++;
      else if (high(i) < 0.3) (low += a), lows++;
    }
    expect(ups).toBeGreaterThan(200);
    expect(lows).toBeGreaterThan(200);
    expect(up / ups).toBeGreaterThan(3 * (low / lows));
  });
});

describe('the stick and the lead', () => {
  it('bear down in the middle of a line and graze at its side', () => {
    const g = lay('crayon');
    let mid = 0, side = 0;
    // (across the line, at several places)
    for (let x = 90; x < 330; x += 3) {
      const col = Array.from({ length: H }, (_, y) => g.press[y * W + x]), on = col.map((v, y) => (v > 0 ? y : -1)).filter((y) => y >= 0), a = on[0], b = on[on.length - 1];
      mid += col[(a + b) >> 1];
      side += (col[a + 1] + col[b - 1]) / 2;
    }
    expect(mid).toBeGreaterThan(2.5 * side);
  });

  it('a pencil is a thin line, half a millimetre and a little more, and grey however black its colour', () => {
    const g = lay('pencil', '#000000', 'printer');
    let wide = 0, n = 0, least = 255;
    for (let x = 90; x < 330; x++) {
      let k = 0;
      for (let y = 0; y < H; y++) if (g.press[y * W + x] > 60) (k++, (least = Math.min(least, g.rgba[(y * W + x) * 4])));
      (wide += k), n++;
    }
    expect(wide / n / PX).toBeGreaterThan(0.4);
    expect(wide / n / PX).toBeLessThan(0.95);
    expect(least).toBeGreaterThan(55);
    expect(isLead('#2a2a2e')).toBe(true);
    expect(isLead('#b01c22')).toBe(false);
  });

  it('is the same every time', () => {
    expect(sum(lay('crayon').press)).toBe(sum(lay('crayon').press));
  });
});

describe('the felt pen and the ballpoint', () => {
  const depth = (g: ReturnType<typeof lay>, x: number, y: number): number => g.rgba[(Math.round(y * PX) * W + Math.round(x * PX)) * 4 + 3];

  it('leaves more ink where it stopped than where it went by', () => {
    // (the ink of one dot is chance: the mean of several strokes)
    const points = (line('felt', '') as unknown as { points: number[][] }).points, mean = (ns: number[]): number => {
      let s = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const g = layGrip(W, H, 0, 0, PX, [{ ...(line('felt', '#1f4f9a') as object), seed } as never], getPaperType('construction'));
        for (const n of ns) s += depth(g, points[n][0], points[n][1]) / ns.length / 8;
      }
      return s;
    };
    expect(mean([28, 29])).toBeGreaterThan(1.12 * mean([10, 12, 14, 16, 18, 20]));
  });

  it('is darker where two lines cross', () => {
    const cross = (n: number) => layGrip(W, H, 0, 0, PX, [[[4, 8, 0.7], [30, 8, 0.7]], [[17, 2, 0.7], [17, 15, 0.7]]].slice(0, n).map((points, i) => ({ tool: 'felt', color: '#1f4f9a', widthMm: 1.6, seed: 3 + i, skill: 0.5, points })) as never, getPaperType('cardstock'));
    expect(depth(cross(2), 17, 8)).toBeGreaterThan(1.2 * depth(cross(1), 17, 8));
  });

  it('skips a little in the hollows of a rough sheet and not on a smooth one', () => {
    expect(held('felt', 0.7, roughOf('watercolor'), 0.03)).toBeLessThan(0.5);
    expect(held('felt', 0.7, roughOf('printer'), 0.03)).toBeGreaterThan(0.7);
    expect(held('felt', 0.7, roughOf('watercolor'), 0.6)).toBeGreaterThan(0.9);
  });

  it('creeps further into soft paper', () => {
    const area = (paper: string) => lay('felt', '#1f4f9a', paper).press.reduce((n, v) => n + (v > 40 ? 1 : 0), 0);
    expect(area('construction')).toBeGreaterThan(1.03 * area('foil'));
  });

  it('a ballpoint is a thin line', () => {
    const g = layGrip(W, H, 0, 0, PX, [line('ballpoint', '#1c3f94', 0.45)], getPaperType('printer'));
    let n = 0;
    for (let x = 90; x < 330; x++) for (let y = 0; y < H; y++) if (g.press[y * W + x] > 60) n++;
    expect(n / 240 / PX).toBeLessThan(0.65);
    expect(n / 240 / PX).toBeGreaterThan(0.2);
  });
});
