/**
 * Glued pieces lie on what is under them spot by spot (Project.liesAs, lieDown.ts; engine/stacking.ts restsOn). The card the fault was seen on: a rainbow of six bands, each
 * lapping 1.5 mm over the one before. In a photo the sixth hung 2.8 mm over its card.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { GlueTypeId, Project, ShapeLayer } from '../../../model/types';
import { normalizeProject } from '../../../project/zip';
import { toNewestLook } from '../../../project/newestLook';
import { LIFE } from '../../../raytrace/shape/life';
import type { RenderInput } from '../../../render/contracts';
import { restsOn, type Footprint, type Placed } from '../../../engine/stacking';
import { heldUnder, pressedUnder, type Cover } from '../pressedUnder';
import { buildScene3D, SceneBuilder, type Scene3D } from '..';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const MM = 100 / 25.4, W = 148, H = 105, CX = 74, CY = 84, SHEET = 0.22;
type How = { dpi?: number; marked?: boolean; paper?: string; glue?: GlueTypeId; skill?: number; foam?: number };
function rainbow({ dpi = 100, marked = true, paper = 'construction', glue = 'pva', skill = 0.24, foam }: How = {}): Project {
  const MM = dpi / 25.4, made = createProject({ dpi }), p: Project = { ...made, id: 'rainbow', pieceDefaults: { ...made.pieceDefaults, skill }, canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  if (!marked) delete p.liesAs;
  p.layers = Array.from({ length: 6 }, (_, i) => {
    const R = 60 - 7 * i, r = 51.5 - 7 * i, arc = (q: number, way: 1 | -1): [number, number][] => Array.from({ length: 61 }, (_v, k) => { const a = (Math.PI * (way > 0 ? k : 60 - k)) / 60; return [-q * Math.cos(a) * MM, (R / 2 - q * Math.sin(a)) * MM]; });
    const s = createShapeLayer(p, 'polygon', '#c33') as ShapeLayer;
    return { ...s, id: `band${i + 1}`, seed: 11 + i, points: [...arc(R, 1), ...arc(r, -1)], width: 2 * R * MM, height: R * MM, transform: { ...s.transform, x: CX * MM, y: (CY - R / 2) * MM, rotation: 0 }, look: { ...s.look, cut: { ...s.look?.cut, skill }, paper: { ...s.look?.paper, type: paper }, glue: { ...s.look?.glue, type: i === foam ? 'foam-pads' : glue } } } as ShapeLayer;
  });
  return p;
}
/** The top of a mesh over a spot, y up. */
function topOf({ position: P, index: I }: { position: Float32Array; index: Uint32Array }): (x: number, y: number) => number {
  const cells = new Map<string, number[]>();
  for (let k = 0; k < I.length; k += 3) {
    const v = [I[k], I[k + 1], I[k + 2]], xs = v.map((q) => P[3 * q]), ys = v.map((q) => P[3 * q + 1]);
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) { const n = `${x},${y}`, c = cells.get(n); if (c) c.push(k); else cells.set(n, [k]); }
  }
  return (x, y) => {
    let z = NaN;
    for (const k of cells.get(`${Math.floor(x)},${Math.floor(y)}`) ?? []) {
      const [A, B, C] = [I[k], I[k + 1], I[k + 2]].map((q) => [P[3 * q], P[3 * q + 1], P[3 * q + 2]]), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]), u = ((B[0] - x) * (C[1] - y) - (C[0] - x) * (B[1] - y)) / d, v = ((C[0] - x) * (A[1] - y) - (A[0] - x) * (C[1] - y)) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) { const h = u * A[2] + v * B[2] + (1 - u - v) * C[2]; if (!(h <= z)) z = h; }
    }
    return z;
  };
}
/** How high a band stands over the card along its middle line (`at` 0) or so many mm further out: the middle one of some fifty spots, its own sheet included. */
function high(s: Scene3D, band: number, at = 0): number {
  const z = topOf(s.sheets.find((q) => q.layerId === `band${band}` && q.kind === 'paper' && !q.material.decal)!.mesh), card = topOf(s.sheets[0].mesh), q = 55.75 - 7 * (band - 1) + at, v: number[] = [];
  for (let k = 4; k < 57; k++) { const a = (Math.PI * k) / 60, x = CX - q * Math.cos(a), y = -(CY - q * Math.sin(a)), h = z(x, y) - card(x, y); if (h === h) v.push(h); }
  return v.sort((a, b) => a - b)[v.length >> 1];
}
const seen = (i: RenderInput, photo: boolean): Scene3D => buildScene3D(i, photo ? { photo: LIFE } : {});

