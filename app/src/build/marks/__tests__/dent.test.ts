/** The groove a pen presses into its sheet (marks/dent.ts): how deep, by which pen, in which paper, and that it reaches every view. */
import { describe, expect, it, vi } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import { dents } from '../../../model/newMarks';
import { getPaperType, PAPER_TYPES } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import { packStroke, unpackStroke } from '../../drawing';
import { split } from '../../inkMix';
import { pokeSteps } from '../../pokePiece';
import type { BuiltPiece } from '../../types';
import { finish } from '../../../util/steps';
import { runInk, type WriteJob } from '../../inkRun';
import { writeJob } from '../../written';
import { DENT, LEVEL, TIPS, givesOf, heightAt, intoMap, layDent, softnessOf, takes } from '../dent';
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
const heights = (ink: { map: Uint8ClampedArray }): number[] => Array.from({ length: ink.map.length / 4 }, (_, i) => heightAt(ink.map, i) * DENT.mm);
const deepest = (tool: MarkTool, paper: PaperTypeId): number => -Math.min(...heights(runInk(job(tool, paper))));

describe('the groove of a pen', () => {
  it('a ballpoint is some hundredths of a mm deep in card and about a tenth in soft paper', () => {
    expect(deepest('ballpoint', 'cardstock')).toBeGreaterThan(0.025);
    expect(deepest('ballpoint', 'cardstock')).toBeLessThan(0.09);
    expect(deepest('ballpoint', 'construction')).toBeGreaterThan(0.06);
    expect(deepest('ballpoint', 'construction')).toBeLessThan(0.16);
    expect(deepest('ballpoint', 'watercolor')).toBeGreaterThan(1.5 * deepest('ballpoint', 'cardstock'));
  });
  it('a third less deep than the first one shown (owner, 2 Jan: "make it a bit less deep"), by every pen and in every paper alike, and not gone', () => {
    // (what the same words measured then, mm)
    const was = { ballpoint: { cardstock: 0.0834, construction: 0.1551, printer: 0.1131 }, pencil: { cardstock: 0.0281, construction: 0.0522, printer: 0.0381 } } as const;
    for (const tool of ['ballpoint', 'pencil'] as const) for (const paper of ['cardstock', 'construction', 'printer'] as const) {
      const left = deepest(tool, paper) / was[tool][paper];
      expect(left, `${tool} ${paper}`).toBeGreaterThan(0.63);
      expect(left, `${tool} ${paper}`).toBeLessThan(0.71);
    }
  });
  it('a pencil a little; felt pen, crayon and paint nothing at all', () => {
    expect(deepest('pencil', 'construction')).toBeGreaterThan(0.015);
    expect(deepest('pencil', 'construction')).toBeLessThan(0.45 * deepest('ballpoint', 'construction'));
    for (const tool of ['felt', 'crayon', 'poster'] as const) expect(runInk(job(tool, 'construction')).dent, tool).toBeUndefined();
    for (const tool of ['felt', 'crayon', 'poster', 'pencil', 'ballpoint'] as const) expect(dents(tool), tool).toBe(tool in TIPS);
  });
  /** Height across one long straight line, steps of 1/12288 of a full groove, by mm from its middle. */
  const across = (paper: PaperTypeId, strokes = [line('ballpoint')]): ((mm: number) => number) => { const w = 120, h = 72, d = layDent(w, h, 0, -36, K, getPaperType(paper), strokes)!; return (mm) => d[Math.round(36 - 0.5 + mm * K) * w + 60] - LEVEL; };
  it('the groove is 0.3 to 0.6 mm wide, and the sheet gives for more than half a mm beside it', () => {
    for (const paper of ['construction', 'printer', 'cardstock'] as const) {
      const z = across(paper), bed = z(0.55);
      // (half way down from what lies beside it: inside 0.3 and outside 0.15 mm)
      expect(z(0), paper).toBeLessThan(3 * bed);
      expect(z(0.1) - bed, paper).toBeLessThan(0.5 * (z(0) - bed));
      expect(z(0.3) - bed, paper).toBeGreaterThan(0.25 * (z(0) - bed));
      expect(bed, paper).toBeLessThan(0.04 * z(0));
      expect(z(1.6), paper).toBeGreaterThan(-200);
    }
  });
  it('thin paper gives deeper and wider than card', () => {
    const thin = givesOf(getPaperType('printer')), card = givesOf(getPaperType('cardstock'));
    expect(thin.wide).toBeGreaterThan(card.wide);
    expect(thin.deep).toBeGreaterThan(card.deep);
    expect(across('printer')(0.9)).toBeLessThan(1.5 * across('cardstock')(0.9));
  });
  it('between two lines close together the sheet sinks deeper than beside one', () => {
    const at = (y: number) => line('ballpoint', { points: [[0, y, 0.7], [5, y, 0.7], [10, y, 0.7]] }), one = across('construction', [at(-0.45)])(0), two = across('construction', [at(-0.45), at(0.45)])(0);
    expect(two).toBeLessThan(1.4 * one);
  });
  it('printer paper has a faint raised lip in its sink, soft paper hardly any, and none that would draw an outline', () => {
    /** How far the sheet at the lip stands above a straight way down from the sink into the groove. */
    const lip = (paper: PaperTypeId): number => across(paper)(0.37) - across(paper)(0.55);
    expect(lip('printer')).toBeGreaterThan(lip('construction') + 220);
    for (const { id } of PAPER_TYPES) expect(softnessOf(id)[1], id).toBeLessThanOrEqual(0.12);
    // (never above the sheet as it was)
    expect(Math.max(...heights(runInk(job('ballpoint', 'printer'))))).toBeLessThan(0.002);
  });
  it('where many heavy lines meet it is a hollow all the same: no dot of it jumps up, and none is cut off flat', () => {
    const star = Array.from({ length: 9 }, (_, i) => line('ballpoint', { seed: i + 1, points: [[5 - 1.2 * Math.cos(i), 3 - 1.2 * Math.sin(i), 1], [5, 3, 1], [5 + 1.2 * Math.cos(i), 3 + 1.2 * Math.sin(i), 1]] }));
    for (const paper of ['construction', 'printer'] as const) {
      const d = layDent(120, 72, 0, 0, K, getPaperType(paper), star)!, map = new Uint8ClampedArray(120 * 72 * 4);
      expect(Math.max(...d) - LEVEL, paper).toBeLessThan(1500);
      intoMap(map, d, takes('ballpoint', paper));
      const z = Array.from(d, (_, i) => heightAt(map, i));
      expect(Math.min(...z), paper).toBeGreaterThan(-DENT.rest);
      expect(Math.max(...z), paper).toBeLessThan(10);
      // (and its other side, as high as it is deep, fits too)
      expect(-Math.min(...z) * 0.62, paper).toBeLessThan(95);
    }
  });
  it('follows the weight of the hand, and is deeper where the line begins and ends', () => {
    const at = (p: number, x: number): number => { const d = layDent(132, 24, 0, -12, K, getPaperType('construction'), [line('ballpoint', { points: [[0, 0, p], [5, 0, p], [11, 0, p]] })])!; return LEVEL - d[12 * 132 + x]; };
    expect(at(0.9, 60)).toBeGreaterThan(1.45 * at(0.3, 60));
    expect(at(0.5, 2)).toBeGreaterThan(1.06 * at(0.5, 60));
    expect(at(0.5, 129)).toBeGreaterThan(1.06 * at(0.5, 60));
  });
  it('no two strokes are pressed alike', () => {
    const deep = [1, 2, 3, 4, 5, 6].map((seed) => { const d = layDent(120, 24, 0, -12, K, getPaperType('construction'), [line('ballpoint', { seed })])!; return Math.min(...d); });
    expect(new Set(deep).size).toBeGreaterThan(3);
  });
  it('stays where the ball slipped and left no ink', () => {
    const ink = runInk(job('ballpoint', 'construction')), z = heights(ink), at = z.flatMap((v, i) => (v < -0.05 ? [ink.rgba[4 * i + 3]] : []));
    expect(Math.min(...at)).toBeLessThan(0.55 * Math.max(...at));
  });
  it('every paper says what it takes; glitter and felt take nothing', () => {
    for (const { id } of PAPER_TYPES) { const [soft, rim] = softnessOf(id); expect(soft >= 0 && soft <= 1 && rim >= 0 && rim <= 0.12, id).toBe(true); }
    expect(softnessOf('glitter')[0] + softnessOf('felt')[0]).toBe(0);
    // (card stock with ribs or a weave is card stock to a pen)
    for (const id of ['cardstock-ribbed', 'cardstock-canvas'] as const) expect(softnessOf(id)).toEqual(softnessOf('cardstock'));
  });
});

