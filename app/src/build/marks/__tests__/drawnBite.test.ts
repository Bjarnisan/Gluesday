/** Strokes of a drawing that take hold of their sheets (StoredStroke.bite): the same code as writing's, and what lies under a stroke changes how it takes. */
import { describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import type { MarkTool } from '../types';

// (the heights of the papers come from the graphics card: here bumps of uneven size stand in)
vi.mock('../tooth', () => {
  const n = 1024, tile = new Uint8Array(n * n * 4), at = (x: number, y: number, c: number): number => { const v = Math.sin(x * 12.9898 + y * 78.233 + c) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) { const x = (i % n) / 4, y = Math.floor(i / n) / 4, u = Math.floor(x), v = Math.floor(y), fx = x - u, fy = y - v; tile[i * 4 + c] = 255 * ((at(u, v, c) * (1 - fx) + at(u + 1, v, c) * fx) * (1 - fy) + (at(u, v + 1, c) * (1 - fx) + at(u + 1, v + 1, c) * fx) * fy); }
  return { paperData: () => ({ tile, warp: new Uint8Array(1024).fill(128) }), toothSampler: () => (x: number, y: number, o: { tooth: number; fib: number; cell: number }) => { o.tooth = at(Math.floor(x * 5), Math.floor(y * 5), 0) - 0.5; o.fib = at(Math.floor(x * 7), Math.floor(y * 2), 1); o.cell = at(Math.floor(x * 3), Math.floor(y * 3), 2); } };
});
const { packStroke, unpackStroke } = await import('../../drawing');
const { runInk } = await import('../../inkRun');
const { held, heldInk, layGrip, onWaxStays } = await import('../bite');
const { inkOnSheet, layOn } = await import('../bed');
const { renderInk } = await import('../media');
const mix = await import('../../inkMix');
type Ink = ReturnType<typeof runInk>;
type Bitten = Parameters<typeof mix.soakedBelow>[0];

const PX = 300 / 25.4, sum = (a: ArrayLike<number>): number => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return h >>> 0; };
const line = (tool: MarkTool, y = 8, color = '#1f7a4d', w = { crayon: 4, felt: 1.8, pencil: 1.2, ballpoint: 0.45, poster: 5 }[tool]) => packStroke(tool, color, w, Array.from({ length: 31 }, (_, i) => [3 + i, y]), 0.5, 11);
const draw = (s: ReturnType<typeof line>, paper: PaperTypeId = 'construction', bed?: Parameters<typeof inkOnSheet>[0]): Ink => runInk({ stroke: s, pxPerMm: PX, paper, seed: 5, bed });
const cover = (i: Ink): number => { let s = 0; for (let k = 3; k < i.rgba.length; k += 4) s += i.rgba[k] / 255; return s; };
const TOOLS = ['crayon', 'felt', 'pencil', 'ballpoint'] as const;

describe('which strokes take hold of their sheet', () => {
  it('every pen in a drawing but paint, and none from before', () => {
    expect(TOOLS.map((t) => line(t).bite)).toEqual([1, 1, 1, 1]);
    expect('bite' in line('poster')).toBe(false);
    for (const t of TOOLS) expect(draw(line(t)).grip, t).toBeDefined();
    for (const t of [...TOOLS, 'poster'] as const) expect(draw({ ...line(t), bite: undefined }).grip, t).toBeUndefined();
  });

  it('by the same code as writing: what the pen leaves is layGrip, what stays is held', () => {
    for (const t of TOOLS) {
      const i = draw(line(t)), g = layGrip(i.width, i.height, i.x, i.y, PX, [unpackStroke(line(t))], getPaperType('construction'));
      expect([sum(i.grip!.rgba), sum(i.grip!.press)], t).toEqual([sum(g.rgba), sum(g.press)]);
    }
  });

  it('a stroke from before is drawn dot for dot as it was', () => {
    for (const t of [...TOOLS, 'poster'] as const) {
      const old = { ...line(t) }; delete old.bite;
      const i = draw(old), was = renderInk(i.width, i.height, i.x, i.y, PX, getPaperType('construction'), 5, [unpackStroke(old)]);
      expect([sum(i.rgba), sum(i.map)], t).toEqual([sum(was.rgba), sum(was.map)]);
    }
  });
});

