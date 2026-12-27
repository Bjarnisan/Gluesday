import { describe, expect, it } from 'vitest';
import type { PeelMark } from '../../model/types';
import type { RenderLayer } from '../contracts';
import { changedBoxes, moveOrder, patchRects, shifted, PATCH_BUCKET, type Box, type Held } from '../influence';

const M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rl = (id: string, o: { kind?: string; glue?: string; own?: string } = {}): RenderLayer =>
  ({ layer: { id, kind: o.kind ?? 'shape', glue: o.glue }, built: { pieces: [{ look: { glue: { type: o.own ?? 'pva' } } }] }, layerMatrix: [...M], baseHeightMm: 0, elevationMm: 0 }) as unknown as RenderLayer;
const held = (layers: RenderLayer[], boxes: Box[], peels?: PeelMark[]): Held => ({ base: [], peels, layers, boxes, solids: layers.map((l, i) => (['tape', 'glue'].includes(l.layer.kind) ? [Infinity, Infinity, -Infinity, -Infinity] : boxes[i])) });
const at = (n: number): Box => [n * 100, 0, n * 100 + 50, 50];
const area = (b: Box): number => (b[2] - b[0]) * (b[3] - b[1]);

describe('changedBoxes', () => {
  const a = rl('a'), b = rl('b'), c = rl('c');
  it('names the old place and the new one of what moved, and nothing when nothing did', () => {
    const was = held([a, b, c], [at(0), at(1), at(2)]);
    expect(changedBoxes(was, held([a, b, c], [at(0), at(1), at(2)]), 4)).toEqual([]);
    expect(changedBoxes(was, held([a, rl('b'), c], [at(0), at(7), at(2)]), 4)).toEqual([at(1), at(7)]);
    expect(changedBoxes(was, held([a, c], [at(0), at(2)]), 4)).toEqual([at(1)]);
    expect(changedBoxes(was, held([a, b, c, rl('d')], [at(0), at(1), at(2), at(5)]), 4)).toEqual([at(5)]);
  });
  it('another order counts as a change of what went to another place', () => {
    expect(changedBoxes(held([a, b, c], [at(0), at(1), at(2)]), held([b, c, a], [at(1), at(2), at(0)]), 4)).toEqual([at(0), at(0)]);
    expect(changedBoxes(held([a, b, c], [at(0), at(1), at(2)]), held([c, a, b], [at(2), at(0), at(1)]), 4)).toEqual([at(2), at(2)]);
  });
  it('takes tape and hot glue whole when something with a height changes under them, but not one strip for the other', () => {
    const t = rl('t', { kind: 'tape' }), g = rl('g', { kind: 'glue', glue: 'hot-glue' }), long: Box = [20, 0, 620, 20], next: Box = [600, 0, 900, 20];
    const got = changedBoxes(held([a, t, g], [at(0), long, next]), held([rl('a'), t, g], [at(0), long, next]), 4)!;
    expect(got).toContainEqual(long);
    expect(got).not.toContainEqual(next);
    const c = rl('c', { kind: 'craft' });
    expect(changedBoxes(held([a, c, t], [at(0), [20, 0, 620, 20], next]), held([rl('a'), c, t], [at(0), [20, 0, 620, 20], next]), 4)).toContainEqual(next);
    expect(changedBoxes(held([t, g], [long, next]), held([rl('t', { kind: 'tape' }), g], [long, next]), 4)).toEqual([long, long]);
    const far: Box = [5000, 0, 5100, 20];
    expect(changedBoxes(held([a, t], [at(0), far]), held([rl('a'), t], [at(0), far]), 4)).not.toContainEqual(far);
  });
  it('does not take the note of what a strip holds for a change of the strip', () => {
    const t = rl('t', { kind: 'tape' }), noted = { ...t, layer: { ...t.layer, holds: { v: 1, ids: ['a'], card: true } } } as unknown as RenderLayer;
    const wider = { ...t, layer: { ...t.layer, widthMm: 30 } } as unknown as RenderLayer;
    expect(changedBoxes(held([a, t], [at(0), at(5)]), held([a, noted], [at(0), at(5)]), 4)).toEqual([]);
    expect(changedBoxes(held([a, t], [at(0), at(5)]), held([a, wider], [at(0), at(5)]), 4)).toEqual([at(5), at(5)]);
  });
  it('names the marks that came or went; another order of them is everywhere', () => {
    const m = (x: number): PeelMark => ({ x, y: 10, rotation: 0, w: 8, h: 6, kind: 'residue', strength: 1, seed: 1, glue: 'pva', layerId: 'a', skill: 0.5 });
    const p = m(10), q = m(60), got = changedBoxes(held([a], [at(0)], [p]), held([a], [at(0)], [p, q]), 4)!;
    expect(got).toHaveLength(1);
    expect(got[0][0]).toBeLessThan((60 - 4) * 4);
    expect(got[0][2]).toBeGreaterThan((60 + 4) * 4);
    expect(changedBoxes(held([a], [at(0)], [p, q]), held([a], [at(0)], [q, p]), 4)).toBeNull();
  });
});

