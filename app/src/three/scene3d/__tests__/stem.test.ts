/** Pipe cleaners and tinsel that lie on the card, as round bodies in 3D paper (scene3d/stem.ts, CraftLayer.stemV). */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { CraftLayer, Project } from '../../../model/types';
import { toNewestLook } from '../../../project/newestLook';
import { normalizeProject } from '../../../project/zip';
import { LIFE } from '../../../raytrace/shape/life';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, SceneBuilder, type Scene3D, type Solid3D } from '..';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 150, MM = DPI / 25.4, W = 90, H = 62, SIZE = 6;
const card = (): Project => { const p = createProject({ dpi: DPI }); return { ...p, id: 'stem', pieceDefaults: { ...p.pieceDefaults, skill: 0.7 }, canvas: { ...p.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } }; };
type Line = [number, number][];
const stem = (id: string, yarn: 'pipe' | 'tinsel', at: Line): CraftLayer => ({ ...createCraftLayer('yarn', at[0][0] * MM, at[0][1] * MM, { yarn, sizeMm: SIZE, seed: 5, color: '#2f8a4a', path: at.map(([x, y]) => [(x - at[0][0]) * MM, (y - at[0][1]) * MM]) }), id });
const across = (y: number, x0 = 8, x1 = 82, bow = 0): Line => Array.from({ length: 41 }, (_, k) => [x0 + ((x1 - x0) * k) / 40, y + bow * Math.sin(k / 6)]);
const down = (x: number): Line => Array.from({ length: 41 }, (_, k) => [x, 8 + (46 * k) / 40]);
const shown = async (layers: Project['layers']): Promise<Scene3D> => buildScene3D(await build({ ...card(), layers }), {});
const parts = (s: Scene3D, id: string): Solid3D[] => s.solids.filter((q) => q.id.startsWith(`${id}#body`)), faces = (q: readonly Solid3D[]): number => q.reduce((n, s) => n + s.mesh.index.length / 3, 0);
const heights = (q: Solid3D, near = (_x: number, _y: number): boolean => true): [number, number] => {
  const p = q.mesh.position; let a = Infinity, b = -Infinity;
  for (let k = 0; k < p.length; k += 3) if (near(p[k], p[k + 1])) { a = Math.min(a, p[k + 2]); b = Math.max(b, p[k + 2]); }
  return [a, b];
};

