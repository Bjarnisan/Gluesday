/** The bodies of a final picture (shape/): the same every time, never through each other, closed at the rims, neater with skill. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D, type Sheet3D } from '../../three/scene3d';
import { fromScene3D } from '../fromScene3d';
import type { RtMesh, RtScene } from '../scene';
import { setSeededRandom } from '../../util/random';
import { edgeBody } from '../shape/edges';
import { heightsOf } from '../shape/film';
import { edgeLookOf } from '../shape/look';
import { LIFE } from '../shape/life';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** Two overlapping stars, tape over both. */
async function input(skill: number, tool: 'scissors' | 'torn' = 'scissors', seed = 1): Promise<RenderInput> {
  setSeededRandom(seed);
  const p = createProject({ dpi: 100 });
  p.id = 'shape-test';
  const star = (id: string, x: number, seed: number): ShapeLayer => {
    const l = createShapeLayer(p, 'star', '#c03028') as ShapeLayer;
    return { ...l, id, seed, transform: { ...l.transform, x: x * p.canvas.widthPx, y: 0.4 * p.canvas.heightPx, scale: 0.5 }, look: { ...l.look, cut: { ...l.look.cut, seed, skill, tool } } };
  };
  const tape = { ...createTapeLayer(p, 0.5 * p.canvas.widthPx, 0.4 * p.canvas.heightPx), id: 'tape', seed: 5, tape: 'masking' as const };
  p.layers = [star('a', 0.4, 11), star('b', 0.6, 12), tape];
  setSeededRandom(null);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return E.engine.renderInput(p);
}
const photo = (i: RenderInput): Scene3D => new SceneBuilder().build(i, { photo: LIFE });
const traced = (sc: Scene3D, quality: 'live' | 'photo'): RtScene => fromScene3D(sc, { quality, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
const part = (s: Sheet3D, n: number): Pick<RtMesh, 'positions' | 'indices'> => {
  const g = s.mesh.groups[n];
  return { positions: s.mesh.position, indices: s.mesh.index.subarray(g.start, g.start + g.count) };
};
/** (A coarser lattice guesses past a cut edge, where there is no sheet.) */
const LATTICE_MM = 0.1;
/** Gap (mm) between a sheet and the highest of `below`, where there is any. */
function gaps(sc: Scene3D, s: Sheet3D, below: Sheet3D[]): number[] {
  const box = [0, -sc.heightMm, sc.widthMm, 0] as const, up = heightsOf(part(s, 1), box, LATTICE_MM), low = below.map((b) => heightsOf(part(b, 0), box, LATTICE_MM)), out: number[] = [];
  for (let x = 0.5; x < sc.widthMm; x += 1) for (let y = -0.5; y > -sc.heightMm; y -= 1) {
    const a = up(x, y), b = Math.max(...low.map((f) => { const v = f(x, y); return v === v ? v : -Infinity; }));
    if (a === a && b > -Infinity) out.push(a - b);
  }
  return out;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('the bodies of a final picture', { timeout: 90000 }, () => {
  it('leave the live scene as it was, and are the same every time', async () => {
    const i = await input(0.5);
    const plain = new SceneBuilder().build(i), a = photo(i), b = photo(i), again = new SceneBuilder().build(i);
    for (let k = 0; k < plain.sheets.length; k++) expect(again.sheets[k].mesh.position).toEqual(plain.sheets[k].mesh.position);
    for (let k = 0; k < a.sheets.length; k++) expect(b.sheets[k].mesh.position).toEqual(a.sheets[k].mesh.position);
    const p = traced(a, 'photo'), q = traced(b, 'photo');
    expect(p.meshes.length).toBe(q.meshes.length);
    p.meshes.forEach((m, k) => expect(q.meshes[k].positions).toEqual(m.positions));
    // (absent = live)
    expect(traced(plain, 'live').meshes.length).toBeLessThan(p.meshes.length);
  });

  it('lie on each other and never in each other; a better hand lays them flatter, yet not flat', async () => {
    const rise: number[] = [];
    // (10: a card whose tape end once seemed to dip into the paper)
    for (const [skill, seed] of [[0, 1], [0.5, 1], [1, 1], [0, 10]]) {
      const sc = photo(await input(skill, 'scissors', seed)), solid = sc.sheets.filter((s) => s.kind !== 'film');
      let first = 0;
      for (let k = 1; k < solid.length; k++) {
        const g = gaps(sc, solid[k], solid.slice(0, k));
        expect(g.length).toBeGreaterThan(50);
        expect(Math.min(...g)).toBeGreaterThan(-0.05);
        // (nothing glued by hand stands off further: references 06 and 16)
        expect(Math.max(...g)).toBeLessThan(3.5);
        if (k === 1) first = mean(g);
      }
      rise.push(first);
    }
    expect(rise[0]).toBeGreaterThan(rise[1]);
    expect(rise[1]).toBeGreaterThan(rise[2]);
    expect(rise[2]).toBeGreaterThan(0.02);
    expect(rise[1]).toBeLessThan(0.7);
  });

  it('close the cut edge from rim to rim, outwards only', async () => {
    const sc = photo(await input(0.5)), s = sc.sheets.find((x) => x.layerId === 'a')!, g = s.mesh.groups[2];
    const wall: RtMesh = { positions: s.mesh.position, normals: s.mesh.normal, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 };
    const { side } = edgeBody(wall, { ...edgeLookOf(s), hairs: 0 }), P = side.positions;
    // every corner of the old wall is still there
    const key = (a: ArrayLike<number>, v: number): string => [0, 1, 2].map((c) => a[3 * v + c].toFixed(4)).join();
    const have = new Set(Array.from({ length: P.length / 3 }, (_, v) => key(P, v)));
    for (const v of wall.indices) expect(have.has(key(wall.positions, v))).toBe(true);
    // the triangles face the way their normals say (a face turned round is a hole for the tracer) and point out of the sheet
    let wrong = 0;
    for (const v of side.normals) expect(Number.isFinite(v)).toBe(true);
    for (let k = 0; k < P.length / 3; k += 6) {
      // middle of each column against its two rims: never further in than both
      const d = side.normals[3 * (k + 3)] * (P[3 * (k + 3)] - P[3 * (k + 5)]) + side.normals[3 * (k + 3) + 1] * (P[3 * (k + 3) + 1] - P[3 * (k + 5) + 1]);
      if (d < -0.11) wrong++;
    }
    expect(wrong).toBeLessThan(P.length / 18 / 50);
  });

  it('have many more loose fibres where they were torn, and few in number of triangles all the same', async () => {
    const count = async (tool: 'scissors' | 'torn'): Promise<[number, number]> => {
      const sc = photo(await input(0.5, tool)), t = traced(sc, 'photo');
      const fibres = t.meshes.filter((m) => t.materials[m.material].thicknessMm === 0.012).reduce((n, m) => n + m.indices.length / 3, 0);
      return [fibres, t.meshes.reduce((n, m) => n + m.indices.length / 3, 0)];
    };
    const [cut] = await count('scissors'), [torn, all] = await count('torn');
    expect(cut).toBeGreaterThan(100);
    expect(torn).toBeGreaterThan(5 * cut);
    expect(all).toBeLessThan(1.5e6);
  });
});