describe('patchRects', () => {
  const pic = { w: 2368, h: 1536 }, one = { scale: 1, dx: 0, dy: 0 };
  it('draws at least the reach round what it puts in, except where the picture ends', () => {
    let s = 9;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 400; i++) {
      const x = 2600 * rnd() - 100, y = 1700 * rnd() - 100, reach = Math.floor(150 * rnd()), r = patchRects([[x, y, x + 300 * rnd(), y + 300 * rnd()]], one, pic, reach, 1);
      for (const { put, draw } of r!) {
        expect(draw[0] % 64 === 0 && draw[1] % 64 === 0).toBe(true);
        expect(draw[0] >= 0 && draw[1] >= 0 && draw[2] <= pic.w && draw[3] <= pic.h).toBe(true);
        for (const [p, d, end] of [[put[0], draw[0], 0], [put[1], draw[1], 0], [-put[2], -draw[2], -pic.w], [-put[3], -draw[3], -pic.h]]) if (d !== end) expect(p - d).toBeGreaterThanOrEqual(reach);
        expect((draw[2] - draw[0]) % PATCH_BUCKET === 0 || draw[2] - draw[0] === pic.w).toBe(true);
      }
    }
  });
  it('leaves out what lies outside, joins what overlaps, and says so when it is no less work', () => {
    expect(patchRects([[-900, 0, -800, 50]], one, pic, 20, 0.6)).toEqual([]);
    expect(patchRects([[100, 100, 200, 200], [150, 120, 260, 220]], one, pic, 20, 0.6)).toHaveLength(1);
    expect(patchRects([[100, 100, 200, 200], [2000, 1200, 2100, 1300]], one, pic, 20, 0.6)).toHaveLength(2);
    expect(patchRects([[-1e9, -1e9, 1e9, 1e9]], one, pic, 20, 0.6)).toBeNull();
  });
});

describe('patchRects and tape', () => {
  it('has the whole strip in the small frame when a part of it is put in, and no strip it does not touch', () => {
    const pic = { w: 2368, h: 1536 }, one = { scale: 1, dx: 0, dy: 0 }, strip: Box = [150, 150, 900, 240], other: Box = [1500, 900, 2200, 1000];
    const r = patchRects([[100, 100, 200, 200]], one, pic, 20, 1, [], [strip, other])!;
    expect(r).toHaveLength(1);
    expect(r[0].draw[2]).toBeGreaterThanOrEqual(900);
    expect(r[0].put[2]).toBe(220);
    expect(r[0].draw[3]).toBeLessThan(900);
  });
});

describe('shifted', () => {
  it('what is kept and what is drawn are the whole picture, each pixel once', () => {
    const pic = { w: 640, h: 512 };
    for (const [dx, dy] of [[64, 0], [-128, 64], [0, -192], [-64, -64]]) {
      const { have, strips } = shifted(pic, dx, dy, [10, 20, 30, 40])!;
      expect(area(have) + strips.reduce((n, b) => n + area(b), 0)).toBe(pic.w * pic.h);
      expect(have[0] - dx).toBeGreaterThanOrEqual(10);
      expect(have[2] - dx).toBeLessThanOrEqual(pic.w - 30);
    }
    expect(shifted(pic, 700, 0, [0, 0, 0, 0])).toBeNull();
  });
  it('moves the tiles so that none is overwritten before it was read', () => {
    const w = 40, h = 30;
    for (const [dx, dy] of [[7, 0], [-7, 3], [5, -4], [-6, -6]]) {
      const px = Array.from({ length: w * h }, (_, i) => i), want = [...px];
      const have: Box = [Math.max(0, dx), Math.max(0, dy), Math.min(w, w + dx), Math.min(h, h + dy)];
      for (let y = have[1]; y < have[3]; y++) for (let x = have[0]; x < have[2]; x++) want[y * w + x] = (y - dy) * w + x - dx;
      for (const b of moveOrder(have, dx, dy, 11, 9)) {
        const tile: number[] = [];
        for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) tile.push(px[(y - dy) * w + x - dx]);
        let i = 0;
        for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) px[y * w + x] = tile[i++];
      }
      expect(px).toEqual(want);
    }
  });
});
