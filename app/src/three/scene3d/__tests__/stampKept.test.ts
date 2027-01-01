/** Where a kept piece's top covers the ground is asked once (heightfield.ts stamp, Covered): a builder that keeps it builds what a new one builds. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';
import { LIFE } from '../../../raytrace/shape/life';
import { SceneBuilder, type Scene3D } from '..';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

type Step = (p: Project) => Project;
const on = (id: string, f: (l: ShapeLayer) => ShapeLayer): Step => (p) => ({ ...p, updatedAt: p.updatedAt + 1, layers: p.layers.map((l) => (l.id === id ? f(l as ShapeLayer) : l)) });
const by = (id: string, dx: number, dy = 0): Step => on(id, (l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } }));
const glued = (id: string, type: string): Step => on(id, (l) => ({ ...l, look: { ...l.look, glue: { ...l.look.glue, type: type as never, amount: 0.9, mess: 0.9 } } }));

/** Six squares that lie over one another on a card that lets them stick out. */
function card(): Project {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  // (half as wide and high as a card is: what is kept does not go by its size)
  p.canvas = { ...p.canvas, widthPx: Math.round(p.canvas.widthPx / 2), heightPx: Math.round(p.canvas.heightPx / 2) };
  const { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'kept';
  p.background = { ...p.background, overEdge: 'out' };
  p.layers = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => {
    const l = createShapeLayer(p, i % 2 ? 'star' : 'rect', '#c03028') as ShapeLayer;
    return { ...l, id, seed: 10 + i, width: 0.3 * W, height: 0.3 * W, transform: { ...l.transform, x: (0.25 + 0.1 * i) * W, y: (0.3 + 0.07 * i) * H, scale: 1, rotation: 0 } };
  });
  setSeededRandom(null);
  return p;
}

/** Every sheet's mesh, to the bit: the first that differs, or null. */
function differs(a: Scene3D, b: Scene3D): string | null {
  if (a.sheets.length !== b.sheets.length) return `${a.sheets.length} sheets, not ${b.sheets.length}`;
  for (let s = 0; s < a.sheets.length; s++) {
    const x = a.sheets[s], y = b.sheets[s];
    if (x.id !== y.id) return `sheet ${s}: ${x.id}, not ${y.id}`;
    const same = (u: ArrayLike<number>, v: ArrayLike<number>) => u.length === v.length && Array.prototype.every.call(u, (q: number, i: number) => Object.is(q, v[i]));
    if (!same(x.mesh.position, y.mesh.position) || !same(x.mesh.index, y.mesh.index)) return `sheet ${x.id}`;
  }
  return null;
}

describe('the cover of a kept top', () => {
  it('moves, turns, order, hiding, glue, room, a photo between and undo: each build as a new builder makes it', async () => {
    const W = card().canvas.widthPx;
    const steps: [string, Step][] = [
      ['moved', by('b', 30, 12)],
      ['turned', on('c', (l) => ({ ...l, transform: { ...l.transform, rotation: 20 } }))],
      ['order', (p) => ({ ...p, updatedAt: p.updatedAt + 1, layers: [p.layers[0], p.layers[3], p.layers[2], p.layers[1], p.layers[4], p.layers[5]] })],
      ['hidden', on('a', (l) => ({ ...l, visible: false }))],
      ['glue on', glued('e', 'pva')],
      ['over the edge', by('d', 0.6 * W)],
      ['photo', (p) => p],
      ['after the photo', (p) => p],
      ['glue off', glued('e', 'none')],
      ['back in', by('d', -0.6 * W)],
    ];
    const B = new SceneBuilder();
    let p = card();
    const states: Project[] = [], anew = new Map<Project, Scene3D>();
    const check = async (what: string, q: Project, photo = false) => {
      for (const l of q.layers) await E.engine.builder.ensure(q, l);
      const input = E.engine.renderInput(q), opts = photo ? { photo: LIFE } : {};
      // (what a new builder makes of the very same card on the way back was made on the way there)
      const kept = B.build(input, opts), fresh = (!photo && anew.get(q)) || new SceneBuilder().build(input, opts);
      if (!photo) anew.set(q, fresh);
      expect(differs(kept, fresh), what).toBeNull();
      return kept;
    };
    await check('first', p);
    for (const [what, step] of steps) {
      p = step(p);
      states.push(p);
      const s = await check(what, p, what === 'photo');
      if (what === 'over the edge') expect(s.roomMm, 'room').toBeGreaterThan(0);
    }
    // undo, step by step, and once more a photo on the way
    for (let i = states.length - 2; i >= 0; i--) await check(`undo to ${steps[i][0]}`, states[i], i === 3);
  }, 400000);
});
