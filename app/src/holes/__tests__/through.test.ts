/** A hole goes through the card, a piece on it and tape over it, in every view that is built from outlines: nothing covers its middle any more. */
import { beforeAll, describe, expect, it } from 'vitest';
import { hasHoles } from '../../model/burn';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Project, ShapeLayer, Vec2 } from '../../model/types';
import { pointInRings } from '../../geometry/polygon';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { LIFE } from '../../raytrace/shape/life';
import { SceneBuilder } from '../../three/scene3d';
import type { Mesh3D } from '../../three/scene3d/types';
import { setSeededRandom } from '../../util/random';
import { makeHoles, pokeThrough, type Sheet } from '../make';
import type { PokeTool } from '../../model/pokes';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

const DPI = 150, K = DPI / 25.4;
/** A card with a red rectangle in the middle and a strip of masking tape across its lower half. */
function card(): Project {
  setSeededRandom(1);
  const p = createProject({ dpi: DPI }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'holes-through';
  const l = createShapeLayer(p, 'rect', '#a02020') as ShapeLayer, t = createTapeLayer(p, 0.5 * W, 0.5 * H + 10 * K, 0.3);
  p.layers = [
    { ...l, id: 'piece', seed: 3, width: 50 * K, height: 50 * K, transform: { ...l.transform, x: 0.5 * W, y: 0.5 * H, scale: 1, rotation: 0.2 } },
    { ...t, id: 'tape', seed: 4, tape: 'masking', lengthMm: 40, widthMm: 15 },
  ];
  setSeededRandom(null);
  return p;
}
const build = async (p: Project): Promise<void> => { for (const q of p.layers) await E.engine.builder.ensure(p, q); };
function sheets(p: Project): Sheet[] {
  return p.layers.map((l) => {
    const built = E.engine.builder.latest(l.id) ?? null, m = E.layerMatrix(l, l.kind === 'tape' ? null : built), inv = mat3Invert(m);
    const half = l.kind === 'tape' ? ([[-20, -7.5], [20, -7.5], [20, 7.5], [-20, 7.5]] as Vec2[]).map(([x, y]): Vec2 => [x * K, y * K]) : null;
    const rings = half ? [half] : built!.pieces.flatMap((q) => q.rings);
    return { id: l.id, rings: rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2)), at: (x, y) => mat3Apply(inv, x, y) };
  });
}
async function poked(p: Project, at: Vec2, tool: PokeTool = 'punch', mm = 6, skill = 1): Promise<Project> {
  await build(p);
  const { widthPx: W, heightPx: H } = p.canvas;
  const q = pokeThrough(p, makeHoles([at], { tool, mm, gapMm: 2, skill, seed: 7, dpi: DPI }), sheets(p), [[[0, 0], [W, 0], [W, H], [0, H]]]).project;
  await build(q);
  return q;
}
/** Does any triangle of the sheet cover this spot (canvas px)? */
function covers(m: Mesh3D, [X, Y]: Vec2): boolean {
  const x = X / K, y = -Y / K, v = m.position, f = m.index;
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, c] = [f[i], f[i + 1], f[i + 2]].map((k) => [v[3 * k], v[3 * k + 1]]);
    const s = (p: number[], q: number[]): number => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    const u = s(a, b), w = s(b, c), z = s(c, a);
    if ((u > 1e-9 && w > 1e-9 && z > 1e-9) || (u < -1e-9 && w < -1e-9 && z < -1e-9)) return true;
  }
  return false;
}
/** The card in 3D, built once however many of its spots are asked about. */
const scenes = new WeakMap<Project, Map<boolean, ReturnType<SceneBuilder['build']>['sheets']>>();
function sheetsOf(p: Project, photo: boolean): ReturnType<SceneBuilder['build']>['sheets'] {
  const known = scenes.get(p) ?? new Map(), s = known.get(photo) ?? new SceneBuilder().build(E.engine.renderInput(p), photo ? { photo: LIFE } : {}).sheets;
  scenes.set(p, known.set(photo, s));
  return s;
}
/** Which sheets (card, piece, tape) have paper at this spot. (A film is a picture of the glue under a piece: see-through where there is none.) */
const paperAt = (p: Project, at: Vec2, photo: boolean): string[] => sheetsOf(p, photo).map((s) => ({ of: s.layerId ?? s.id, s })).filter(({ of, s }) => ['card', 'piece', 'tape'].includes(of) && s.kind !== 'film' && covers(s.mesh, at)).map(({ of }) => of).sort();

describe('a hole through everything', { timeout: 180000 }, () => {
  it.each([false, true])('3D paper and photo (photo: %s): the card, the piece and the tape are open there, and only there', async (photo) => {
    const p = card(), at: Vec2 = [0.5 * p.canvas.widthPx + 1 * K, 0.5 * p.canvas.heightPx + 10 * K];
    await build(p);
    // (control: without the hole all three lie there)
    expect(paperAt(p, at, photo)).toEqual(['card', 'piece', 'tape']);
    const q = await poked(p, at);
    expect(q.layers.map((l) => l.pokes?.list.length)).toEqual([1, 1]);
    expect(paperAt(q, at, photo)).toEqual([]);
    expect(paperAt(q, [at[0] + 4 * K, at[1]], photo)).toEqual(['card', 'piece', 'tape']);
  });

  it('Standard: the piece has it in its outline and in its cut line, the card in its openings', async () => {
    const p = card(), at: Vec2 = [0.5 * p.canvas.widthPx - 12 * K, 0.5 * p.canvas.heightPx - 12 * K], q = await poked(p, at, 'awl', 3, 0.25);
    const built = E.engine.builder.latest('piece')!, [x, y] = mat3Apply(mat3Invert(E.layerMatrix(q.layers[0], built)), ...at);
    expect(pointInRings(x, y, built.pieces.flatMap((s) => s.rings))).toBe(false);
    expect(q.layers[1].pokes).toBeUndefined();
    expect(hasHoles(E.engine.renderInput(q).project.burn)).toBe(true);
    expect(E.engine.renderInput(p).project.burn).toBeUndefined();
  });

  it('a hole moves with the piece it is in; the one in the card stays', async () => {
    const p = card(), at: Vec2 = [0.5 * p.canvas.widthPx - 12 * K, 0.5 * p.canvas.heightPx - 12 * K], q = structuredClone(await poked(p, at));
    q.layers[0].transform.x += 9 * K;
    await build(q);
    expect(paperAt(q, at, false)).toEqual(['piece']);
    expect(paperAt(q, [at[0] + 9 * K, at[1]], false)).toEqual(['card']);
  });

  it('tape without a hole is what it was, and a hole does not cut what was put over it later', async () => {
    const p = card(), at: Vec2 = [0.5 * p.canvas.widthPx + 1 * K, 0.5 * p.canvas.heightPx + 10 * K];
    await build(p);
    expect(E.engine.renderInput(p).layers[1].ownEdge).toBeUndefined();
    const { layers } = p, q = await poked({ ...p, layers: layers.slice(0, 1) }, at), over = { ...q, layers: [...q.layers, layers[1]] };
    expect(paperAt(over, at, false)).toEqual(['tape']);
  });
});
