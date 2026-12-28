import { describe, expect, it } from 'vitest';
import type { PeelMark } from '../../model/types';
import type { RenderLayer } from '../contracts';
import { changedBoxes, drawnAnew, groundCarries, layerBoxes, layerSlants, moveOrder, patchRects, rowAlong, shifted, touches, unsteadyBoxes, PATCH_BUCKET, type Box, type FarLook, type Held, type Setting, type Slant } from '../influence';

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
    // (and says which of them lie on something else now: the piece and the strip over it, not the strip beside it)
    const anew = new Set<number>(), u = rl('u', { kind: 'tape' });
    changedBoxes(held([a, t, u], [at(0), long, far]), held([rl('a'), t, u], [at(0), long, far]), 4, anew);
    expect([...anew].sort()).toEqual([0, 1]);
  });
  describe('things that come later', () => {
    const g = rl('g', { kind: 'glue', glue: 'hot-glue' }), g2 = rl('g2', { kind: 'glue', glue: 'hot-glue' }), w = rl('w', { kind: 'glue', glue: 'pva' });
    const on = rl('on'), layers = [a, g, g2, w, b, on], boxes = [at(0), at(2), at(4), at(6), [210, 10, 240, 40] as Box, [205, 0, 400, 50] as Box];
    const hot = (o: Partial<NonNullable<Held['hot']>> = {}) => ({ came: 3, letGo: 0, anew: 0, turns: new Map([['g', 0], ['g2', 0]]), ...o });
    const card = (more: Partial<Held> = {}): Held => ({ ...held(layers, boxes), hot: hot(), ...more });
    const waits = (id: string, come = false) => new Map([[id, { come }]]);

    it('leaves a layer that waits alone until what it waits for has come: it would look the same', () => {
      expect(changedBoxes(card({ lacking: waits('w') }), card(), 4)).toEqual([]);
      expect(changedBoxes(card({ lacking: waits('w', true) }), card(), 4)).toEqual([at(6), at(6)]);
      expect(changedBoxes(card({ lacking: waits('g') }), card({ hot: hot({ came: 4 }) }), 4)).toEqual([at(2), at(2)]);
    });
    it('draws nothing again when a shape comes that no layer of the picture waited for', () => {
      expect(changedBoxes(card(), card({ hot: hot({ came: 9 }) }), 4)).toEqual([]);
    });
    it('draws a strand that has another shape in its own box, without the pieces on it; one that has moved, with them', () => {
      expect(changedBoxes(card(), card({ hot: hot({ turns: new Map([['g', 1], ['g2', 0]]) }) }), 4)).toEqual([at(2), at(2)]);
      const moved = [a, rl('g', { kind: 'glue', glue: 'hot-glue' }), g2, w, b, on];
      expect(changedBoxes(card(), card({ layers: moved, hot: hot({ turns: new Map([['g', 1], ['g2', 0]]) }) }), 4)).toContainEqual(boxes[5]);
    });
    it('asks which strands were held back only when a hand has let go', () => {
      const held = () => ['g2'];
      expect([...drawnAnew(card(), card(), held)]).toEqual([]);
      expect([...drawnAnew(card(), card({ hot: hot({ letGo: 1 }) }), held)]).toEqual(['g2']);
    });
    it('draws all hot glue again when its program has come', () => {
      expect([...drawnAnew(card(), card({ hot: hot({ anew: 1 }) }))]).toEqual(['g', 'g2']);
    });
    it('draws the old place of a layer that waited and was taken off', () => {
      const off = { ...held([a, g, g2, b, on], [boxes[0], boxes[1], boxes[2], boxes[4], boxes[5]]), hot: hot() };
      expect(changedBoxes(card({ lacking: waits('w') }), off, 4)).toEqual([at(6)]);
    });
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
      for (const { puts: [put], draw } of r!) {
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
    expect(r[0].puts[0][2]).toBe(220);
    expect(r[0].draw[3]).toBeLessThan(900);
  });
});

describe('touches', () => {
  it('finds every place two rectangles have in common, and none for a strip that passes by a corner', () => {
    let s = 5;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let apart = 0;
    for (let n = 0; n < 500; n++) {
      const a = 6.3 * rnd(), c = Math.cos(a), d = Math.sin(a), hw = 10 + 60 * rnd(), hh = 5 + 20 * rnd(), cx = 100 * rnd(), cy = 100 * rnd();
      const q: Slant = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [cx + x * c - y * d, cy + x * d + y * c]);
      const x = 100 * rnd(), y = 100 * rnd(), b: Box = [x, y, x + 5 + 40 * rnd(), y + 5 + 40 * rnd()];
      let both = false;
      for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
        const u = b[0] + ((b[2] - b[0]) * i) / 40 - cx, v = b[1] + ((b[3] - b[1]) * j) / 40 - cy;
        if (Math.abs(u * c + v * d) <= hw && Math.abs(v * c - u * d) <= hh) both = true;
      }
      if (both) expect(touches(b, [q])).toBe(true);
      else if (!touches(b, [q])) apart++;
    }
    expect(apart).toBeGreaterThan(50);
    const slant: Slant = [[0, 90], [90, 0], [100, 10], [10, 100]];
    expect(touches([0, 0, 30, 30], [slant])).toBe(false);
    expect(touches([0, 0, 60, 60], [slant])).toBe(true);
  });
});

