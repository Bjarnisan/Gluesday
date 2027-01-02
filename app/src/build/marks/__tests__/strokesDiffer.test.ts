/** No two strokes alike (edge 4, media.ts weigh and renderInk; drawn before they took hold of their sheet, StoredStroke.bite): the grain is the card's, the weight each stroke's own. */
import { describe, expect, it, vi } from 'vitest';

// (the paper's tooth comes from the graphics card: here a fixed rough pattern stands in)
vi.mock('../tooth', () => ({
  toothSampler: () => (x: number, y: number, o: { tooth: number; fib: number; cell: number }) => {
    const h = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    o.tooth = h(Math.floor(x * 5), Math.floor(y * 5)) - 0.5;
    o.fib = h(Math.floor(x * 7), Math.floor(y * 2));
    o.cell = h(Math.floor(x * 3), Math.floor(y * 3));
  },
}));

const { packStroke } = await import('../../drawing');
const { runInk } = await import('../../inkRun');
const { WRITTEN_EDGE } = await import('../../../model/newMarks');

const PX = 300 / 25.4;
/** A 40 mm line at height y (mm), as a mouse draws it: how much covers each dot along its middle. */
function line(tool: 'crayon' | 'pencil', n: number, y: number, e: 3 | 4): number[] {
  const stroke = { ...packStroke(tool, '#23232b', 2.4, Array.from({ length: 41 }, (_, i) => [i, y]), 0.5, 1000 + n * 7717), e, bite: undefined };
  const r = runInk({ stroke, pxPerMm: PX, paper: 'printer', seed: 5 });
  const out: number[] = [];
  for (let x = Math.round(3 * PX); x < Math.round(37 * PX); x++)
    for (let dy = -8; dy <= 8; dy++) out.push(r.rgba[4 * ((Math.round(y * PX) + dy - r.y) * r.width + x - r.x) + 3] / 255);
  return out;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
function alike(a: number[], b: number[]): number {
  const ma = mean(a), mb = mean(b);
  let s = 0, x = 0, y = 0;
  a.forEach((v, i) => {
    s += (v - ma) * (b[i] - mb);
    x += (v - ma) ** 2;
    y += (b[i] - mb) ** 2;
  });
  return s / Math.sqrt(x * y);
}
/** Over eight strokes: how unlike their weights are, and how alike the grain of one and the next. */
function eight(tool: 'crayon' | 'pencil', e: 3 | 4): { weights: number; grain: number } {
  const lines = Array.from({ length: 8 }, (_, n) => line(tool, n, 8 * n + 4, e)), w = lines.map(mean), m = mean(w);
  return { weights: Math.sqrt(mean(w.map((v) => (v - m) ** 2))) / m, grain: mean(lines.slice(1).map((l, i) => alike(l, lines[i]))) };
}

describe('crayon and pencil strokes drawn now', () => {
  it('are the newest line', () => {
    expect(WRITTEN_EDGE).toBe(4);
  });

  it.each(['crayon', 'pencil'] as const)('%s: each its own weight and its own place on the paper; before, the same bumps on every stroke', (tool) => {
    const was = eight(tool, 3), is = eight(tool, 4);
    expect(was.grain).toBeGreaterThan(0.15);
    expect(Math.abs(is.grain)).toBeLessThan(0.1);
    expect(is.weights).toBeGreaterThan(1.25 * was.weights);
    expect(is.weights).toBeLessThan(0.25);
  }, 120000);
});
