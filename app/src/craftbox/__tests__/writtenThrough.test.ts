/** What was written with a hard pen on thin paper is felt on the page behind (TXT-23): which writing, how strong, and that it stands exactly behind itself. */
import { describe, expect, it, vi } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { heightAt } from '../../build/marks/dent';
import { fromBehind } from '../../build/marks/throughSheet';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { foldCard, switchPage } from '../../model/pages';
import { PAPER_TYPES } from '../../model/papers';
import { inkThrough, ridgeThrough } from '../../model/throughSheet';
import type { PaperTypeId, Project, TextLayer } from '../../model/types';
import { backLayers } from '../backSide';

// (the paper's tooth comes from a canvas: a fixed pattern stands in)
vi.mock('../../build/marks/tooth', () => ({ paperData: () => ({}), toothSampler: () => () => {} }));
vi.mock('../../build/marks/relief', () => ({ reliefOf: () => () => 0.5 }));

const card = (paper: PaperTypeId, written: object, fold: 'side' | 'top' = 'side', more: Project['layers'] = []): Project => {
  const p = createProject({ name: 'T' });
  p.background.paper.type = paper;
  const l = createTextLayer(p, 'mum');
  Object.assign(l, { id: 'w', written: { v: 1, tool: 'ballpoint', e: 4, flow: 2, bite: 1, dent: 2, ...written }, transform: { ...l.transform, x: 200, y: 300, rotation: 0.1 } });
  p.layers = [...more, l];
  return switchPage(foldCard(p, fold), 'inside-left');
};
const behind = (p: Project): TextLayer[] => backLayers(p) as TextLayer[];

describe('writing seen from behind', () => {
  it('a ballpoint on printer and construction paper comes through to the page behind, not on card stock', () => {
    expect(behind(card('printer', {})).map((l) => l.id)).toEqual(['w~back']);
    expect(behind(card('construction', {}))).toHaveLength(1);
    expect(behind(card('cardstock', {}))).toHaveLength(0);
    for (const id of ['cardstock', 'watercolor', 'greyboard', 'cardboard', 'linen', 'foil'] as const) expect(ridgeThrough({ type: id }), id).toBe(0);
    // thinner paper shows more, and a dyed sheet hides the ink
    expect(ridgeThrough({ type: 'printer' })).toBeGreaterThan(2 * ridgeThrough({ type: 'construction' }));
    expect(inkThrough({ type: 'printer' })).toBeGreaterThan(0.03);
    expect(inkThrough({ type: 'construction' })).toBe(0);
    for (const { id } of PAPER_TYPES) expect(inkThrough({ type: id }), id).toBeLessThanOrEqual(0.12);
  });
  it('only what pressed: no felt pen, no writing from before the dent, and nothing written on a piece', () => {
    expect(behind(card('printer', { tool: 'felt' }))).toHaveLength(0);
    expect(behind(card('printer', { dent: undefined }))).toHaveLength(0);
    // (1: the groove alone)
    expect(behind(card('printer', { dent: 1 }))).toHaveLength(0);
    const p = createProject({ name: 'T' }), piece = createShapeLayer(p, 'rect', '#ffffff');
    Object.assign(piece, { width: 300, height: 300, transform: { ...piece.transform, x: 200, y: 300, scale: 1 } });
    expect(behind(card('printer', {}, 'side', [piece]))).toHaveLength(0);
    expect(behind(card('printer', {}, 'side', [{ ...piece, visible: false }]))).toHaveLength(1);
    const line = { t: 'pencil', c: '#444444', w: 9, p: [0, 0, 50, 0], k: 70, s: 1, e: 4 };
    const drawn = behind(card('printer', { tool: 'pencil', strokes: [{ ...line, dent: 2 }, line, { ...line, dent: 2, on: [{ id: 'x', m: [1, 0, 0, 0, 1, 0, 0, 0, 1], r: [] }] }] }));
    expect(drawn[0].written!.strokes).toHaveLength(1);
  });
  it('stands behind itself, mirrored, for both folds, and is laid out where it was written', () => {
    for (const fold of ['side', 'top'] as const) {
      const p = card('printer', {}, fold), [l] = behind(p), t = l.transform, flip = fold === 'side';
      expect([t.x, t.y]).toEqual(flip ? [p.canvas.widthPx - 200, 300] : [200, p.canvas.heightPx - 300]);
      expect(l.writtenAt).toEqual([200, 300]);
      // a point of the writing, there and here
      const [u, v] = [40, 25], c = Math.cos(0.1), s = Math.sin(0.1), there = [200 + c * u - s * v, 300 + s * u + c * v], k = t.flipX ? -u : u, C = Math.cos(t.rotation), S = Math.sin(t.rotation), here = [t.x + C * k - S * v, t.y + S * k + C * v];
      expect(here[0]).toBeCloseTo(flip ? p.canvas.widthPx - there[0] : there[0], 6);
      expect(here[1]).toBeCloseTo(flip ? there[1] : p.canvas.heightPx - there[1], 6);
    }
  });
  it('a groove is a ridge there, lower than the groove is deep, and the ink is faint', async () => {
    const { runInk } = await import('../../build/inkRun'), { writeJob } = await import('../../build/written');
    const p = card('printer', {}), ink = runInk(writeJob(p, backLayers(p)[0] as TextLayer, 0.7, 12)), deep = Array.from({ length: ink.width * ink.height }, (_, i) => heightAt(ink.map, i));
    const piece = { width: ink.width, height: ink.height, version: 'v', albedo: { width: ink.width, height: ink.height, data: ink.rgba }, ink: { multiply: true, map: ink.map, dent: true, grip: ink.grip } } as unknown as BuiltPiece;
    const back = fromBehind(piece, { type: 'printer' }), up = deep.map((_, i) => heightAt(back.ink!.map, i)), low = deep.indexOf(Math.min(...deep));
    expect(Math.min(...deep)).toBeLessThan(-20);
    expect(up[low]).toBeGreaterThan(0);
    expect(up[low]).toBeCloseTo(-ridgeThrough({ type: 'printer' }) * deep[low], 1);
    const dark = (d: Uint8ClampedArray): number => 255 - Math.min(...d.filter((_, i) => i % 4 === 0));
    expect(dark(back.albedo.data)).toBeLessThan(0.13 * dark(ink.rgba));
    expect(dark(back.albedo.data)).toBeGreaterThan(3);
    // (the writing itself is left as it was)
    expect(heightAt(ink.map, low)).toBe(deep[low]);
  });
});