describe('unsteadyBoxes', () => {
  it('is where clear tape and another strip cross', () => {
    const l = (tape: string) => ({ layer: { id: tape, kind: 'tape', tape } }) as unknown as RenderLayer;
    const strip: Slant = [[0, 380], [380, 0], [400, 20], [20, 400]], over: Slant = [[0, 100], [400, 100], [400, 120], [0, 120]];
    const held = (a: string, b: string, q = over): Held => ({ base: [], peels: undefined, layers: [l(a), l(b)], boxes: [[0, 0, 400, 400], [q[0][0], q[0][1], q[2][0], q[2][1]]], solids: [], slants: [[strip], [q]] });
    const got = unsteadyBoxes(held('masking', 'clear'));
    expect(got.length).toBeGreaterThan(0);
    // (they cross at about 290, 110)
    expect(got.some((b) => b[0] <= 290 && b[2] >= 290 && b[1] <= 110 && b[3] >= 110)).toBe(true);
    expect(unsteadyBoxes(held('clear', 'washi')).length).toBeGreaterThan(0);
    expect(unsteadyBoxes(held('masking', 'washi'))).toEqual([]);
    expect(unsteadyBoxes(held('clear', 'clear', [[0, 100], [100, 100], [100, 120], [0, 120]]))).toEqual([]);
  });
  it('is where glitter lies whose glints hang on the last bit of a place', () => {
    const g = (id: string) => ({ layer: { id, kind: 'glitter' } }) as unknown as RenderLayer;
    const h: Held = { base: [], peels: undefined, layers: [g('a'), g('b')], boxes: [[0, 0, 50, 50], [100, 0, 150, 50]], solids: [] };
    expect(unsteadyBoxes(h)).toEqual([]);
    expect(unsteadyBoxes({ ...h, unsure: new Set(['b']) })).toEqual([[100, 0, 150, 50]]);
  });
  it('is where tape touches hot glue, and nowhere else', () => {
    const l = (kind: string, glue?: string) => ({ layer: { id: kind + glue, kind, glue } }) as unknown as RenderLayer;
    const strip: Slant = [[0, 380], [380, 0], [400, 20], [20, 400]];
    const held = (glue: string, at: Box): Held => ({ base: [], peels: undefined, layers: [l('glue', glue), l('tape')], boxes: [at, [0, 0, 400, 400]], solids: [], slants: [undefined, [strip]] });
    expect(unsteadyBoxes(held('hot-glue', [150, 150, 250, 250]))).toEqual([[150, 150, 250, 250]]);
    expect(unsteadyBoxes(held('pva', [150, 150, 250, 250]))).toEqual([]);
    expect(unsteadyBoxes(held('hot-glue', [0, 0, 100, 100]))).toEqual([]);
  });
});

