/** The room round a card for what sticks out (buildSteps): a piece taken over the edge, further out and back does not build the others anew. */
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

/** A card that lets pieces stick out, with a square well inside it and one that lies at `x` (a share of the card's width). */
async function card(x: number): Promise<Project> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'room';
  p.background = { ...p.background, overEdge: 'out' };
  const square = (id: string, at: number, y: number, seed: number): ShapeLayer => {
    const l = createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
    return { ...l, id, seed, width: 0.25 * W, height: 0.25 * W, transform: { ...l.transform, x: at * W, y: y * H, scale: 1, rotation: 0 } };
  };
  p.layers = [square('inside', 0.3, 0.6, 7), square('mover', x, 0.2, 8)];
  setSeededRandom(null);
  for (const q of p.layers) await E.engine.builder.ensure(p, q);
  return p;
}
const sheet = (s: Scene3D, id: string) => s.sheets.find((q) => q.layerId === id && q.kind === 'paper')!;

describe('the room round the card', () => {
  it('what lies inside is the same mesh, object and numbers, whatever sticks out and however far', async () => {
    const B = new SceneBuilder();
    const states = [0.7, 1.0, 1.25, 1.0, 0.7];
    let was: Scene3D | null = null;
    for (const x of states) {
      const p = await card(x), input = E.engine.renderInput(p);
      const s = B.build(input), fresh = new SceneBuilder().build(input);
      // (over the edge there is room for it, inside there is none)
      expect(!!s.roomMm, `room at ${x}`).toBe(x > 0.8);
      const a = sheet(s, 'inside'), b = sheet(fresh, 'inside');
      expect(a.mesh.position).toEqual(b.mesh.position);
      expect(a.mesh.index).toEqual(b.mesh.index);
      expect(a.meshVersion).toBe(b.meshVersion);
      if (was) expect(a.mesh, `kept at ${x}`).toBe(sheet(was, 'inside').mesh);
      // (and what sticks out is built as a build from nothing builds it)
      expect(sheet(s, 'mover').mesh.position).toEqual(sheet(fresh, 'mover').mesh.position);
      was = s;
    }
  }, 120000);
});