describe('a rainbow of six bands that lap', () => {
  it.each([['a photo', true], ['3D paper', false]] as const)('in %s every band lies on the card beside its lap, the sixth like the second', async (_, photo) => {
    const s = seen(await build(rainbow()), photo);
    for (const band of [1, 2, 3, 4, 5, 6]) expect(high(s, band), `band ${band}`).toBeLessThan(SHEET + 0.62);
    expect(high(s, 6)).toBeLessThan(SHEET + 0.4);
    // (and it lies on the lap, not in it)
    for (const band of [2, 3, 4, 5, 6]) expect(high(s, band, 3.4), `lap of band ${band}`).toBeGreaterThan(high(s, band - 1, -3.6) + 0.5 * SHEET);
  }, 120_000);

  it('a card without the mark keeps them as they were: the sixth hangs more than 2 mm over it in a photo', async () => {
    expect(high(seen(await build(rainbow({ marked: false })), true), 6)).toBeGreaterThan(2);
  }, 120_000);

  it('tissue comes down sooner than card, and where one stands on foam it stays up', async () => {
    const past = async (h: How): Promise<number> => { const s = seen(await build(rainbow({ skill: 1, ...h })), false); return high(s, 6, 1.4) - high(s, 1, 1.4); };
    expect(await past({ paper: 'tissue' })).toBeLessThan((await past({ paper: 'cardstock' })) - 0.05);
    const s = seen(await build(rainbow({ foam: 5 })), true);
    expect(high(s, 6)).toBeGreaterThan(1.5);
    expect(high(s, 5)).toBeLessThan(SHEET + 0.6);
  }, 120_000);

  it.each([['a photo', true], ['3D paper', false]] as const)('in %s the rim of what lies under it shows as a step in the upper one, as high as that is thick', async (_, photo) => {
    const two = (marked: boolean): Project => {
      const p = rainbow({ marked, skill: 0.5 }), rect = (id: string, x: number, h: number, seed: number): ShapeLayer => { const s = createShapeLayer(p, 'rect', '#c33') as ShapeLayer; return { ...s, id, seed, width: 50 * MM, height: h * MM, transform: { ...s.transform, x: x * MM, y: 50 * MM, rotation: 0 }, look: { ...p.layers[0].look } } as ShapeLayer; };
      return { ...p, layers: [rect('under', 42, 46, 5), rect('over', 74, 60, 6)] };
    };
    // (the rim lies at 67 mm: how much it falls there within 3 mm, the middle one of some thirty lines across it)
    const falls = async (marked: boolean): Promise<number> => {
      const s = seen(await build(two(marked)), photo), z = topOf(s.sheets.find((q) => q.layerId === 'over' && q.kind === 'paper' && !q.material.decal)!.mesh), card = topOf(s.sheets[0].mesh), h = (x: number, y: number): number => z(x, -y) - card(x, -y), v: number[] = [];
      for (let y = 34; y < 66; y++) v.push(h(66.8, y) - h(69.8, y));
      return v.sort((a, b) => a - b)[v.length >> 1];
    };
    const now = await falls(true);
    expect(now).toBeGreaterThan(0.75 * SHEET);
    expect(now).toBeLessThan(2.5 * SHEET);
    if (photo) expect(await falls(false)).toBeLessThan(0.75 * now);
  }, 120_000);

  it('what lies under is pressed flat by what is glued over it: a loose corner is no pebble under the paper', async () => {
    // (thin paper, of which a corner or an edge stands up: the lower sheet of each pair from 5 to 31 mm, the upper from 21 to 47)
    const pair = (seed: number): Project => {
      const p = rainbow({ skill: 0.6, paper: 'printer', glue: 'glue-stick' }), rect = (id: string, x: number, h: number, n: number): ShapeLayer => { const s = createShapeLayer(p, 'rect', '#c33') as ShapeLayer; return { ...s, id, seed: n, width: 26 * MM, height: h * MM, transform: { ...s.transform, x: x * MM, y: 51 * MM, rotation: 0 }, look: { ...p.layers[0].look } } as ShapeLayer; };
      return { ...p, layers: [rect('under', 18, 52, seed), rect('over', 34, 74, seed + 1)] };
    };
    let stood = 0;
    for (const seed of [11, 15, 21, 33]) {
      const both = await build(pair(seed)), most = (i: RenderInput): number => { const s = seen(i, true), z = topOf(s.sheets.find((q) => q.layerId === 'under' && q.kind === 'paper' && !q.material.decal)!.mesh), card = topOf(s.sheets[0].mesh); let m = 0; for (let x = 23; x < 31; x += 0.5) for (let y = 26; y < 77; y += 0.5) { const h = z(x, -y) - card(x, -y); if (h > m) m = h; } return m; };
      // (the cover goes: then it stands up as it did)
      stood = Math.max(stood, most({ ...both, layers: both.layers.slice(0, 1) }));
      expect(most(both), `seed ${seed}`).toBeLessThan(0.1 + 0.35);
    }
    expect(stood).toBeGreaterThan(1);
  }, 120_000);

  it('a snippet that hangs at the cut below is no tent pole: the orange band has no hollow like a burn mark', async () => {
    // (at the edge of the red one, by 85, 34, hangs a bit of paper that stood 1.3 mm high)
    const i = await build(rainbow({ dpi: 200 })), steep = (q: RenderInput): number => {
      const z = topOf(seen(q, true).sheets.find((g) => g.layerId === 'band2' && g.kind === 'paper' && !g.material.decal)!.mesh); let m = 0;
      for (let x = 86; x < 97; x += 0.4) for (let y = 32; y < 41; y += 0.4) { const g = Math.hypot(z(x + 0.4, -y) - z(x - 0.4, -y), z(x, 0.4 - y) - z(x, -y - 0.4)) / 0.8; if (g > m) m = g; }
      return (Math.atan(m) * 180) / Math.PI;
    };
    expect(steep(i)).toBeLessThan(16);
  }, 120_000);

  it('bends one way at a time: no soft round hollows, which paper would have to stretch for', async () => {
    // (the root of the Gaussian curvature, 1/mm, of each band's top over 3 mm: nothing for a sheet that only bends, however sharply; its worst twentieth)
    const s = seen(await build(rainbow({ dpi: 200 })), true), worst: number[] = [];
    for (const band of [2, 3, 4, 5, 6]) {
      const z = topOf(s.sheets.find((q) => q.layerId === `band${band}` && q.kind === 'paper' && !q.material.decal)!.mesh), d = 1.5, v: number[] = [];
      // (the mean of nine spots: not the grain of the mesh)
      const m = (x: number, y: number): number => { let a = 0; for (const i of [-0.7, 0, 0.7]) for (const j of [-0.7, 0, 0.7]) a += z(x + i, y + j); return a / 9; };
      for (let k = 6; k <= 174; k += 2) { const q = 55.75 - 7 * (band - 1), t = (Math.PI * k) / 180, x = CX - q * Math.cos(t), y = -(CY - q * Math.sin(t)), o = m(x, y), xx = (m(x + d, y) + m(x - d, y) - 2 * o) / d ** 2, yy = (m(x, y + d) + m(x, y - d) - 2 * o) / d ** 2, xy = (m(x + d, y + d) + m(x - d, y - d) - m(x + d, y - d) - m(x - d, y + d)) / (4 * d * d), g = Math.sqrt(Math.abs(xx * yy - xy * xy)); if (g === g) v.push(g); }
      worst.push(v.sort((p, q) => p - q)[Math.floor(0.95 * v.length)]);
    }
    // (before: 0.019 to 0.039, 0.029 in the mean)
    expect(worst.reduce((p, v) => p + v, 0) / worst.length, worst.map((v) => v.toFixed(4)).join(' ')).toBeLessThan(0.018);
    expect(Math.max(...worst)).toBeLessThan(0.025);
  }, 120_000);

  it('two cards made by turns on one builder each keep their own way', async () => {
    const at = [await build(rainbow()), await build({ ...rainbow({ marked: false }), id: 'older' })], one = new SceneBuilder(), works = at.map((i) => one.buildSteps(i, { photo: LIFE })), got: Scene3D[] = [];
    while (got.filter(Boolean).length < 2) works.forEach((w, n) => { if (got[n]) return; const r = w.next(); if (r.done) got[n] = r.value; });
    at.forEach((i, n) => { const alone = seen(i, true); got[n].sheets.forEach((q, k) => expect(q.mesh.position, `${n} ${q.layerId}`).toEqual(alone.sheets[k].mesh.position)); });
  }, 120_000);

  it('Standard counts the sheets at one spot and not all that hang together', async () => {
    const bases = async (h: How = {}): Promise<number[]> => (await build(rainbow(h))).layers.map((l) => l.baseHeightMm), now = await bases(), was = await bases({ marked: false });
    expect(was[5]).toBeGreaterThan(1.2);
    // (this hand's cut wanders, and a band may touch the one before the last as well: two sheets at most)
    for (const b of now) expect(b).toBeLessThan(2.01 * was[1]);
    expect(now[1]).toBeCloseTo(was[1], 6);
    // (what stands on foam is as high as the highest it touches, and carries the next one up)
    expect((await bases({ foam: 2 }))[3]).toBeGreaterThan(4 * was[1]);
  }, 120_000);
});

