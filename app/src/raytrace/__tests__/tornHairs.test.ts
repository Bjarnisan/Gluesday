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
  // the vertices of the wall in squares of a millimetre: the nearest one is looked for ring by ring from the hair's own square. Of two as near
  // the first of the rim counts, as when all of them were tried one after the other
  const at = (v: number): number => Math.floor(v), key = (c: number, r: number): number => r * 100003 + c, cells = new Map<number, number[]>();
  let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
  rim.forEach(([x, y], k) => {
    const c = at(x), r = at(y), had = cells.get(key(c, r));
    if (had) had.push(k);
    else cells.set(key(c, r), [k]);
    c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
  });
  let n = 0;
  for (let i = 0; i < hairs.positions.length; i += 3) {
    const px = hairs.positions[i], py = hairs.positions[i + 1], c = at(px), r = at(py), far = Math.max(c - c0, c1 - c, r - r0, r1 - r);
    let best = Infinity, first = -1;
    // (a square k rings out is at least k - 1 mm away)
    for (let k = 0; k <= far && !(best < (k - 1) ** 2 && k > 0); k++)
      for (let b = r - k; b <= r + k; b++) for (let a = c - k; a <= c + k; a += b === r - k || b === r + k || !k ? 1 : 2 * k)
        for (const v of cells.get(key(a, b)) ?? []) {
          const d = (px - rim[v][0]) ** 2 + (py - rim[v][1]) ** 2;
          if (d < best || (d === best && v < first)) (best = d), (first = v);
        }
    if (first >= 0 && (px - rim[first][0]) * rim[first][2] + (py - rim[first][1]) * rim[first][3] > mm) n++;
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
