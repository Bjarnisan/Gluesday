/** A torn half fetched back from the desk, in a final picture: the hairs of a torn edge along the run that is torn, the cut tool's elsewhere. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
import { SceneBuilder, type Sheet3D } from '../../three/scene3d';
import type { RtMesh } from '../scene';
import { setSeededRandom } from '../../util/random';
import { edgeBody } from '../shape/edges';
import { edgeLookOf } from '../shape/look';
import { LIFE } from '../shape/life';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** A scissor-cut square; `half`: only its left half came back, torn down the middle. The sheet, its wall and where the middle is, mm. */
async function square(half: boolean): Promise<{ s: Sheet3D; wall: RtMesh; mid: number }> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  p.id = 'ripped-test';
  const l = createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
  const base: ShapeLayer = { ...l, id: 'a', seed: 11, width: 200, height: 200, transform: { ...l.transform, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, seed: 11, skill: 0.3, tool: 'scissors' } } };
  setSeededRandom(null);
  p.layers = [base];
  await E.engine.builder.ensure(p, p.layers[0]);
  if (half) {
    const built = E.engine.builder.latest('a')!, pc = built.pieces[0], k = built.buildScale;
    const x0 = (pc.x - 10) / k, y0 = (pc.y - 10) / k, x1 = (pc.x + pc.width / 2) / k, y1 = (pc.y + pc.height + 10) / k;
    p.layers = [{ ...base, fromDesk: { v: 1, keep: [[x0, y0, x1, y0, x1, y1, x0, y1]], torn: [[x1, y0, x1, y1]] } }];
    await E.engine.builder.ensure(p, p.layers[0]);
  }
  const s = new SceneBuilder().build(E.engine.renderInput(p), { photo: LIFE }).sheets.find((x) => x.layerId === 'a' && x.kind === 'paper')!, g = s.mesh.groups[2];
  const wall: RtMesh = { positions: s.mesh.position, normals: s.mesh.normal, uvs: s.mesh.uv, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 };
  let lo = Infinity, hi = -Infinity;
  for (const v of wall.indices) (lo = Math.min(lo, wall.positions[3 * v])), (hi = Math.max(hi, wall.positions[3 * v]));
  return { s, wall, mid: (lo + hi) / 2 };
}
const xs = (m: RtMesh | null): number[] => (m ? Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[3 * i]) : []);

describe('a ripped run of a cut piece', { timeout: 200000 }, () => {
  it('is not there on a piece that was only cut', async () => {
    const { s, wall } = await square(false), o = edgeLookOf(s);
    expect(o.part).toBeUndefined();
    expect(edgeBody(wall, o).ripped).toBeNull();
  });

  it('has the hairs of a tear along the torn side only', async () => {
    const { s, wall } = await square(true), o = edgeLookOf(s);
    expect(o.part).toBeDefined();
    // (the look of the tear is the one a torn piece has, by the same rule)
    expect(o.part!.look.hairs).toBeGreaterThan(20 * o.hairs);
    const body = edgeBody(wall, o), torn = xs(body.ripped), cut = xs(body.hairs);
    let right = -Infinity, left = Infinity;
    for (const v of wall.indices) (right = Math.max(right, wall.positions[3 * v])), (left = Math.min(left, wall.positions[3 * v]));
    const wide = right - left;
    expect(torn.length).toBeGreaterThan(5 * cut.length);
    // the torn side is the right one: hardly anything of the torn kind far from it (the ends run on a little along the cut sides)
    expect(torn.filter((x) => x < right - 0.4 * wide).length).toBe(0);
    expect(body.felt!.positions.length).toBeGreaterThan(0);
    // the cut sides keep their few hairs
    expect(cut.filter((x) => x < left + 0.3 * wide).length).toBeGreaterThan(0);
  });
});
