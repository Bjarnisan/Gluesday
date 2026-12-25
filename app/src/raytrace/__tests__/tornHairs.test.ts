/** The fibres that stand out past the edge of a tear, in a final picture (shape/look.ts furOf). */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
import { SceneBuilder } from '../../three/scene3d';
import type { RtMesh } from '../scene';
import { setSeededRandom } from '../../util/random';
import { edgeBody, type EdgeLook } from '../shape/edges';
import { edgeLookOf } from '../shape/look';
import { LIFE } from '../shape/life';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

async function square(tool: 'scissors' | 'torn'): Promise<{ o: EdgeLook; wall: RtMesh }> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  p.id = 'hairs-test';
  const l = createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
  p.layers = [{ ...l, id: 'a', seed: 11, width: 200, height: 200, transform: { ...l.transform, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, seed: 11, skill: 0.3, tool } } }];
  setSeededRandom(null);
  await E.engine.builder.ensure(p, p.layers[0]);
  const s = new SceneBuilder().build(E.engine.renderInput(p), { photo: LIFE }).sheets.find((x) => x.layerId === 'a' && x.kind === 'paper')!, g = s.mesh.groups[2];
  return { o: edgeLookOf(s), wall: { positions: s.mesh.position, normals: s.mesh.normal, uvs: s.mesh.uv, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 } };
}

/** Hair vertices that stand more than `mm` out from every part of the wall. */
function past(wall: RtMesh, hairs: RtMesh, mm: number): number {
  const rim = [...new Set(wall.indices)].map((v) => [wall.positions[3 * v], wall.positions[3 * v + 1], wall.normals[3 * v], wall.normals[3 * v + 1]]);
  // (dense enough: the wall of a torn edge has a vertex every few tenths of a mm)
  let n = 0;
  for (let i = 0; i < hairs.positions.length; i += 3) {
    let best = Infinity, out = 0;
    for (const [x, y, nx, ny] of rim) {
      const d = (hairs.positions[i] - x) ** 2 + (hairs.positions[i + 1] - y) ** 2;
      if (d < best) (best = d), (out = (hairs.positions[i] - x) * nx + (hairs.positions[i + 1] - y) * ny);
    }
    if (out > mm) n++;
  }
  return n;
}

describe('hairs at a torn edge', { timeout: 200000 }, () => {
  it('stand out past the outline, far more than without them', async () => {
    const { o, wall } = await square('torn');
    expect(o.fur).toBeDefined();
    const with_ = past(wall, edgeBody(wall, o).hairs!, 0.25), without = past(wall, edgeBody(wall, { ...o, fur: undefined }).hairs!, 0.25);
    // (the control: the flat mat of a tear hardly reaches out that far)
    expect(with_).toBeGreaterThan(without + 100);
  });

  it('are not on a cut edge', async () => {
    const { o } = await square('scissors');
    expect(o.fur).toBeUndefined();
  });
});
