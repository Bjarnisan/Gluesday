/** The groove a pen presses into its sheet (marks/dent.ts): how deep, by which pen, in which paper, and that it reaches every view. */
import { describe, expect, it, vi } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import { dents } from '../../../model/newMarks';
import { PAPER_TYPES } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import { packStroke, unpackStroke } from '../../drawing';
import { split } from '../../inkMix';
import { pokeSteps } from '../../pokePiece';
import type { BuiltPiece } from '../../types';
import { finish } from '../../../util/steps';
import { runInk, type WriteJob } from '../../inkRun';
import { writeJob } from '../../written';
import { DENT, TIPS, layDent, softnessOf } from '../dent';
import type { MarkStroke, MarkTool } from '../types';

// (the paper's tooth comes from a canvas: here a fixed pattern stands in, and sheets that stand half high all over)
vi.mock('../tooth', () => ({ paperData: () => ({}), toothSampler: () => (x: number, y: number, o: { tooth: number; fib: number; cell: number }) => { o.tooth = Math.sin(7 * x + 3 * y) / 2; o.fib = o.cell = 0.5; } }));
vi.mock('../relief', () => ({ reliefOf: () => () => 0.5 }));

const K = 12;
const line = (tool: MarkTool, more: Partial<MarkStroke> = {}): MarkStroke => ({ tool, color: '#223388', widthMm: tool === 'ballpoint' ? 0.45 : 0.9, points: [[0, 0, 0.7], [5, 0, 0.7], [10, 0, 0.7]], skill: 1, shake: 0, seed: 3, edge: 4, dent: 1, ...more });
const job = (tool: MarkTool, paper: PaperTypeId, dent = true): WriteJob => {
  const p = createProject({ name: 'T' }), l = createTextLayer(p, 'mum');
  p.id = 'dent'; p.background.paper.type = paper;
  Object.assign(l, { seed: 7, sizeMm: 7, written: { v: 1, tool, e: 4, flow: 2, bite: 1, hand: 'plain', ...(dent ? { dent: 1 } : {}) } });
  return writeJob(p, l, 0.7, K);
};
/** Height of every dot of an ink over the sheet as it was, mm. */
const heights = (ink: { map: Uint8ClampedArray }): number[] => Array.from({ length: ink.map.length / 4 }, (_, i) => (ink.map[4 * i + 2] - DENT.rest) * DENT.mm);
const deepest = (tool: MarkTool, paper: PaperTypeId): number => -Math.min(...heights(runInk(job(tool, paper))));
const highest = (paper: PaperTypeId): number => Math.max(...heights(runInk(job('ballpoint', paper))));

describe('the groove of a pen', () => {
  it('a ballpoint is some hundredths of a mm deep in card and about a tenth in soft paper', () => {
    expect(deepest('ballpoint', 'cardstock')).toBeGreaterThan(0.025);
    expect(deepest('ballpoint', 'cardstock')).toBeLessThan(0.065);
    expect(deepest('ballpoint', 'construction')).toBeGreaterThan(0.06);
    expect(deepest('ballpoint', 'construction')).toBeLessThan(0.125);
    expect(deepest('ballpoint', 'watercolor')).toBeGreaterThan(1.5 * deepest('ballpoint', 'cardstock'));
  });
  it('a pencil a little; felt pen, crayon and paint nothing at all', () => {
    expect(deepest('pencil', 'construction')).toBeGreaterThan(0.015);
    expect(deepest('pencil', 'construction')).toBeLessThan(0.45 * deepest('ballpoint', 'construction'));
    for (const tool of ['felt', 'crayon', 'poster'] as const) expect(runInk(job(tool, 'construction')).dent, tool).toBeUndefined();
    for (const tool of ['felt', 'crayon', 'poster', 'pencil', 'ballpoint'] as const) expect(dents(tool), tool).toBe(tool in TIPS);
  });
  it('is 0.3 to 0.6 mm wide', () => {
    const w = 120, h = 24, d = layDent(w, h, 0, -12, K, [line('ballpoint')])!, rows = Array.from({ length: h }, (_, y) => d[y * w + 60]);
    const wide = rows.filter((v) => v < 124).length / K;
    expect(wide).toBeGreaterThan(0.29);
    expect(wide).toBeLessThan(0.6);
  });
  it('printer paper shows a faint raised line at its sides, soft paper hardly any', () => {
    expect(highest('printer')).toBeGreaterThan(0.006);
    expect(highest('printer')).toBeLessThan(0.3 * deepest('ballpoint', 'printer'));
    expect(highest('construction')).toBeLessThan(0.5 * highest('printer'));
  });
  it('follows the weight of the hand, and is deeper where the line begins and ends', () => {
    const at = (p: number, x: number): number => { const d = layDent(132, 24, 0, -12, K, [line('ballpoint', { points: [[0, 0, p], [5, 0, p], [11, 0, p]] })])!; return 128 - d[12 * 132 + x]; };
    expect(at(0.9, 60)).toBeGreaterThan(1.5 * at(0.3, 60));
    expect(at(0.5, 2)).toBeGreaterThan(1.12 * at(0.5, 60));
    expect(at(0.5, 129)).toBeGreaterThan(1.12 * at(0.5, 60));
  });
  it('no two strokes are pressed alike', () => {
    const deep = [1, 2, 3, 4, 5, 6].map((seed) => { const d = layDent(120, 24, 0, -12, K, [line('ballpoint', { seed })])!; return Math.min(...d); });
    expect(new Set(deep).size).toBeGreaterThan(3);
  });
  it('stays where the ball slipped and left no ink', () => {
    const ink = runInk(job('ballpoint', 'construction')), z = heights(ink), at = z.flatMap((v, i) => (v < -0.05 ? [ink.rgba[4 * i + 3]] : []));
    expect(Math.min(...at)).toBeLessThan(0.55 * Math.max(...at));
  });
  it('every paper says what it takes; glitter and felt take nothing', () => {
    for (const { id } of PAPER_TYPES) { const [soft, rim] = softnessOf(id); expect(soft >= 0 && soft <= 1 && rim >= 0 && rim <= 0.25, id).toBe(true); }
    expect(softnessOf('glitter')[0] + softnessOf('felt')[0]).toBe(0);
  });
});