describe('a pipe cleaner that lies on the card', () => {
  for (const yarn of ['pipe', 'tinsel'] as const) it(`${yarn}: a round body with its wire, that lies on the card, of few faces`, async () => {
    const s = await shown([stem('a', yarn, across(30, 8, 82, 3))]), t = s.sheets[0].material.thicknessMm, all = parts(s, 'a');
    expect(all.map((q) => q.id)).toEqual(yarn === 'pipe' ? ['a#body', 'a#body-fur', 'a#body-wire'] : ['a#body', 'a#body-wire']);
    expect(all.some((q) => q.skin)).toBe(false);
    expect(faces(all)).toBeLessThan(9000);
    for (const q of all) {
      const { position: P, normal: N } = q.mesh;
      for (const v of P) expect(Number.isFinite(v)).toBe(true);
      for (let k = 0; k < N.length; k += 3) expect(Math.abs(Math.hypot(N[k], N[k + 1], N[k + 2]) - 1)).toBeLessThan(1e-3);
    }
    const hair = all.find((q) => q.pom?.part === (yarn === 'pipe' ? 'fur' : 'film'))!, [low, high] = heights(hair);
    expect(low).toBeGreaterThan(t - 0.4);
    expect(high - low).toBeGreaterThan(0.8 * SIZE);
    // (round: as broad as it is thick, and narrow at its foot and its top, where a raised picture has walls)
    const P = hair.mesh.position;
    let level = 0, n = 0;
    for (let k = 0; k < P.length; k += 3) { n++; if (Math.abs(hair.mesh.normal[k + 2]) < 0.05) level++; }
    expect(level / n).toBeLessThan(0.2);
  }, 60_000);

  it('the faces of its dull inside look outwards', async () => {
    const { position: P, normal: N, index: I } = parts(await shown([stem('a', 'pipe', across(30))]), 'a')[0].mesh;
    for (let k = 0; k < I.length; k += 3) {
      const [a, b, c] = [I[k], I[k + 1], I[k + 2]].map((v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
      expect((u[1] * w[2] - u[2] * w[1]) * N[3 * I[k]] + (u[2] * w[0] - u[0] * w[2]) * N[3 * I[k] + 1] + (u[0] * w[1] - u[1] * w[0]) * N[3 * I[k] + 2]).toBeGreaterThan(0);
    }
  }, 60_000);

  it('another one and paper that come later lie on it', async () => {
    const near = (x: number, y: number): boolean => Math.hypot(x - 45, y + 31) < 2, sheet = createShapeLayer(card(), 'rect', '#2f5d8a'), over = { ...sheet, id: 'p', seed: 1000, width: 30 * MM, height: 30 * MM, transform: { ...sheet.transform, x: 45 * MM, y: 31 * MM } };
    const s = await shown([stem('a', 'pipe', across(31)), stem('b', 'pipe', down(45))]), fur = (id: string): Solid3D => s.solids.find((q) => q.id === `${id}#body-fur`)!;
    expect(heights(fur('b'), near)[1]).toBeGreaterThan(heights(fur('a'), near)[1] + 0.4 * SIZE);
    for (const yarn of ['pipe', 'tinsel'] as const) {
      const q = await shown([stem('a', yarn, across(31)), over]), p = q.sheets.find((v) => v.kind === 'paper' && v.id.startsWith('p'))!.mesh.position, hair = parts(q, 'a').find((v) => v.pom?.part === 'fur' || v.pom?.part === 'film')!;
      let top = -Infinity;
      for (let k = 0; k < p.length; k += 3) if (near(p[k], p[k + 1])) top = Math.max(top, p[k + 2]);
      expect(top, yarn).toBeGreaterThan(0.6 * SIZE);
      // (none of its fur comes up through the paper)
      expect(heights(hair, near)[1], yarn).toBeLessThan(top);
    }
  }, 60_000);

  it('is made in short parts, and kept while nothing near it changes', async () => {
    const B = new SceneBuilder(), p = { ...card(), layers: [stem('a', 'pipe', across(20)), stem('b', 'tinsel', across(44))] }, one = B.build(await build(p), {}), two = B.build(await build(p), {});
    for (const id of ['a', 'b']) for (const [k, q] of parts(two, id).entries()) expect(q.mesh, q.id).toBe(parts(one, id)[k].mesh);
    // (also where one lies on the other and presses its fur)
    const C = new SceneBuilder(), crossed = { ...card(), layers: [stem('a', 'pipe', across(31)), stem('b', 'pipe', down(45))] }, was = C.build(await build(crossed), {}), now = C.build(await build(crossed), {});
    expect(parts(was, 'a')[1].meshVersion).toContain('under');
    expect(parts(now, 'a')[1].mesh).toBe(parts(was, 'a')[1].mesh);
  }, 60_000);

  it('a very long one has no more blades than one of 26 cm', async () => {
    const spiral: Line = Array.from({ length: 400 }, (_, k) => [45 + 40 * Math.cos(k / 12) * (1 - k / 430), 31 + 27 * Math.sin(k / 12) * (1 - k / 430)]);
    for (const yarn of ['pipe', 'tinsel'] as const) expect(faces(parts(await shown([stem('a', yarn, spiral)]), 'a')), yarn).toBeLessThan(28_000);
  }, 120_000);

  it('one of a card made before, a burnt one and the one in a photo stay a raised picture; brought up to date it is round', async () => {
    const old = stem('a', 'tinsel', across(30));
    delete old.stemV;
    const was = parts(await shown([old]), 'a')[0];
    expect(was.skin?.part).toBe('body');
    expect(was.stem).toBeUndefined();
    const now = toNewestLook({ ...card(), layers: [old] }).layers[0] as CraftLayer;
    expect(now.stemV).toBe(2);
    const fire = { v: 1, seed: 3, w: 1, h: 1 } as unknown as NonNullable<CraftLayer['burn']>;
    const { roundStrand } = await import('../strand'), input = await build({ ...card(), layers: [stem('a', 'tinsel', across(30))] }), rl = input.layers[0];
    expect(roundStrand(input, rl, () => true, () => 0).strand).toBeDefined();
    expect(roundStrand(input, { ...rl, layer: { ...rl.layer, burn: fire } as CraftLayer }, () => true, () => 0).strand).toBeUndefined();
    expect(buildScene3D(input, { photo: LIFE }).solids.find((q) => q.id === 'a#body')!.skin?.part).toBe('body');
  }, 60_000);

  it('only pipe cleaners and tinsel have the mark, and a file keeps it for them alone', () => {
    expect((['cord', 'wool', 'pipe', 'tinsel'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).stemV)).toEqual([undefined, undefined, 1, 2]);
    const p = card(), l = stem('a', 'pipe', across(30));
    p.layers = [l, { ...l, id: 'b', yarn: 'cord' }, { ...l, id: 'c', stemV: 2 as unknown as 1 }];
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((q) => (q as CraftLayer).stemV)).toEqual([1, undefined, undefined]);
  });
});