it('new cards have the mark, it is kept in the file, and an old card gets it by Update card', () => {
  const p = rainbow();
  expect(p.liesAs).toBe(1);
  expect(normalizeProject(JSON.parse(JSON.stringify(p))).liesAs).toBe(1);
  expect(normalizeProject(JSON.parse(JSON.stringify({ ...p, liesAs: 2 }))).liesAs).toBeUndefined();
  expect(toNewestLook(rainbow({ marked: false })).liesAs).toBe(1);
});

it('a layer rests on the sheets at one spot: laps in a row are one sheet high, a pile is as high as it is, and foam stays level', () => {
  const box = { x0: 0, y0: 0, x1: 1, y1: 1 }, put = (n: number, level = false, top = 0): Placed => ({ fp: [n] as unknown as Footprint[], box, top, adds: 1, level }), meets = (pairs: number[][]) => (a: Footprint[], b: Footprint[]): boolean => pairs.some(([p, q]) => (p === (a[0] as unknown as number) && q === (b[0] as unknown as number)) || (q === (a[0] as unknown as number) && p === (b[0] as unknown as number)));
  expect(restsOn([], meets([]))).toBe(0);
  expect(restsOn([put(5)], meets([]))).toBe(1);
  expect(restsOn([put(1), put(2), put(3)], meets([[1, 2], [2, 3], [1, 3]]))).toBe(3);
  expect(restsOn([put(1), put(2), put(3)], meets([[1, 2]]))).toBe(2);
  expect(restsOn([put(1, true, 4), put(2)], meets([[1, 2]]))).toBe(5);
});

