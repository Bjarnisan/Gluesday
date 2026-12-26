/** Felt pen: a line drawn before edge 2 is written as it was; a new one has a smooth edge and fills that are no ruled stripes. */
import { describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../../model/papers';

// (the paper's tooth comes from the graphics card: here a fixed rough pattern stands in)
vi.mock('../tooth', () => ({
  toothSampler: () => (x: number, y: number, o: { tooth: number; fib: number; cell: number }) => {
    const h = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    o.tooth = h(Math.floor(x * 5), Math.floor(y * 5)) - 0.5;
    o.fib = h(Math.floor(x * 7), Math.floor(y * 2));
    o.cell = h(Math.floor(x * 3), Math.floor(y * 3));
  },
}));

const { renderInk, soaking, soakingFine } = await import('../media');
const { layWrite } = await import('../../inkRun');
const { packStroke, unpackStroke } = await import('../../drawing');

const PX = 300 / 25.4;
const line = (n = 30): number[][] => Array.from({ length: n }, (_, i) => [3 + i, 8 + 2 * Math.sin(i / 5)]);
const sum = (a: Uint8ClampedArray): number => { let h = 2166136261; for (const v of a) h = Math.imul(h ^ v, 16777619); return h >>> 0; };
const write = (stroke: Parameters<typeof renderInk>[7][number], paper = 'printer') => renderInk(420, 200, 0, 0, PX, getPaperType(paper as never), 7, [stroke]);

/** A stroke as a card saved before has it: no word of an edge. */
const OLD = { t: 'felt' as const, c: '#55281f', w: 13, p: [30, 80, ...Array.from({ length: 20 }, (_, i) => [15, i % 2 ? 6 : -4]).flat()], k: 50, s: 100 };

describe('felt pen', () => {
  it('writes the line of a saved card as it was written before', () => {
    expect(sum(write(unpackStroke(OLD)).rgba)).toBe(OLD_PRINTER);
    expect(sum(write(unpackStroke(OLD), 'construction').rgba)).toBe(OLD_CONSTRUCTION);
  });
});

const OLD_PRINTER = 543990619, OLD_CONSTRUCTION = 2483291333;

describe('a felt line of edge 2', () => {
  // (drawings saved while this was the newest line: they keep their look)
  it('is written as it was', () => {
    const two = { ...unpackStroke(OLD), edge: 2 as const };
    expect(sum(write(two).rgba)).toBe(TWO_PRINTER);
    expect(sum(write(two, 'construction').rgba)).toBe(TWO_CONSTRUCTION);
  });
});

const TWO_PRINTER = 4090780555, TWO_CONSTRUCTION = 1743522078;

/** Steps between inked and bare dots: a ragged edge has many more of them than a smooth one of the same line. */
function rim(a: Uint8ClampedArray): number {
  const on = (x: number, y: number): boolean => a[4 * (420 * y + x) + 1] < 180;
  let n = 0;
  for (let y = 1; y < 200; y++) for (let x = 1; x < 420; x++) n += +(on(x, y) !== on(x - 1, y)) + +(on(x, y) !== on(x, y - 1));
  return n;
}

describe('the line of a felt pen drawn now', () => {
  const now = () => packStroke('felt', '#55281f', 1.3, line(), 0.5, 100);

  it('is marked so when it is drawn, and only a felt pen', () => {
    expect(now().e).toBe(3);
    expect(unpackStroke(now()).edge).toBe(3);
    expect(unpackStroke(OLD).edge).toBeUndefined();
    expect(packStroke('crayon', '#55281f', 3, line(), 0.5, 1).e).toBeUndefined();
  });

  it('has a smoother edge than the saw edge it had', () => {
    for (const paper of ['printer', 'construction']) {
      const stroke = now(), fine = write(unpackStroke(stroke), paper).rgba, was = write(unpackStroke({ ...stroke, e: undefined }), paper).rgba;
      // (what the flawless line has of it is its length; the rest is raggedness)
      const least = rim(write({ ...unpackStroke(stroke), clean: true }, paper).rgba);
      expect(least).toBeGreaterThan(200);
      expect(rim(fine) - least).toBeLessThan(0.6 * (rim(was) - least));
    }
  });

  it('is a little transparent: going over itself shows', () => {
    expect(soakingFine(0)).toBeLessThan(soaking(0));
    expect(soakingFine(1)).toBeLessThan(soaking(1));
  });

  it('colours in unevenly: the passes of one zigzag differ, where those of edge 2 were all alike', () => {
    // back and forth, side by side: a shape coloured in
    const zig = Array.from({ length: 12 }, (_, i) => [i % 2 ? [31, 3 + i] : [4, 3 + i]]).flat();
    const stroke = packStroke('felt', '#1b8fc4', 1.6, zig, 0.5, 5);
    // the ink left in the middle of each pass
    const passes = (a: Uint8ClampedArray): number[] => Array.from({ length: 9 }, (_, i) => {
      let s = 0;
      for (let x = 90; x < 320; x++) for (let y = Math.round((4 + i) * PX); y < Math.round((5 + i) * PX); y++) s += 255 - a[4 * (420 * y + x)];
      return s / (230 * PX);
    });
    const spread = (v: number[]): number => Math.sqrt(v.reduce((q, x) => q + (x - v.reduce((p, y) => p + y, 0) / v.length) ** 2, 0) / v.length);
    const three = passes(write(unpackStroke(stroke)).rgba), two = passes(write(unpackStroke({ ...stroke, e: 2 })).rgba);
    expect(spread(three)).toBeGreaterThan(1.6 * spread(two));
  });

  it('is written words too, when the words were written since', () => {
    const job = { write: { text: 'Hi', tool: 'felt' as const, sizeMm: 8, skill: 0.5, handSeed: 1, seed: 1, align: 'left' as const, letterSpacing: 0, lineSpacing: 1.3, wonkiness: 0 }, palette: ['#222222'], letterColors: [], single: true, cardW: 100, cardH: 140, cx: 50, cy: 70, scale: 1, pxPerMm: PX, paper: 'printer' as const };
    expect(layWrite(job).strokes.every((s) => s.edge === undefined)).toBe(true);
    expect(layWrite({ ...job, edge: 2 }).strokes.every((s) => s.edge === 2)).toBe(true);
  });
});