describe('old and new', () => {
  it('what was written and drawn before has colour only, to the byte as it was', () => {
    const was = runInk(job('ballpoint', 'construction', false)), now = runInk(job('ballpoint', 'construction'));
    expect(was.dent).toBeUndefined();
    expect(was.grip!.dent).toBeUndefined();
    expect(was.map.every((v, i) => i % 4 !== 2 || v === 0)).toBe(true);
    expect(now.rgba.every((v, i) => v === was.rgba[i])).toBe(true);
    expect(unpackStroke({ t: 'pencil', c: '#444444', w: 9, p: [0, 0, 50, 0], k: 70, s: 1, e: 4 }).dent).toBeUndefined();
  });
  it('a pencil line drawn now is pressed, a felt-tip one is not marked', () => {
    const points = [[0, 0], [5, 1], [10, 0]];
    expect(packStroke('pencil', '#444444', 0.9, points, 0.7, 1).dent).toBe(1);
    expect('dent' in packStroke('felt', '#444444', 1.4, points, 0.7, 1)).toBe(false);
    const ink = runInk({ stroke: packStroke('pencil', '#444444', 0.9, points, 0.7, 1), pxPerMm: K, paper: 'construction', seed: 1 });
    expect(Math.min(...heights(ink))).toBeLessThan(-0.01);
  });
  it('parted along a slanting piece, the groove is in both parts and nowhere else', () => {
    const ink = runInk({ stroke: packStroke('pencil', '#444444', 0.9, [[0, 0], [10, 0]], 0.7, 1), pxPerMm: K, paper: 'construction', seed: 1 });
    const [card, piece] = split(ink, [[[40, -40, 200, -40, 200, 40, 80, 40]]]);
    for (const part of [card!, piece!]) {
      expect(part.dent).toBe(true);
      expect(Math.min(...heights(part))).toBeLessThan(-0.01);
      // (an empty dot is the sheet as it was, not a pit)
      expect(Math.min(...heights(part))).toBeGreaterThan(-0.05);
    }
  });
  it('a hole punched through a line leaves no pit in its place', () => {
    const ink = runInk(job('ballpoint', 'construction')), { width, height } = ink, line = heights(ink).findIndex((v) => v < -0.05), x = line % width, y = Math.floor(line / width);
    const p = { x: 0, y: 0, width, height, pad: 0, albedo: { width, height, data: ink.rgba }, fields: new Float32Array(width * height * 4), glue: null, rings: [], look: { paper: {} }, paper: PAPER_TYPES[0], ink: { multiply: true, map: ink.map, dent: true }, version: 'a' } as unknown as BuiltPiece;
    const [holed] = finish(pokeSteps([p], { kind: 'text', look: { paper: {} } } as never, { pokes: { v: 1, list: [{ x, y, d: 1.5, t: 'punch', s: 0.5, n: 3 }] }, buildScale: 1, pxPerMm: K, tag: 'h' }));
    expect(heights({ map: holed.ink!.map })[line]).toBeCloseTo(0, 6);
    expect(Math.min(...heights({ map: holed.ink!.map }))).toBeGreaterThan(-0.125);
  });
});
