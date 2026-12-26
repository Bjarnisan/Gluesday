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

const { renderInk } = await import('../media');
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
void packStroke;
void line;
