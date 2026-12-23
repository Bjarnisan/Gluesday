/** Windows in a photo: a hole goes through the card and through what lies below it, not through what lies on top, and only in a photo. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Layer, ShapeLayer } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D, type Sheet3D } from '../../three/scene3d';
import { setSeededRandom } from '../../util/random';
import { heightsOf } from '../shape/film';
import { holeOf } from '../shape/holes';
import { LIFE } from '../shape/life';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** A square of paper, a round window half over it, and a small square on top of all. */
async function input(tissue: string | null | undefined): Promise<{ input: RenderInput; mm: (x: number, y: number) => [number, number]; size: number }> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  p.id = 'windows';
  const { widthPx: W, heightPx: H } = p.canvas;
  const add = (id: string, shape: 'rect' | 'circle', x: number, size: number, window?: ShapeLayer['window']): Layer => {
    const l = createShapeLayer(p, shape, '#c03028') as ShapeLayer;
    return { ...l, id, seed: 7, width: size * W, height: size * W, transform: { ...l.transform, x: x * W, y: 0.4 * H, scale: 1, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, skill: 1 } }, ...(window ? { window } : {}) };
  };
  p.layers = [add('below', 'rect', 0.35, 0.3), ...(tissue === undefined ? [] : [add('hole', 'circle', 0.5, 0.3, { v: 1, tissue })]), add('above', 'rect', 0.5, 0.06)];
  setSeededRandom(null);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return { input: E.engine.renderInput(p), mm: (x, y) => [(x * W * 25.4) / 100, (-y * H * 25.4) / 100], size: (W * 25.4) / 100 };
}
/** A round window (0.3 of the card's width) with something across it: tape under it in the list or over it, or a square behind the card. */
async function across(what: 'tape below' | 'tape above' | 'behind', tissue: string | null = null): Promise<{ input: RenderInput; cx: number; y: number; r: number; id: string }> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  p.id = 'across';
  const { widthPx: W, heightPx: H } = p.canvas, s = createShapeLayer(p, 'circle', '#ffffff') as ShapeLayer;
  const hole: Layer = { ...s, id: 'hole', seed: 7, width: 0.3 * W, height: 0.3 * W, transform: { ...s.transform, x: 0.5 * W, y: 0.4 * H, scale: 1, rotation: 0 }, window: { v: 1, tissue } };
  const tape: Layer = { ...createTapeLayer(p, 0.5 * W, 0.4 * H), id: 'tape', seed: 8, tape: 'masking', lengthMm: (0.5 * W * 25.4) / 100, widthMm: 12 };
  const back: Layer = { ...(createShapeLayer(p, 'rect', '#1f7a3a') as ShapeLayer), id: 'back', seed: 9, width: 0.2 * W, height: 0.2 * W, transform: { ...s.transform, x: 0.5 * W, y: 0.4 * H, scale: 1, rotation: 0 }, behind: true };
  p.layers = what === 'tape below' ? [tape, hole] : what === 'tape above' ? [hole, tape] : [hole, back];
  setSeededRandom(null);
  for (const l of p.layers) if (l.kind !== 'tape') await E.engine.builder.ensure(p, l);
  return { input: E.engine.renderInput(p), cx: (0.5 * W * 25.4) / 100, y: (-0.4 * H * 25.4) / 100, r: (0.15 * W * 25.4) / 100, id: what === 'behind' ? 'behind/back' : 'tape' };
}
/** How high the back of the card is at (x, y): it lies bowed by some millimetres. */
const backOf = (i: RenderInput, sc: Scene3D, x: number, y: number): number => Math.max(0, LIFE.bow(i.project, sc.widthMm, sc.heightMm).z(x, y));
const photo = (i: RenderInput): Scene3D => new SceneBuilder().build(i, { photo: LIFE });
const topOf = (sc: Scene3D, s: Sheet3D): ((x: number, y: number) => number) => {
  const g = s.mesh.groups[0];
  return heightsOf({ positions: s.mesh.position, indices: s.mesh.index.subarray(g.start, g.start + g.count) }, [0, -sc.heightMm, sc.widthMm, 0], 0.2);
};
const sheet = (sc: Scene3D, id: string): Sheet3D => sc.sheets.find((s) => s.id.startsWith(id))!;

