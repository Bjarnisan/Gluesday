/** The bodies of a final picture (shape/): the same every time, never through each other, closed at the rims, neater with skill. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D, type Sheet3D } from '../../three/scene3d';
import { fromScene3D, fromScene3DSteps } from '../fromScene3d';
import type { RtMesh, RtScene } from '../scene';
import { setSeededRandom } from '../../util/random';
import { edgeBody } from '../shape/edges';
import { heightsOf } from '../shape/film';
import { edgeLookOf } from '../shape/look';
import { LIFE } from '../shape/life';
import { restHeight, restOf } from '../shape/rest';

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

  it('come out the same in small steps, with other cards built in between', async () => {
    const i = await input(0.5), j = await input(1, 'torn', 2), whole = photo(i), other = photo(j), b = new SceneBuilder();
    const one = b.buildSteps(i, { photo: LIFE }), two = b.buildSteps(j, { photo: LIFE });
    let x = one.next(), y = two.next(), n = 0;
    while (!x.done || !y.done) {
      if (!x.done) x = one.next();
      if (!y.done) y = two.next();
      if (n++ === 9) b.build(i); // (a live scene, without any of it)
    }
    expect(n).toBeGreaterThan(20);
    for (const [got, want] of [[x.value, whole], [y.value, other]]) {
      expect(got.sheets.map((s) => s.id)).toEqual(want.sheets.map((s) => s.id));
      got.sheets.forEach((s, k) => expect(s.mesh.position).toEqual(want.sheets[k].mesh.position));
    }
    const o = { quality: 'photo' as const, ground: { color: [0.3, 0.3, 0.3] as [number, number, number] }, view: { x: 0, y: 0, width: whole.widthMm, height: whole.heightMm }, seed: 1 };
    const steps = fromScene3DSteps(whole, o), all = fromScene3D(whole, o);
    let z = steps.next();
    while (!z.done) z = steps.next();
    expect(z.value.meshes.map((m) => m.positions)).toEqual(all.meshes.map((m) => m.positions));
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
        // (a guard against absurd shapes, not a measured limit)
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

  it('lay a bare sheet down so that it touches the table, bends gently and has a corner off it', () => {
    for (const [W, H, stiffness] of [[127, 177.8, 0.7], [297, 210, 0.3], [40, 40, 0.7]]) for (let seed = 1; seed <= 20; seed++) {
      const z = restHeight(restOf(seed, W, H, stiffness), W, H), again = restHeight(restOf(seed, W, H, stiffness), W, H);
      let low = Infinity, high = 0, steep = 0, same = true;
      // (to the very edges: that is where a sheet with its middle up stands)
      const n = Math.ceil(W / 1.5), m = Math.ceil(H / 1.5);
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
        const x = (i / n) * W, y = (j / m) * H, h = z(x, y);
        same &&= again(x, y) === h;
        low = Math.min(low, h);
        high = Math.max(high, h);
        steep = Math.max(steep, Math.hypot(z(x + 0.5, y) - h, z(x, y + 0.5) - h) * 2);
      }
      expect(same).toBe(true);
      expect(low).toBeGreaterThanOrEqual(0);
      expect(low).toBeLessThan(0.05);
      // (a card seen to be bent, not a scroll: a guard, not a measured limit)
      expect(high).toBeLessThan(13);
      expect(steep).toBeLessThan(0.5);
      if (W === 127) expect(high).toBeGreaterThan(2);
      if (W === 40) expect(high).toBeLessThan(2);
    }
  });

  it('glue letters down: each touches the card, no two alike, flatter with skill', async () => {
    const mids: number[] = [];
    for (const skill of [0, 0.5, 1]) {
      setSeededRandom(3);
      const p = createProject({ dpi: 150 });
      p.id = 'letters';
      p.pieceDefaults = { skill };
      p.layers = [createTextLayer(p, 'MERRY\nXMAS')];
      setSeededRandom(null);
      await E.engine.builder.ensure(p, p.layers[0]);
      const sc = photo(E.engine.renderInput(p)), letters = sc.sheets.slice(1).filter((s) => s.kind === 'paper');
      expect(letters.length).toBe(9);
      const tops: number[] = [], here: number[] = [];
      for (const s of letters) {
        const g = gaps(sc, s, [sc.sheets[0]]).sort((a, b) => a - b);
        expect(g[0]).toBeGreaterThan(-0.05);
        expect(g[0]).toBeLessThan(0.1);
        here.push(g[g.length >> 1]);
        tops.push(g[g.length - 1]);
      }
      mids.push(mean(here));
      if (skill === 0.5) expect(Math.max(...tops)).toBeGreaterThan(1.5 * Math.min(...tops));
    }
    expect(mids[0]).toBeGreaterThan(mids[1]);
    expect(mids[1]).toBeGreaterThan(mids[2]);
    // (they stood at 0.4 mm once, and looked like tiles)
    expect(mids[1]).toBeLessThan(0.15);
  });

  it('make a smear of white glue a thin body, which live keeps as the painted film', async () => {
    for (const glue of ['pva', 'glue-stick'] as const) {
      const body = glue === 'pva' ? 1 : 0; // (a stick leaves too little to have a height)
      setSeededRandom(4);
      const p = createProject({ dpi: 150 }), k = 150 / 25.4;
      p.layers = [{ ...createGlueLayer(p), glue, strokes: [{ widthMm: 9, points: [[30 * k, 60 * k], [45 * k, 62 * k], [62 * k, 58 * k]] }] }];
      setSeededRandom(null);
      await E.engine.builder.ensure(p, p.layers[0]);
      const i = E.engine.renderInput(p), live = new SceneBuilder().build(i), sc = photo(i);
      expect(live.solids.length).toBe(0);
      expect(live.sheets.filter((s) => s.kind === 'film').length).toBe(1);
      expect(sc.solids.length).toBe(body);
      expect(sc.sheets.filter((s) => s.kind === 'film').length).toBe(1 - body);
      if (!body) continue;
      // thin, and dull: it was rubbed in, not squeezed out as a bead
      const g = sc.solids[0].mesh as { glue?: Float32Array };
      let top = 0;
      for (let v = 0; v < g.glue!.length; v += 4) top = Math.max(top, g.glue![v]);
      expect(top).toBeGreaterThan(0.05);
      expect(top).toBeLessThan(0.7);
      expect(sc.solids[0].roughness).toBeGreaterThan(0.5);
    }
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
