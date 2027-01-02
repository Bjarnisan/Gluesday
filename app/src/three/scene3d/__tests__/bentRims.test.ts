/** The rims of poked holes in 3D paper are the paper itself, bent, as in a photo; and what does not change is not made again. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer, Vec2 } from '../../../model/types';
import { mat3Apply, mat3Invert } from '../../../render/glkit';
import { makeHoles, pokeThrough } from '../../../holes/make';
import type { PokeTool } from '../../../model/pokes';
import { pokedEdge, SceneBuilder } from '../build';
import type { Mesh3D, Scene3D } from '../types';
import { withHoles } from '../../../holes/drawn';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

const K = 300 / 25.4, W = 1500, H = 2100;
function bare(): Project {
  const p = createProject({ dpi: 300 });
  p.id = 'bent-rims'; p.canvas = { ...p.canvas, widthPx: W, heightPx: H }; p.background = { ...p.background, edge: 'clean' };
  const sheet = (id: string, x: number, y: number): ShapeLayer => { const l = createShapeLayer(p, 'rect', '#c9362f') as ShapeLayer; return { ...l, id, seed: 5, width: 40 * K, height: 40 * K, transform: { ...l.transform, x: x * K, y: y * K, rotation: 0.1, scale: 1 } }; };
  p.layers = [sheet('poked', 32, 120), sheet('whole', 95, 120)];
  return p;
}
const build = async (p: Project): Promise<void> => { for (const q of p.layers) await E.engine.builder.ensure(p, q); };
async function poke(p: Project, tool: PokeTool, mm: number, at: Vec2[], skill = 0.5, seed = 7): Promise<Project> {
  await build(p);
  const sheets = p.layers.map((l) => { const built = E.engine.builder.latest(l.id)!, m = E.layerMatrix(l, built), inv = mat3Invert(m); return { id: l.id, rings: built.pieces.flatMap((q) => q.rings).map((r) => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2)), at: (x: number, y: number) => mat3Apply(inv, x, y) }; });
  const q = pokeThrough(p, makeHoles(at.map(([x, y]): Vec2 => [x * K, y * K]), { tool, mm, gapMm: 1.6, skill, seed, dpi: 300 }), sheets, [[[0, 0], [W, 0], [W, H], [0, H]]]).project;
  await build(q);
  return q;
}
const scene = (p: Project, rims = true, by = new SceneBuilder()): Scene3D => by.build(E.engine.renderInput(p), { rims });
const meshOf = (s: Scene3D, id: string): Mesh3D => s.sheets.find((q) => (q.layerId ?? q.id) === id && q.kind !== 'film')!.mesh;
/** The heights of the front (`part` 1: of the back) at a spot, highest first (mm, y down). */
function heights(m: Mesh3D, x: number, y: number, part = 0): number[] {
  const { position: P, index: I } = m, g = m.groups[part], out: number[] = [];
  for (let i = g.start; i < g.start + g.count; i += 3) {
    const [a, b, c] = [3 * I[i], 3 * I[i + 1], 3 * I[i + 2]], bx = P[b] - P[a], by = P[b + 1] - P[a + 1], cx = P[c] - P[a], cy = P[c + 1] - P[a + 1], det = bx * cy - cx * by;
    if (Math.abs(det) < 1e-12) continue;
    const v = ((x - P[a]) * cy - cx * (-y - P[a + 1])) / det, w = (bx * (-y - P[a + 1]) - (x - P[a]) * by) / det;
    if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) out.push(P[a + 2] + v * (P[b + 2] - P[a + 2]) + w * (P[c + 2] - P[a + 2]));
  }
  return out.sort((a, b) => b - a);
}

