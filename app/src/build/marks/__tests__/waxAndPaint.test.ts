/** Crayon, coloured pencil and poster paint: what a saved card holds is drawn as it was; new strokes are drawn as media.ts says for edge 3. */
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
const { layWrite } = await import('../../inkRun');
const { intoWet } = await import('../../inkMix');
const { packStroke, unpackStroke } = await import('../../drawing');

const PX = 300 / 25.4;
const sum = (a: Uint8ClampedArray): number => { let h = 2166136261; for (const v of a) h = Math.imul(h ^ v, 16777619); return h >>> 0; };
const draw = (stroke: Parameters<typeof renderInk>[7][number], paper = 'printer') => renderInk(420, 200, 0, 0, PX, getPaperType(paper as never), 7, [stroke]);

/** A stroke as a card saved before has it: no word of an edge. */
const P = [30, 80, ...Array.from({ length: 20 }, (_, i) => [15, i % 2 ? 6 : -4]).flat()];
const old = (t: 'crayon' | 'poster' | 'pencil') => unpackStroke({ t, c: '#55281f', w: t === 'pencil' ? 11 : 40, p: P, k: 50, s: 100 });
/** [paper, colour, mark map] of the drawing before this. */
const WAS = { crayon: [['printer', 2713054070, 4276002161], ['construction', 2387573157, 3838762154]], poster: [['printer', 1597553893, 606031472], ['construction', 1918889779, 3133833238]], pencil: [['printer', 719863950, 1174279766], ['construction', 3984382503, 2245039712]] } as const;

/** A straight line at one pressure: the share of bare paper along its middle, and the mean thickness. */
function middle(tool: 'crayon' | 'poster' | 'pencil', pressure: number, edge?: 3): { bare: number; thick: number } {
  const st = unpackStroke(packStroke(tool, '#1c3f94', 4, Array.from({ length: 31 }, (_, i) => [3 + i, 8, pressure]), 0.5, 5));
  const ink = draw({ ...st, edge });
  let bare = 0, thick = 0, n = 0;
  for (let y = Math.round(7 * PX); y < 9 * PX; y++)
    for (let x = Math.round(8 * PX); x < 29 * PX; x++, n++) {
      const i = y * 420 + x;
      if (ink.rgba[i * 4 + 3] < 90) bare++;
      thick += ink.map[i * 4];
    }
  return { bare: bare / n, thick: thick / n };
}

describe('crayon, coloured pencil and poster paint', () => {
  it('draws the strokes of a saved card as they were drawn before', () => {
    for (const tool of ['crayon', 'poster', 'pencil'] as const)
      for (const [paper, rgba, map] of WAS[tool]) {
        const ink = draw(old(tool), paper);
        expect([sum(ink.rgba), sum(ink.map)], `${tool} ${paper}`).toEqual([rgba, map]);
      }
  });

  it('marks new strokes', () => {
    expect(packStroke('crayon', '#000000', 4, [[0, 0]], 0.5, 1).e).toBe(3);
    expect(packStroke('poster', '#000000', 4, [[0, 0]], 0.5, 1).e).toBe(3);
    expect(packStroke('pencil', '#000000', 1, [[0, 0]], 0.5, 1).e).toBe(3);
  });

  it('leaves the paper showing in a light stroke of wax, and fills it when pressed', () => {
    const light = middle('crayon', 0.3, 3).bare, mid = middle('crayon', 0.6, 3).bare, firm = middle('crayon', 0.95, 3).bare;
    expect(light).toBeGreaterThan(mid + 0.15);
    expect(mid).toBeGreaterThan(firm + 0.1);
    expect(firm).toBeLessThan(0.12);
  });

  it('lays wax and paint as a thin film, not as a paste', () => {
    for (const tool of ['crayon', 'poster'] as const) expect(middle(tool, 0.7, 3).thick, tool).toBeLessThan(0.6 * middle(tool, 0.7).thick);
  });

  it('lets two wet paints run into each other along the edge of the upper one only', () => {
    const flat = (rgb: number[]) => ({ x: 0, y: 0, width: 80, height: 80, rgba: new Uint8ClampedArray(80 * 80 * 4), map: new Uint8ClampedArray(80 * 80 * 4), multiply: false, box: [0, 0, 80, 80] as [number, number, number, number], rgb });
    const under = flat([200, 0, 0]), top = flat([0, 0, 200]);
    for (let i = 0; i < 80 * 80; i++) {
      under.rgba.set([...under.rgb, 255], i * 4);
      if (i % 80 >= 20 && i % 80 < 60) top.rgba.set([...top.rgb, 255], i * 4);
    }
    intoWet(top, [under], PX);
    const red = (x0: number, x1: number): number => { let n = 0; for (let y = 10; y < 70; y++) for (let x = x0; x < x1; x++) n += top.rgba[(y * 80 + x) * 4]; return n / (60 * (x1 - x0)); };
    expect(red(20, 25)).toBeGreaterThan(20);
    expect(red(35, 45)).toBeLessThan(red(20, 25) / 2);
    expect(red(0, 20)).toBe(0);
  });

  it('writes a message of a new layer the new way, the felt tip as it was', () => {
    const write = (tool: 'crayon' | 'felt', edge: 2 | 3) => layWrite({ write: { text: 'Hi', tool, sizeMm: 10, skill: 0.5, handSeed: 1, seed: 2, align: 'left', letterSpacing: 0, lineSpacing: 1.3, wonkiness: 0.4 }, palette: ['#000000'], letterColors: [], single: true, cardW: 100, cardH: 100, cx: 50, cy: 50, scale: 1, pxPerMm: PX, paper: 'printer', edge }).strokes.map((s) => s.edge);
    expect(new Set(write('crayon', 3))).toEqual(new Set([3]));
    expect(new Set(write('crayon', 2))).toEqual(new Set([2])); // (saved: not 3, so drawn as it was)
    expect(new Set(write('felt', 3))).toEqual(new Set([2]));
  });
});