describe('the grain', () => {
  /** How much the tone jumps about within a third of a millimetre along the middle of the line. */
  const fine = (rgba: Uint8ClampedArray, i: Ink): number => {
    let s = 0, n = 0;
    for (let y = Math.round(7 * PX) - i.y; y < 9 * PX - i.y; y++) for (let x = Math.round(8 * PX) - i.x; x < 28 * PX - i.x; x++) {
      const at = (d: number): number => rgba[(y * i.width + x + d) * 4 + 3] / 255;
      (s += (at(0) - (at(-2) + at(2)) / 2) ** 2), n++;
    }
    return Math.sqrt(s / n);
  };
  it('comes from the bumps of the sheet: where there are none there is none, and no row of blobs along the line', () => {
    for (const tool of ['crayon', 'pencil'] as const) {
      const old = { ...line(tool) }; delete old.bite;
      const was = draw(old, 'glossy-photo'), now = draw(line(tool)), flat = heldInk(now.grip!, now.width * now.height, () => ({ rough: 0.05, high: 0.6 }));
      // (the line from before has a grain of its own, laid out along the line)
      expect(fine(was.rgba, was), tool).toBeGreaterThan(tool === 'crayon' ? 0.05 : 0.02);
      expect(fine(flat.rgba, now), tool).toBeLessThan(0.25 * fine(was.rgba, was));
      expect(fine(now.rgba, now), tool).toBeGreaterThan(4 * fine(flat.rgba, now));
    }
  });

  it('is the same bumps for strokes side by side on one sheet, and others where the sheet lies otherwise', () => {
    const bed = (x: number) => ({ paper: 'construction' as const, spot: [20, 30] as const, grain: [1, 0] as const, from: [1 / PX, 0, 0, 0, 1 / PX, 0, x, 50, 1] });
    const a = draw(line('crayon'), 'construction', bed(40)), again = draw(line('crayon'), 'construction', bed(40)), b = draw(line('crayon'), 'construction', bed(47));
    expect(sum(a.rgba)).toBe(sum(again.rgba));
    expect(sum(b.grip!.rgba)).toBe(sum(a.grip!.rgba));
    expect(sum(b.rgba)).not.toBe(sum(a.rgba));
    // (and what the worker laid is what layOn lays)
    expect(sum(layOn(a.grip!, a.width, a.height, [inkOnSheet(bed(40), a.x, a.y)]).rgba)).toBe(sum(a.rgba));
  });
});

describe('the width and the weight of a drawn line', () => {
  it('a pencil is as broad as it was picked, and carries about the colour it did', () => {
    const wide = (w: number): number => { const i = draw(line('pencil', 8, '#c8202c', w)); let a = 1e9, b = 0; for (let y = 0; y < i.height; y++) if (i.grip!.press[y * i.width + (i.width >> 1)] > 20) (a = Math.min(a, y)), (b = y); return (b - a + 1) / PX; };
    expect(wide(1)).toBeGreaterThan(0.7);
    expect(wide(1)).toBeLessThan(1.3);
    expect(wide(3)).toBeGreaterThan(2.3 * wide(1));
    const now = line('pencil', 8, '#c8202c'), old = { ...now }; delete old.bite;
    expect(cover(draw(now, 'cardstock')) / cover(draw(old, 'cardstock'))).toBeGreaterThan(0.7);
  });

  it('colouring in leaves no dark seam where two passes of a felt pen only just touch', () => {
    const pts: number[][] = [];
    for (let v = 0, d = 1; v < 7; v++, d = -d) for (const u of [-14 * d, 0, 14 * d]) pts.push([17 + u, 2.2 + 1.55 * v + 0.1 * u]);
    const st = unpackStroke(packStroke('felt', '#8a2be2', 1.8, pts, 0.5, 11)), W = 400, H = 180;
    /** Share of the coloured dots between the ends of the runs that are far darker than most of it. */
    const seams = (bite?: 1): number => {
      const g = layGrip(W, H, 0, 0, PX, [{ ...st, bite }], getPaperType('printer')), all: number[] = [];
      for (let y = 0; y < H; y++) for (let x = Math.round(8 * PX); x < 26 * PX; x++) if (g.press[y * W + x] > 90) all.push(g.rgba[(y * W + x) * 4 + 3]);
      const mid = [...all].sort((a, b) => a - b)[all.length >> 1];
      return all.filter((v) => v > 1.3 * mid).length / all.length;
    };
    expect(seams()).toBeGreaterThan(0.02);
    expect(seams(1)).toBeLessThan(0.5 * seams());
  });
});