describe('bent rims in 3D paper', { timeout: 120000 }, () => {
  it.each([['awl', 3], ['pencil', 5], ['pin', 1.3]] as const)('%s: the sheet goes down into the hole, in the card and in a piece on it', async (tool, mm) => {
    const p = await poke(await poke(bare(), tool, mm, [[40, 40]]), tool, mm, [[32, 120]]), now = scene(p), before = scene(p, false);
    for (const [id, x, y] of [['card', 40, 40], ['poked', 32, 120]] as const) {
      const a = meshOf(before, id), b = meshOf(now, id), down: number[] = [];
      for (let v = -2 * mm; v <= 2 * mm; v += 0.1) for (let u = -2 * mm; u <= 2 * mm; u += 0.1) {
        const [was] = heights(a, x + u, y + v), [is] = heights(b, x + u, y + v);
        if (was !== undefined && is !== undefined) down.push(was - is);
      }
      // (a dent beside the opening and tongues that hang into it, not deeper than half the hole is wide, and nothing of it farther away)
      expect(Math.max(...down), id).toBeGreaterThan(0.1);
      expect(Math.max(...down), id).toBeLessThan(0.5 * mm);
      expect(Math.min(...down), id).toBeGreaterThan(-0.1);
      for (const [u, v] of [[9, 0], [0, 9], [-9, 0], [0, -9]]) expect(heights(b, x + u, y + v)[0] - heights(a, x + u, y + v)[0], id).toBeCloseTo(0, 3);
    }
    // (the painted rim on the marks of the card is gone with it: both at once were two lights)
    expect(before.sheets.some((s) => s.id === 'card#peels')).toBe(true);
    expect(now.sheets.some((s) => s.id === 'card#peels')).toBe(false);
    expect(now.rims!.map((r) => r.of).sort()).toEqual(['card', 'poked']);
    const { half } = now.rims!.find((r) => r.of === 'card')!.light;
    expect(Math.min(...half)).toBeLessThan(0.35);
    expect(now.rims!.every((r) => r.graphite.length === (tool === 'pencil' ? r.of === 'card' ? 2 : 1 : 0))).toBe(true);
  });

  it('has paper everywhere but in the holes, also where a row of them shares it, and every triangle looks the way it lies', async () => {
    const p = await poke(bare(), 'awl', 2.2, [[20, 40], [90, 46]]), m = meshOf(scene(p), 'card'), edge = pokedEdge(withHoles(p))!, was = meshOf(scene(p, false), 'card'), gaps: string[] = [];
    for (let y = 36; y < 50; y += 0.37) for (let x = 16; x < 94; x += 0.41) if (heights(was, x, y).length && edge(x, -y) > 0.25 && !(heights(m, x, y).length && heights(m, x, y, 1).length)) gaps.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    expect(p.pokes!.list.length).toBeGreaterThan(12);
    // (the under side too: it is what throws the shadow on the table round the opening)
    expect(gaps).toEqual([]);
    expect(m.index.length).toBeGreaterThan(1.5 * was.index.length);
    // (its shadow comes from far fewer triangles, and there is no light in it beside the openings either)
    const few: Mesh3D = { ...m, ...m.cast! }, lit: string[] = [];
    expect(few.index.length).toBeLessThan(1.4 * was.index.length);
    for (let y = 36; y < 50; y += 0.37) for (let x = 16; x < 94; x += 0.41) if (heights(was, x, y).length && edge(x, -y) > 0.4 && !(heights(few, x, y).length && heights(few, x, y, 1).length)) lit.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    expect(lit).toEqual([]);
    for (const s of [m, was]) {
      expect(s.groups.map((g) => g.part)).toEqual(['front', 'back', 'wall']);
      expect(s.groups.reduce((n, g) => n + g.count, 0)).toBe(s.index.length);
      for (const [a, by] of [[s.normal, 3], [s.uv, 2], [s.paperMm, 2], [s.edgeMm, 1]] as const) { expect(a.length / by).toBe(s.position.length / 3); expect(a.every(Number.isFinite)).toBe(true); }
    }
    // the print stays where it was on the paper: a spot of the picture is at its own place until it bends (the card's uv are its place)
    let off = 0;
    for (let i = 0; i < m.position.length / 3; i++) if (edge(m.uv[2 * i] * (W / K), -m.uv[2 * i + 1] * (H / K)) > 1.2) off = Math.max(off, Math.hypot(m.uv[2 * i] * (W / K) - m.position[3 * i], m.uv[2 * i + 1] * (H / K) + m.position[3 * i + 1]));
    expect(off).toBeLessThan(0.3);
  });

  it('is whole where a tongue is bent over sharply: no triangle the other way round than the one beside it', async () => {
    let turned = 0, sides = 0;
    /** mm2. (Where the flat sheet was cut round a hole it has splinters without any: they show nothing) */
    const area = ({ position: P, index: I }: Mesh3D, i: number): number => { const [a, b, c] = [3 * I[i], 3 * I[i + 1], 3 * I[i + 2]], u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
    for (let seed = 1; seed < 7; seed++) {
      const m = meshOf(scene(await poke(await poke(bare(), 'pencil', 5, [[40, 40]], 0.15, seed), 'pencil', 5, [[44.6, 38.2]], 0.15, seed + 20)), 'card');
      for (const g of m.groups) {
        // (the side two triangles share is gone along in both directions when both look the same way)
        const gone = new Set<string>();
        for (let i = g.start; i < g.start + g.count; i += 3) if (area(m, i) > 1e-5) for (let k = 0; k < 3; k++) { const a = m.index[i + k], b = m.index[i + ((k + 1) % 3)], way = `${a},${b}`; sides++; if (a !== b && gone.has(way)) turned++; gone.add(way); }
      }
    }
    expect(sides).toBeGreaterThan(10000);
    expect(turned).toBe(0);
  });

  it('lays nothing again that stays as it was: another piece is moved, the same card is asked for', async () => {
    const p = await poke(await poke(bare(), 'awl', 2.5, [[20, 40], [60, 40]]), 'punch', 4, [[32, 120]]), by = new SceneBuilder(), a = scene(p, true, by), again = scene(p, true, by);
    const q: Project = { ...p, layers: p.layers.map((l) => (l.id === 'whole' ? { ...l, transform: { ...l.transform, x: l.transform.x - 30 } } : l)) };
    await build(q);
    const b = scene(q, true, by);
    expect(again.version).toBe(a.version);
    expect(b.version).not.toBe(a.version);
    for (const s of [again, b]) {
      expect(meshOf(s, 'card')).toBe(meshOf(a, 'card'));
      expect(meshOf(s, 'poked')).toBe(meshOf(a, 'poked'));
      expect(s.rims!.every((r) => a.rims!.includes(r))).toBe(true);
    }
  });

  it('opens the card, not the inside page that lies behind it', async () => {
    vi.stubGlobal('OffscreenCanvas', class { getContext(): unknown { return { drawImage: () => {}, getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(4 * width * height) }) }; } });
    const p = await poke(bare(), 'awl', 3, [[40, 40]]), input = { ...E.engine.renderInput(p), underImage: { width: 4, height: 4 } as ImageBitmap }, s = new SceneBuilder().build(input, { rims: true }), page = s.sheets.find((q) => q.kind === 'paper' && q.layerId === null)!, at = p.pokes!.list[0];
    expect(heights(page.mesh, at.x / K, at.y / K)).toHaveLength(1);
    expect(heights(meshOf(s, 'card'), at.x / K, at.y / K)).toHaveLength(0);
    expect(page.meshVersion).not.toContain('~h');
    vi.unstubAllGlobals();
  });

  it('leaves a card made before as it was', async () => {
    const p = await poke(await poke(bare(), 'pencil', 4, [[40, 40]]), 'awl', 3, [[32, 120]]), old: Project = { ...p };
    delete old.pokedAs;
    const was = scene(p, false);
    expect(p.pokedAs).toBe(1);
    expect(scene(old).version).toBe(was.version);
    expect(scene(old).rims).toBeUndefined();
    expect(scene(p).version).not.toBe(was.version);
  });
});
