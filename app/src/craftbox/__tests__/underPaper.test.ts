/** Cord and wool under paper that was glued on over them are pressed flat there (craftbox/underPaper.ts, CraftLayer.underV), and only on cards that have the mark. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { CraftLayer, Project } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import type { RenderInput } from '../../render/contracts';
import { strandOf } from '../strandOf';
import { fromScene3D } from '../../raytrace/fromScene3d';
import { LIFE } from '../../raytrace/shape/life';
import { buildScene3D, type Scene3D } from '../../three/scene3d';
import { createCraftLayer, craftSpec } from '../model';
import { yarnLines } from '../sprites';
import { pressOf } from '../pressOver';
import { paperOver, pressedLines, PRESSED, SNUG } from '../underPaper';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 100, MM = DPI / 25.4, W = 80, H = 60;
type How = { yarn?: 'cord' | 'wool'; marked?: boolean; by?: 1 | 2; skill?: number; paper?: 'over' | 'under' | 'pads' | 'none' | 'alone'; crossing?: boolean };
/** A strand straight across the card at 30 mm, and a square of paper of 30 mm in its middle. */
function card({ yarn = 'cord', marked = true, by = 1, skill = 1, paper = 'over', crossing = false }: How = {}): Project {
  const made = createProject({ dpi: DPI }), p: Project = { ...made, id: 'pressed', pieceDefaults: { ...made.pieceDefaults, skill }, canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  const line = crossing ? Array.from({ length: 61 }, (_, k): [number, number] => { const a = 2 * Math.PI * (1.5 * (k / 60) - 0.25); return [(40 + 50 * (k / 60 - 0.5) + 9 * Math.cos(a)) * MM - 40 * MM, 9 * Math.sin(a) * MM]; }) : Array.from({ length: 33 }, (_, k): [number, number] => [(k * 2 - 32) * MM, 0]);
  const l: CraftLayer = { ...createCraftLayer('yarn', 40 * MM, 30 * MM, { yarn, sizeMm: 3, color: '#b3262c', seed: 5, path: line }), id: 'strand' };
  if (!marked) delete l.underV;
  else l.underV = by;
  // (its raised picture in 3D paper; a round one is asked in three/scene3d/__tests__/strand.test.ts)
  delete l.roundV;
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
    expect(q.rest!.low[mid] / lines[0].rest!.low[mid]).toBeCloseTo((1 - SNUG.cord) * PRESSED.cord.low, 6);
    expect(q.rest!.wide[mid]).toBeCloseTo(PRESSED.cord.wide * lines[0].rest!.wide[mid], 6);
    expect(q.rest!.low[6]).toBe(lines[0].rest!.low[6]);
    expect(paperOver(input.layers, { ...rl, layer: { ...l, underV: undefined } } as typeof rl, MM)).toBeNull();
  }, 60_000);
});