describe('a stroke over another', () => {
  const box = (i: Ink): Bitten => mix.loose(i as Bitten), crayon = draw(line('crayon', 8, '#f4c430')), felt = draw(line('felt', 8, '#1d4e89'));
  /** Mean of fn over the dots that the felt pen covers well. */
  const mean = (i: Ink, fn: (k: number, j: number) => number): number => { let s = 0, n = 0; for (let y = 0; y < i.height; y++) for (let x = 0; x < i.width; x++) { const k = y * i.width + x; if (i.grip!.press[k] < 120) continue; const X = x + i.x - crayon.x, Y = y + i.y - crayon.y; if (X < 0 || Y < 0 || X >= crayon.width || Y >= crayon.height) continue; (s += fn(k, Y * crayon.width + X)), n++; } return s / n; };

  it('felt pen does not take where a bump holds the wax under it, and takes in the hollows between', () => {
    const now = box(felt);
    mix.onWaxBelow(now, crayon, PX);
    const high = (x: number, y: number): number => (Math.sin(x * 9) * Math.sin(y * 9) > 0 ? 0.95 : 0.05), lay = (i: Ink) => { const g = i.grip!; return (k: number): number => { const h = high((k % i.width) / PX, Math.floor(k / i.width) / PX); return held('felt', g.press[k] / 255, 0.85, h) * (g.wax?.[k] ? onWaxStays(held('crayon', g.wax[k] / 255, 0.85, h)) : 1); }; };
    const on = lay(now), h = (k: number): number => high((k % now.width) / PX, Math.floor(k / now.width) / PX);
    expect(mean(now, (k) => (h(k) > 0.5 ? on(k) : 0))).toBeLessThan(0.5 * mean(felt, (k) => (h(k) > 0.5 ? lay(felt)(k) : 0)));
    expect(mean(now, (k) => (h(k) < 0.5 ? on(k) : 0))).toBeGreaterThan(0.8 * mean(felt, (k) => (h(k) < 0.5 ? lay(felt)(k) : 0)));
    // (the stroke that is kept for the next time is not touched)
    expect(felt.grip!.wax).toBeUndefined();
  });

  it('over crayon from before it takes as little', () => {
    const old = { ...line('crayon', 8, '#f4c430') }; delete old.bite;
    const now = box(felt), wax = draw(old);
    mix.onWaxBelow(now, wax, PX);
    expect(mean(now, (k) => now.grip.rgba[k * 4 + 3])).toBeLessThan(0.75 * mean(felt, (k) => felt.grip!.rgba[k * 4 + 3]));
  });

  it('the same felt pen twice is less than twice as dark; another colour still mixes', () => {
    const same = box(felt), other = draw(line('felt', 8, '#f0c020')), yellow = box(other);
    mix.soakedBelow(same, felt, 0.5);
    mix.soakedBelow(yellow, felt, 0.5);
    const dye = (i: Ink, q: number) => mean(i, (k) => (-i.grip!.rgba[k * 4 + 3] * Math.log(Math.max(1, i.grip!.rgba[k * 4 + q]) / 255)) / 255);
    expect(dye(same, 0) / dye(felt, 0)).toBeLessThan(0.65);
    expect(dye(same, 0) / dye(felt, 0)).toBeGreaterThan(0.4);
    expect(dye(yellow, 2)).toBeGreaterThan(0.6 * dye(other, 2));
  });

  it('crayon over crayon gets deeper and reaches further down; over paint less of it takes', () => {
    const two = box(crayon), paint = draw(line('poster', 8, '#c8202c')), on = box(crayon);
    mix.onCrayonBelow(two, crayon, 'construction');
    mix.onPaintBelow(on, paint, PX, 0.65);
    expect(mean(two, (k) => two.grip.press[k])).toBeGreaterThan(1.05 * mean(crayon, (k) => crayon.grip!.press[k]));
    expect(mean(two, (k) => two.grip.rgba[k * 4 + 1])).toBeLessThan(mean(crayon, (k) => crayon.grip!.rgba[k * 4 + 1]));
    expect(mean(on, (k) => on.grip.press[k])).toBeLessThan(0.9 * mean(crayon, (k) => crayon.grip!.press[k]));
  });

  it('parted along a piece, each part has its own share of the grip, and together they are all of it', () => {
    const i = draw(line('pencil')), x = i.width / 2 + i.x, whole = mix.split(i, [[[x, i.y - 9, x + 900, i.y - 9, x + 900, i.y + 900, x, i.y + 900]]]);
    const press = (k: Ink | null): number => k!.grip!.press.reduce((a, b) => a + b, 0);
    expect(press(whole[0])).toBeGreaterThan(0);
    expect(press(whole[1])).toBeGreaterThan(0);
    expect(press(whole[0]) + press(whole[1])).toBe(press(i));
    expect(whole[0]!.grip!.press.length).toBe(whole[0]!.width * whole[0]!.height);
    expect(whole[0]!.grip!.dent!.length).toBe(whole[0]!.width * whole[0]!.height);
  });
});
