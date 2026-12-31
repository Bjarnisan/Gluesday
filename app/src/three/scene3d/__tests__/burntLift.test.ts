/** A piece cut with fire in 3D paper: its edge lifts (edgeLift), worked out only when its mesh is thinned anew; the same as a build from nothing. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder, type Scene3D } from '..';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** A card with a square cut out with a flame at (bx, 0.6) and one cut with scissors at (mx, 0.2), shares of the card. */
async function card(bx: number, mx: number): Promise<Project> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'lift';
  const square = (id: string, x: number, y: number, seed: number, tool: 'burned' | 'scissors'): ShapeLayer => {
    const l = createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
    return { ...l, id, seed, width: 0.3 * W, height: 0.3 * W, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, tool } } };
  };
  p.layers = [square('burnt', bx, 0.6, 7, 'burned'), square('mover', mx, 0.2, 8, 'scissors')];
  setSeededRandom(null);
  for (const q of p.layers) await E.engine.builder.ensure(p, q);
  return p;
}
const sheet = (s: Scene3D, id: string) => s.sheets.find((q) => q.layerId === id && q.kind === 'paper')!;

describe('the lifted edge of a piece cut with fire', () => {
  it('another piece moved: kept as it was; it moved itself: lifted anew; both as a build from nothing', async () => {
    const B = new SceneBuilder();
    let was: Scene3D | null = null;
    for (const [bx, mx, moved] of [[0.4, 0.3, false], [0.4, 0.6, false], [0.5, 0.6, true], [0.5, 0.3, false]] as const) {
      const input = E.engine.renderInput(await card(bx, mx));
      const s = B.build(input), fresh = new SceneBuilder().build(input), a = sheet(s, 'burnt'), b = sheet(fresh, 'burnt');
      expect(a.material.freshEdge).toBe(true);
      expect(a.mesh.position).toEqual(b.mesh.position);
      expect(a.mesh.index).toEqual(b.mesh.index);
      if (was) expect(a.mesh === sheet(was, 'burnt').mesh, `kept at ${bx} ${mx}`).toBe(!moved);
      was = s;
    }
  }, 120000);
});