describe('rowAlong', () => {
  it('covers the whole strip, and far less than the box round it', () => {
    let s = 7;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let n = 0; n < 200; n++) {
      const a = 6.3 * rnd(), c = Math.cos(a), d = Math.sin(a), hw = 20 + 300 * rnd(), hh = 10 + 60 * rnd(), q: Slant = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [x * c - y * d, x * d + y * c]);
      const row = rowAlong(q);
      for (let i = 0; i <= 30; i++) for (let j = 0; j <= 10; j++) {
        const x = -hw + (2 * hw * i) / 30, y = -hh + (2 * hh * j) / 10, u = x * c - y * d, v = x * d + y * c;
        expect(row.some((b) => u >= b[0] - 1e-6 && u <= b[2] + 1e-6 && v >= b[1] - 1e-6 && v <= b[3] + 1e-6)).toBe(true);
      }
    }
    const strip: Slant = [[0, 380], [380, 0], [400, 20], [20, 400]], row = rowAlong(strip);
    expect(row.length).toBeGreaterThan(4);
    expect(row.reduce((n, b) => n + area(b), 0)).toBeLessThan(0.35 * 160000);
  });
  it('a strip that lies in the corner of the box round another one is not pulled in', () => {
    const pic = { w: 2368, h: 1536 }, one = { scale: 1, dx: 0, dy: 0 }, strip: Slant = [[100, 1000], [1000, 100], [1040, 140], [140, 1040]], other: Slant = [[60, 60], [400, 60], [400, 100], [60, 100]];
    const box = (q: Slant): Box => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
    const far: Slant = [[150, 150], [150, 190], [-900, 190], [-900, 150]];
    const r = patchRects(rowAlong(strip), one, pic, 10, 1, [], [box(strip), box(other), box(far)], [[strip], [other], [far]])!;
    expect(r).toHaveLength(1);
    expect(r[0].draw[1]).toBe(64);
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

describe('glitter and yarn', () => {
  const lamp = { n: 1, pos: Float32Array.from([-1, -1, 1, 0]), par: Float32Array.from([0.1, 0, 0, 0]) };
  const set = (o: Partial<Setting> = {}): Setting => ({ pxPerMm: 10, cardThickMm: 0.3, shadowSoftness: 0.5, shadow: lamp as unknown as Setting['shadow'], liftMm: () => 0, skill: 0.5, ...o });
  const glitter = (m?: number[]): RenderLayer => ({ ...rl('gl', { kind: 'glitter' }), built: null, layer: { id: 'gl', kind: 'glitter', ...(m ? { follow: { glue: ['w'], m } } : {}) } }) as unknown as RenderLayer;
  it('glitter reaches as far as its flakes lie, wherever its glue was taken; unknown is everywhere', () => {
    const flakes = () => [[1, 2, 5, 4], [20, 20, 22, 21]] as const;
    expect(layerBoxes([glitter()], set())[0][0]).toBeLessThan(-1e8);
    expect(layerBoxes([glitter()], set({ flakes: () => null }))[0][0]).toBeLessThan(-1e8);
    expect(layerBoxes([glitter()], set({ flakes }))).toEqual([[10, 20, 220, 210]]);
    expect(layerBoxes([glitter([0, 1, -1, 0, 500, 100])], set({ flakes }))).toEqual([[290, 110, 480, 320]]);
    expect(layerSlants([glitter()], set({ flakes }))[0]).toHaveLength(2);
    // (moved: its old places and its new ones, and not the card between them)
    const h = (l: RenderLayer): Held => ({ ...held([l], layerBoxes([l], set({ flakes }))), solids: [[Infinity, Infinity, -Infinity, -Infinity]], slants: layerSlants([l], set({ flakes })) });
    expect(changedBoxes(h(glitter()), h(glitter([1, 0, 0, 1, 1000, 0])), 10)).toEqual([[10, 20, 50, 40], [200, 200, 220, 210], [1010, 20, 1050, 40], [1200, 200, 1220, 210]]);
  });
  it('yarn is drawn again only near the place where the ground under it changed; a button as a whole', () => {
    const craft = (id: string, drape: boolean) => ({ ...rl(id), layer: { id, kind: 'craft', craft: 'yarn', sizeMm: 3, transform: { scale: 1 } }, built: { pieces: [], craft: { drape } } }) as unknown as RenderLayer;
    const yarn = craft('y', true), button = craft('k', false), long: Box = [20, 0, 4020, 60], a = rl('a'), a2 = rl('a');
    const card = (p: RenderLayer, c: RenderLayer): Held => ({ ...held([p, c], [at(0), long]), carries: groundCarries([p, c], [at(0), long], set()) });
    const near = changedBoxes(card(a, yarn), card(a2, yarn), 10)!;
    expect(near.some((q) => q[2] >= 50 && q[2] < 1000)).toBe(true);
    expect(near).not.toContainEqual(long);
    expect(changedBoxes(card(a, button), card(a2, button), 10)).toContainEqual(long);
    // 7.2 mm high, rays 1 aside per mm up towards the lamp, its cone and 1 mm more; the cone alone on the side away from it
    const sides = groundCarries([yarn], [long], set())[0]!;
    expect(Math.max(...sides)).toBeCloseTo((7.2 * 1.65 + 1) * 10, 3);
    expect(Math.min(...sides)).toBeGreaterThanOrEqual((7.2 * 0.65 - 7.2 + 1) * 10);
  });
});

describe('what looks further than its neighbours', () => {
  const pic = { w: 2000, h: 1400 }, one = { scale: 1, dx: 0, dy: 0 }, put: Box = [900, 700, 1000, 760];
  const draw = (far: FarLook[]) => patchRects([put], one, pic, 0, 1, [], [], [], far)![0].draw;
  it('is in the part that is drawn', () => {
    const by = draw([{ box: [300, 100, 1500, 1300], by: [300, 200, 0, 0] }]);
    expect([by[0] <= 600, by[1] <= 500, by[2] >= 1000, by[3] >= 760]).toEqual([true, true, true, true]);
    // (and not to the side where it does not look)
    expect(by[2] - by[0]).toBeLessThanOrEqual(PATCH_BUCKET * 2);
    // (only as far as the thing itself goes)
    expect(draw([{ box: [890, 100, 1010, 1300], by: [300, 300, 300, 300] }])[2]).toBeLessThan(1300);
    const at = draw([{ box: [300, 100, 1500, 1300], at: [320, 120, 340, 140] }]);
    expect([at[0] <= 320, at[1] <= 120, at[2] >= 1000, at[3] >= 760]).toEqual([true, true, true, true]);
  });
  it('is left out where the thing is not drawn', () => {
    expect(draw([{ box: [1200, 100, 1500, 1300], by: [900, 900, 900, 900] }, { box: [0, 0, 300, 300], at: [100, 100, 120, 120] }])).toEqual(draw([]));
  });
  it('takes the edge of the picture for what lies beside it', () => {
    expect(draw([{ box: [800, -900, 1100, 1300], at: [900, -300, 950, -250] }])[1]).toBe(0);
  });
});