/** Two strands of a card of 105 x 148 mm: wool that ends under a round piece, and a cord that runs slantwise under a turned one. */
function slantwise(type: 'tissue' | 'construction' | 'cardstock', over = true): Project {
  const made = createProject({ dpi: DPI }), p: Project = { ...made, id: 'hairs', pieceDefaults: { ...made.pieceDefaults, skill: 0.5 }, canvas: { ...made.canvas, widthPx: Math.round(105 * MM), heightPx: Math.round(148 * MM) } };
  const strand = (id: string, yarn: 'cord' | 'wool', sizeMm: number, seed: number, at: (t: number) => [number, number]): CraftLayer => { const pts = Array.from({ length: 51 }, (_, k) => at(k / 50)), [x, y] = pts[0]; return { ...createCraftLayer('yarn', x * MM, y * MM, { yarn, sizeMm, seed, color: yarn === 'wool' ? '#b3262c' : '#2f6f8f', path: pts.map(([a, b]): [number, number] => [(a - x) * MM, (b - y) * MM]) }), id }; };
  const piece = (id: string, kind: 'circle' | 'rect', x: number, y: number, w: number, h: number, rotation: number, seed: number): ReturnType<typeof createShapeLayer> => { const s = createShapeLayer(p, kind, '#e8b23a'); return { ...s, id, seed, width: w * MM, height: h * MM, transform: { ...s.transform, x: x * MM, y: y * MM, rotation }, look: { ...s.look, paper: { ...s.look?.paper, type } } } as typeof s; };
  const strands = [strand('wool', 'wool', 4, 42, (t) => [30 + 24 * Math.sin(1.5 * Math.PI * t), 108 - 20 * Math.cos(1.5 * Math.PI * t)]), strand('cord', 'cord', 3, 43, (t) => [60 + 38 * t, 92 + 40 * t])];
  p.layers = over ? [...strands, piece('disc', 'circle', 30, 104, 38, 38, 0, 52), piece('slip', 'rect', 78, 112, 30, 40, 0.1, 53)] : strands;
  return p;
}
type Body = { positions: Float32Array; indices: Uint32Array };
/** How high a body lies over a spot of the card; NaN: it does not reach there. */
function heightOf({ positions: P, indices: I }: Body): (x: number, y: number) => number {
  const cells = new Map<string, number[]>();
  for (let k = 0; k < I.length; k += 3) {
    const v = [I[k], I[k + 1], I[k + 2]], xs = v.map((q) => P[3 * q]), ys = v.map((q) => P[3 * q + 1]);
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) { const c = cells.get(`${x},${y}`); if (c) c.push(k); else cells.set(`${x},${y}`, [k]); }
  }
  return (x, y) => {
    let top = NaN;
    for (const k of cells.get(`${Math.floor(x)},${Math.floor(y)}`) ?? []) {
      const [A, B, C] = [I[k], I[k + 1], I[k + 2]].map((v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      const u = ((B[0] - x) * (C[1] - y) - (C[0] - x) * (B[1] - y)) / d, v = ((C[0] - x) * (A[1] - y) - (A[0] - x) * (C[1] - y)) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) { const z = u * A[2] + v * B[2] + (1 - u - v) * C[2]; if (!(z <= top)) top = z; }
    }
    return top;
  };
}
/** What a photo makes of a card: its strands, each its plies and its hairs, and how high its paper lies. */
async function photographed(p: Project) {
  const input = await build(p), scene = buildScene3D(input, { photo: LIFE }), strands = input.layers.flatMap((rl) => { const s = strandOf(input, rl); return s ? [[rl.layer.id, s] as const] : []; }), view = { x: 0, y: 0, width: 200, height: 200 };
  const shot = (yarn: typeof strands) => fromScene3D(scene, { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view, yarn: new Map(yarn) });
  const paper = scene.sheets.filter((q) => q.kind === 'paper' && !q.material.decal).map((q) => heightOf({ positions: q.mesh.position.map((v, i) => (i % 3 === 1 ? -v : v)), indices: q.mesh.index }));
  const highest = (x: number, y: number): number => { for (const q of paper) { const z = q(x, y); if (z === z) return z; } return NaN; };
  return { paper: highest, strands: strands.map(([id, s]) => {
    // (its hairs are the only bodies light shines through like that; its plies come right before them)
    const { meshes, materials } = shot([[id, s]]), at = meshes.findIndex((q) => materials[q.material].transmit === 0.45);
    return { id, plies: meshes[at - 1], hairs: meshes[at] };
  }) };
}

describe('in a photo nothing of a strand comes through the paper over it', () => {
  for (const type of ['tissue', 'construction', 'cardstock'] as const) it(`${type}: no ply, no hair and nothing of a cut end, with an end under the paper and where it runs slantwise`, async () => {
    const { paper, strands } = await photographed(slantwise(type)), bare = (await photographed(slantwise(type, false))).strands;
    expect(strands.map((q) => q.id)).toEqual(['wool', 'cord']);
    for (const [n, { id, plies, hairs }] of strands.entries()) {
      for (const [what, body] of [['plies', plies], ['hairs', hairs]] as const) {
        let through = 0, under = 0, beside = 0, most = 0;
        for (let k = 0; k < body.positions.length; k += 3) { const z = paper(body.positions[k], body.positions[k + 1]), d = body.positions[k + 2] - z; if (z !== z) { beside++; continue; } under++; most = Math.max(most, d); if (d > 0) through++; }
        expect([through, most], `${what} of the ${id}`).toEqual([0, 0]);
        // (its plies are there under the paper, and beside it it has its hairs)
        expect(what === 'plies' ? under : beside, `${what} of the ${id}`).toBeGreaterThan(1000);
      }
      expect(hairs.indices.length).toBeLessThan(0.8 * bare[n].hairs.indices.length);
    }
  }, 120_000);

  it('and the paper comes down beside it', async () => {
    const { paper } = await photographed(card());
    expect(paper(40, 38.5)).toBeLessThan(paper(40, 30) - 0.5);
  }, 60_000);
});

