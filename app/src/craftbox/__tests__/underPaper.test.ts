/** Cord and wool under paper that was glued on over them are pressed flat there (craftbox/underPaper.ts, CraftLayer.underV), and only on cards that have the mark. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { CraftLayer, Project } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import type { RenderInput } from '../../render/contracts';
import { fromScene3D } from '../../raytrace/fromScene3d';
import { LIFE } from '../../raytrace/shape/life';
import { buildScene3D, type Scene3D } from '../../three/scene3d';
import { createCraftLayer, craftSpec } from '../model';
import { yarnLines } from '../sprites';
import { paperOver, pressedLines, PRESSED } from '../underPaper';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 100, MM = DPI / 25.4, W = 80, H = 60;
type How = { yarn?: 'cord' | 'wool'; marked?: boolean; paper?: 'over' | 'under' | 'pads' | 'none' | 'alone'; crossing?: boolean };
/** A strand straight across the card at 30 mm, and a square of paper of 30 mm in its middle. */
function card({ yarn = 'cord', marked = true, paper = 'over', crossing = false }: How = {}): Project {
  const made = createProject({ dpi: DPI }), p: Project = { ...made, id: 'pressed', pieceDefaults: { ...made.pieceDefaults, skill: 1 }, canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  const line = crossing ? Array.from({ length: 61 }, (_, k): [number, number] => { const a = 2 * Math.PI * (1.5 * (k / 60) - 0.25); return [(40 + 50 * (k / 60 - 0.5) + 9 * Math.cos(a)) * MM - 40 * MM, 9 * Math.sin(a) * MM]; }) : Array.from({ length: 33 }, (_, k): [number, number] => [(k * 2 - 32) * MM, 0]);
  const l: CraftLayer = { ...createCraftLayer('yarn', 40 * MM, 30 * MM, { yarn, sizeMm: 3, color: '#b3262c', seed: 5, path: line }), id: 'strand' };
  if (!marked) delete l.underV;
  const s = createShapeLayer(p, 'rect', '#f4efe2'), sheet = { ...s, id: 'sheet', seed: 3, width: 30 * MM, height: 30 * MM, transform: { ...s.transform, x: 40 * MM, y: 30 * MM, rotation: 0 }, ...(paper === 'pads' ? { elevationMm: 2, look: { ...s.look, glue: { ...s.look?.glue, type: 'foam-pads' as const } } } : {}) } as typeof s;
  p.layers = paper === 'none' ? [l] : paper === 'alone' ? [sheet] : paper === 'under' ? [sheet, l] : [l, sheet];
  return p;
}
/** The highest the mesh of a thing stands near a spot, mm over the card. */
function top(s: Scene3D, id: string, x: number, y: number, r = 1): number {
  const mesh = id === 'strand' ? s.solids.find((q) => q.id === 'strand#body')!.mesh : s.sheets.find((q) => q.layerId === id)!.mesh;
  let z = -Infinity;
  for (let i = 0; i < mesh.position.length; i += 3) if (Math.hypot(mesh.position[i] - x, mesh.position[i + 1] + y) < r) z = Math.max(z, mesh.position[i + 2]);
  return z - s.sheets[0].material.thicknessMm;
}
const shown = async (h: How): Promise<Scene3D> => buildScene3D(await build(card(h)), {});

describe('a strand under paper', () => {
  for (const yarn of ['cord', 'wool'] as const) it(`${yarn}: is lower there, the paper over it too, and beside the paper it is as high as it was`, async () => {
    const now = await shown({ yarn }), was = await shown({ yarn, marked: false }), bare = await shown({ paper: 'alone' }), { low } = PRESSED[yarn];
    expect(top(was, 'strand', 40, 30)).toBeGreaterThan(2.2);
    const share = top(now, 'strand', 40, 30) / top(was, 'strand', 40, 30);
    // (the card itself is a little uneven, and that stays)
    expect(share).toBeGreaterThan(low - 0.02); expect(share).toBeLessThan(low + 0.12);
    expect(top(was, 'sheet', 40, 30) - top(now, 'sheet', 40, 30)).toBeGreaterThan(0.8);
    // (the paper lies on it, not in it)
    expect(top(now, 'sheet', 40, 30)).toBeGreaterThan(top(now, 'strand', 40, 30));
    // (and it comes down to the card beside it: a ridge, not a roof from edge to edge)
    const over = (q: Scene3D, y: number): number => top(q, 'sheet', 40, y, 0.7) - top(bare, 'sheet', 40, y, 0.7);
    expect(over(now, 37)).toBeLessThan(0.05);
    expect(over(now, 34) / over(was, 34)).toBeLessThan(0.5);
    for (const x of [14, 66]) expect(top(now, 'strand', x, 30)).toBeCloseTo(top(was, 'strand', x, 30), 6);
    // (stiff: it goes down over some mm, without a step)
    let most = 0;
    for (let x = 20; x < 32; x += 1) most = Math.max(most, Math.abs(top(now, 'strand', x + 1, 30, 0.8) - top(now, 'strand', x, 30, 0.8)));
    expect(most).toBeLessThan(0.7);
  }, 60_000);

  it('a part that goes over another is lower as well', async () => {
    const now = await shown({ crossing: true }), was = await shown({ crossing: true, marked: false });
    let a = 0, b = 0;
    for (let x = 30; x <= 50; x++) for (let y = 20; y <= 40; y++) { a = Math.max(a, top(now, 'strand', x, y)); b = Math.max(b, top(was, 'strand', x, y)); }
    expect(b).toBeGreaterThan(3.5);
    expect(a / b).toBeLessThan(0.65);
  }, 60_000);

  it('paper under it, paper on foam pads and no paper leave it as it was, to the last bit', async () => {
    for (const paper of ['under', 'pads', 'none'] as const) {
      const [now, was] = [await shown({ paper }), await shown({ paper, marked: false })].map((s) => s.solids.find((q) => q.id === 'strand#body')!.mesh.position);
      expect(now.length, paper).toBe(was.length);
      expect(now.every((v, k) => v === was[k]), paper).toBe(true);
    }
  }, 60_000);

  it('in a photo its strands lie lower and broader there', async () => {
    const input = await build(card()), rl = input.layers.find((q) => q.layer.id === 'strand')!, l = rl.layer as CraftLayer, over = paperOver(input.layers, rl, MM)!;
    const lines = yarnLines(craftSpec(input.project, l, 1), MM), [q] = pressedLines(lines, l, over, (x, y) => [x + 40, -y - 30]), mid = Math.round(q.pts.length / 2);
    // (a little lower still than in 3D paper: its plies stand higher than the relief the paper lies on)
    expect(q.rest!.low[mid] / lines[0].rest!.low[mid]).toBeCloseTo(0.88 * PRESSED.cord.low, 6);
    expect(q.rest!.wide[mid]).toBeCloseTo(PRESSED.cord.wide * lines[0].rest!.wide[mid], 6);
    expect(q.rest!.low[6]).toBe(lines[0].rest!.low[6]);
    expect(paperOver(input.layers, { ...rl, layer: { ...l, underV: undefined } } as typeof rl, MM)).toBeNull();
  }, 60_000);
});

it('in a photo no ply of it comes through the paper, and the paper comes down beside it', async () => {
  for (const yarn of ['cord', 'wool'] as const) {
    const p = card({ yarn }), sheet = p.layers[1] as ReturnType<typeof createShapeLayer>;
    sheet.look = { ...sheet.look, paper: { ...sheet.look?.paper, type: 'tissue' } } as typeof sheet.look;
    const input = await build(p), rl = input.layers[0], l = rl.layer as CraftLayer, m = rl.layerMatrix, scene = buildScene3D(input, { photo: LIFE }), by = rl.built!.buildScale;
    const to = (x: number, y: number): [number, number] => [(m[0] * x + m[3] * y) * by + m[6] / MM, (m[1] * x + m[4] * y) * by + m[7] / MM];
    const lines = pressedLines(yarnLines(craftSpec(p, l, by), MM * by), l, paperOver(input.layers, rl, MM)!, (x, y) => { const [X, Y] = to(x, y); return [X, -Y]; });
    const rt = fromScene3D(scene, { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: W, height: H }, yarn: new Map([['strand', { lines: () => lines, look: { sizeMm: 3, soft: yarn === 'wool', seed: l.seed, v: 2, ...(yarn === 'cord' ? { cotton: true as const } : {}) }, to }]]) });
    const wide = (q: (typeof rt.meshes)[number]): [number, number] => { let a = Infinity, b = -Infinity; for (let k = 0; k < q.positions.length; k += 3) { a = Math.min(a, q.positions[k]); b = Math.max(b, q.positions[k]); } return [a, b]; };
    const paper = rt.meshes.find((q) => { const [a, b] = wide(q); return a > 24 && a < 26 && b > 54 && b < 56; })!, rope = rt.meshes.slice(rt.meshes.indexOf(paper) + 1).find((q) => { const [a, b] = wide(q); return a < 12 && b > 68; })!;
    // (the lowest face of the paper over a spot; y down here)
    const { positions: P, indices: I } = paper, cells = new Map<string, number[]>();
    for (let k = 0; k < I.length; k += 3) { const v = [I[k], I[k + 1], I[k + 2]], xs = v.map((q) => P[3 * q]), ys = v.map((q) => P[3 * q + 1]); for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) { const c = cells.get(`${x},${y}`); if (c) c.push(k); else cells.set(`${x},${y}`, [k]); } }
    const over = (x: number, y: number): number => {
      for (const k of cells.get(`${Math.floor(x)},${Math.floor(y)}`) ?? []) {
        const [A, B, C] = [I[k], I[k + 1], I[k + 2]].map((v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
        const u = ((B[0] - x) * (C[1] - y) - (C[0] - x) * (B[1] - y)) / d, v = ((C[0] - x) * (A[1] - y) - (A[0] - x) * (C[1] - y)) / d;
        if (u >= 0 && v >= 0 && u + v <= 1) return u * A[2] + v * B[2] + (1 - u - v) * C[2];
      }
      return NaN;
    };
    let through = -Infinity, seen = 0;
    for (let k = 0; k < rope.positions.length; k += 3) { const z = over(rope.positions[k], rope.positions[k + 1]); if (Number.isFinite(z)) (seen++, through = Math.max(through, rope.positions[k + 2] - z)); }
    expect(seen).toBeGreaterThan(1000);
    expect(through, yarn).toBeLessThan(0.02);
    expect(over(40, 38.5), yarn).toBeLessThan(over(40, 30) - 0.5);
  }
}, 60_000);

it('only new cord and wool have the mark, and only with the one it belongs to', () => {
  expect((['cord', 'wool', 'pipe', 'tinsel'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).underV)).toEqual([1, 1, undefined, undefined]);
  const p = card(), l = p.layers[0] as CraftLayer;
  p.layers = [l, { ...l, id: 'b', cordSim: undefined }, { ...l, id: 'c', underV: 2 as unknown as 1 }];
  expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((q) => (q as CraftLayer).underV)).toEqual([1, undefined, undefined]);
});