describe('old and new', () => {
  it('what was written and drawn before has colour only, to the byte as it was', () => {
    const was = runInk(job('ballpoint', 'construction', false)), now = runInk(job('ballpoint', 'construction')), dx = was.x - now.x, dy = was.y - now.y;
    expect(was.dent).toBeUndefined();
    expect(was.grip!.dent).toBeUndefined();
    expect(was.map.every((v, i) => (i % 4 === 2 ? v === 0 : i % 4 < 3 || v === 255))).toBe(true);
    // (the picture of the new one is a mm larger all round: the ink in it is the same)
    expect(was.rgba.every((v, i) => { const p = i >> 2, x = p % was.width, y = Math.floor(p / was.width); return v === now.rgba[((y + dy) * now.width + x + dx) * 4 + (i & 3)]; })).toBe(true);
    expect(unpackStroke({ t: 'pencil', c: '#444444', w: 9, p: [0, 0, 50, 0], k: 70, s: 1, e: 4 }).dent).toBeUndefined();
  });
  it('a pencil line drawn now is pressed, a felt-tip one is not marked', () => {
    const points = [[0, 0], [5, 1], [10, 0]];
    expect(packStroke('pencil', '#444444', 0.9, points, 0.7, 1).dent).toBe(2);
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
      expect(Math.min(...heights(part))).toBeGreaterThan(-0.07);
    }
  });
  it('a hole punched through a line leaves no pit in its place', () => {
    const ink = runInk(job('ballpoint', 'construction')), { width, height } = ink, line = heights(ink).findIndex((v) => v < -0.05), x = line % width, y = Math.floor(line / width);
    const p = { x: 0, y: 0, width, height, pad: 0, albedo: { width, height, data: ink.rgba }, fields: new Float32Array(width * height * 4), glue: null, rings: [], look: { paper: {} }, paper: PAPER_TYPES[0], ink: { multiply: true, map: ink.map, dent: true }, version: 'a' } as unknown as BuiltPiece;
    const [holed] = finish(pokeSteps([p], { kind: 'text', look: { paper: {} } } as never, { pokes: { v: 1, list: [{ x, y, d: 1.5, t: 'punch', s: 0.5, n: 3 }] }, buildScale: 1, pxPerMm: K, tag: 'h' }));
    expect(heights({ map: holed.ink!.map })[line]).toBeCloseTo(0, 6);
    expect(Math.min(...heights({ map: holed.ink!.map }))).toBeGreaterThan(-0.17);
  });
});