describe('a window in a photo', { timeout: 90000 }, () => {
  it('goes through the card and the pieces below it, and leaves what lies on top', async () => {
    const { input: i, mm, size } = await input(null), sc = photo(i);
    const card = topOf(sc, sc.sheets[0]), below = topOf(sc, sheet(sc, 'below')), above = topOf(sc, sheet(sc, 'above'));
    const [cx, y] = mm(0.5, 0.4), r = 0.15 * size, there = (v: number): boolean => v === v;
    // in the hole: no card, no paper; outside it both
    for (const dx of [-0.8 * r, 0, 0.8 * r]) expect(there(card(cx + dx, y))).toBe(false);
    for (const dx of [-1.2 * r, 1.2 * r]) expect(there(card(cx + dx, y))).toBe(true);
    expect(there(below(cx - 0.8 * r, y))).toBe(false);
    expect(there(below(cx - 1.2 * r, y))).toBe(true);
    // the corner of the piece that the hole spared
    expect(there(below(cx - 0.05 * size, y + 0.14 * size))).toBe(true);
    expect(there(above(cx, y))).toBe(true);
    expect(sc.table).toBe(true);
    expect(sc.sheets.some((s) => s.id.includes('#tissue'))).toBe(false);
    // the cut has a wall: there is more of it than round the card alone
    const wall = (s: Sheet3D): number => s.mesh.groups[2].count;
    expect(wall(sc.sheets[0])).toBeGreaterThan(wall(photo((await input(undefined)).input).sheets[0]));
  });

  it('shows the tissue behind it, below the face of the card', async () => {
    const { input: i, mm, size } = await input('#f3c34a'), sc = photo(i), s = sheet(sc, 'hole#tissue'), top = topOf(sc, s);
    const [cx, y] = mm(0.5, 0.4), r = 0.15 * size;
    for (const [dx, dy] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) {
      const z = top(cx + dx * r, y + dy * r);
      expect(z).toBeGreaterThan(0);
      expect(z).toBeLessThan(sc.sheets[0].mesh.position.reduce((m, v, k) => (k % 3 === 2 ? Math.max(m, v) : m), 0));
    }
    // (a scrap, not a sheet)
    expect(top(cx + 2 * r, y)).toBeNaN();
    expect(s.material.paper.id).toBe('tissue');
    expect(photo(i).sheets.map((q) => q.meshVersion)).toEqual(sc.sheets.map((q) => q.meshVersion));
  });

  it('cuts tape that lies under it, and tape stuck over it spans it', async () => {
    for (const what of ['tape below', 'tape above'] as const) {
      const { input: i, cx, y, r, id } = await across(what), sc = photo(i), top = topOf(sc, sheet(sc, id));
      for (const dx of [-0.8 * r, 0, 0.8 * r]) expect(top(cx + dx, y) > 0).toBe(what === 'tape above');
      for (const dx of [-1.25 * r, 1.25 * r]) expect(top(cx + dx, y)).toBeGreaterThan(0);
      // (stretched over the hole it does not hang down to the table)
      if (what === 'tape above') expect(top(cx, y) - backOf(i, sc, cx, y)).toBeGreaterThan(0.8 * sc.cardThicknessMm);
    }
  });

  it('shows what is glued behind the card, under its face and under the tissue', async () => {
    for (const tissue of [null, '#f3c34a']) {
      const { input: i, cx, y, r, id } = await across('behind', tissue), sc = photo(i), s = sheet(sc, id), top = topOf(sc, s);
      const up = top(cx, y) - backOf(i, sc, cx, y);
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThan(0.6 * sc.cardThicknessMm);
      expect(top(cx + 0.9 * r, y)).toBeNaN(); // (smaller than the hole: beside it one looks past it)
      expect(s.piece).toBeTruthy();
      if (tissue) expect(topOf(sc, sheet(sc, 'hole#tissue'))(cx, y)).toBeGreaterThan(top(cx, y));
      expect(photo(i).version).toBe(sc.version);
      expect(new SceneBuilder().build(i).sheets.some((q) => q.id === s.id)).toBe(false);
    }
  });

  it('changes nothing in the live scene, which has its windows painted on', async () => {
    const a = new SceneBuilder().build((await input(undefined)).input), b = new SceneBuilder().build((await input('#f3c34a')).input);
    expect(b.sheets.map((s) => s.id)).toEqual(a.sheets.map((s) => s.id));
    a.sheets.forEach((s, k) => expect(b.sheets[k].mesh.position).toEqual(s.mesh.position));
  });

  it('knows how far it is to a hole, and drops what stood free in it', () => {
    const box = (a: number, b: number): [number, number][] => [[a, -a], [b, -a], [b, -b], [a, -b]];
    const h = holeOf({ id: 'h', at: 1, tissue: null, seed: 1, rings: [box(10, 30), box(15, 25)] }, createProject({ dpi: 100 }));
    expect(h.rings).toHaveLength(1);
    expect(h.outside(20, -20)).toBeLessThan(-9);
    expect(h.outside(33, -20)).toBeCloseTo(3, 0);
    expect(h.cut([box(40, 50)])).toBeNull();
    expect(h.cut([box(0, 50)])).toHaveLength(2);
    // (over an edge: one new outline; the whole piece in the hole: nothing left)
    expect(h.cut([box(0, 20)])).toHaveLength(1);
    expect(h.cut([box(12, 28)])).toHaveLength(0);
  });
});