it('only new cord and wool have the mark, and only with the one it belongs to', () => {
  expect((['cord', 'wool', 'pipe', 'tinsel'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).underV)).toEqual([3, 3, undefined, undefined]);
  const p = card(), l = p.layers[0] as CraftLayer;
  p.layers = [l, { ...l, id: 'b', cordSim: undefined }, { ...l, id: 'c', underV: 2 }, { ...l, id: 'd', underV: 3 }, { ...l, id: 'e', underV: 4 as unknown as 1 }];
  expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((q) => (q as CraftLayer).underV)).toEqual([1, undefined, 2, 3, undefined]);
});

describe('pressed by a hand, here more and there less (underV 2)', () => {
  const line = Array.from({ length: 121 }, (_, k): [number, number] => [0.5 * k, 0]), hand = { seed: 7, stiff: 0.45, thick: 0.25, half: 1.75 };
  const spread = (v: ArrayLike<number>): number => Math.max(...Array.from(v)) - Math.min(...Array.from(v));

  it('comes down near it here and far off there, not alike on both sides, and more evenly by a surer hand', () => {
    const by = (skill: number) => [3, 7, 11, 19].map((seed) => pressOf(line, () => 1, { ...hand, seed, skill })[0]);
    const uneven = [0, 0.5, 0.75, 1].map((skill) => by(skill).reduce((a, p) => a + spread(p.reach[0]) + spread(p.reach[1]), 0) / 8);
    expect(uneven[0]).toBeGreaterThan(5); expect(uneven[1]).toBeGreaterThan(4); expect(uneven[2]).toBeLessThan(0.8 * uneven[1]); expect(uneven[3]).toBeLessThan(1.6);
    for (const p of by(0.5)) {
      let apart = 0;
      for (let k = 0; k < p.much.length; k++) apart = Math.max(apart, Math.abs(p.reach[0][k] - p.reach[1][k]));
      expect(apart).toBeGreaterThan(1.5);
      expect(spread(p.much)).toBeGreaterThan(0.3);
      // (never nearer than the strand is broad)
      expect(Math.min(...p.reach[0], ...p.reach[1])).toBeGreaterThan(hand.half);
    }
  });
  it('is the same every time, and another with another sheet', () => {
    const at = (seed: number) => pressOf(line, () => 1, { ...hand, seed, skill: 0.4 });
    expect(at(5)).toEqual(at(5)); expect(at(5)).not.toEqual(at(6));
  });
  it('felt and thin paper follow it closer than card, and only thick paper is creased', () => {
    const of = (stiff: number) => Array.from({ length: 12 }, (_, seed) => pressOf(line, () => 1, { ...hand, seed, stiff, skill: 0.3 })[0]), mean = (stiff: number) => of(stiff).reduce((a, p) => a + p.reach[0].reduce((x, v) => x + v, 0) / p.much.length, 0) / 12;
    expect(mean(0.15)).toBeLessThan(0.8 * mean(0.9));
    expect(of(0.15).some((p) => p.crease.some((c) => c.some((v) => v > 0)))).toBe(false);
    expect(of(0.9).some((p) => p.crease.some((c) => c.some((v) => v > 0)))).toBe(true);
  });
  it('a part that does not lie under the sheet is not pressed', () => {
    const parts = pressOf(line, (x) => (Math.abs(x - 30) < 8 ? -1 : 1), { ...hand, skill: 0.5 });
    expect(parts.length).toBe(2);
    for (const p of parts) for (let k = 0; k < p.much.length; k++) expect(Math.abs(p.line[2 * k] - 30)).toBeGreaterThanOrEqual(8);
  });

  it('3D paper and photos lay the sheet alike, and not as the even press did', async () => {
    const input = await build(card({ by: 2, skill: 0.4 })), even = await build(card({ by: 1, skill: 0.4 }));
    const high = (i: RenderInput, photo: boolean) => { const q = buildScene3D(i, photo ? { photo: LIFE } : {}).sheets.find((s) => s.layerId === 'sheet')!.mesh; return heightOf({ positions: q.position.map((v, k) => (k % 3 === 1 ? -v : v)), indices: q.index }); };
    const spots = Array.from({ length: 23 * 9 }, (_, k): [number, number] => [29 + (k % 23), 26 + Math.floor(k / 23)]);
    const [live, photo, was] = [high(input, false), high(input, true), high(even, false)].map((h) => spots.map(([x, y]) => h(x, y)));
    const off = (a: number[], b: number[]): number => { const d = a.map((v, k) => v - b[k]), m = d.reduce((s, v) => s + v, 0) / d.length; return Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / d.length); };
    expect(off(live, was)).toBeGreaterThan(0.1);
    expect(off(live, photo)).toBeLessThan(0.2);
  }, 60_000);
});