it('only what was glued down flat later on presses a sheet down, and beside it the sheet rises gently', () => {
  const ring: [number, number][] = [[10, -30], [30, -30], [30, -10], [10, -10]], cover = (layer: number): Cover => ({ layer, piece: 0, box: { x0: 10, y0: -30, x1: 30, y1: -10 }, rings: [ring], poor: 0, seed: 1 }), box = { x0: 0, y0: -40, x1: 50, y1: 0 }, sheet: [number, number][][] = [[[0, -40], [50, -40], [50, 0], [0, 0]]], under: [number, number][][] = [[[0, -40], [50, -40], [50, -15], [0, -15]]];
  expect(pressedUnder([cover(1)], 2, 0, box, under, 0.3, 0.3)).toBeNull();
  expect(pressedUnder([cover(1)], 0, 0, { x0: 40, y0: -40, x1: 50, y1: 0 }, under, 0.3, 0.3)).toBeNull();
  // (wholly in the middle of a large sheet: it rides on its bow)
  expect(pressedUnder([cover(1)], 0, 0, box, sheet, 0.3, 0.3)).toBeNull();
  const p = pressedUnder([cover(1)], 0, 0, box, under, 0.3, 0.3)!, high = (x: number): number => heldUnder(p, x, -20, 2);
  expect(high(20)).toBeLessThan(0.05);
  expect(heldUnder(pressedUnder([cover(1)], 0, 0, box, under, 0.9, 0.2)!, 20, -20, 2)).toBeLessThan(0.2);
  for (let x = 30; x < 49; x++) { expect(high(x + 1)).toBeGreaterThanOrEqual(high(x)); expect(high(x + 1) - high(x)).toBeLessThan(0.3); }
  expect(high(49)).toBeGreaterThan(1.5);
});
