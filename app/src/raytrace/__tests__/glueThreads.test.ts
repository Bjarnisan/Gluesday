/**
 * GLU-162: a photo draws the long threads of new hot glue on pieces as the other views do (pale), not as clear glue, which
 * hardly shows. Glue on the bare card keeps the threads it has.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { crossCard } from '../../harness/scenes/glueCross';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import { isGlueMesh } from '../../three/scene3d/glueMesh';
import { fromScene3D } from '../fromScene3d';
import type { RtScene } from '../scene';
import { LIFE } from '../shape/life';

let engine: typeof import('../../engine/Engine')['engine'];

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  ({ engine } = await import('../../engine/Engine'));
  engine.builder.setWorkers(false);
}, 90000);

async function photoOf(q: string): Promise<{ sc: Scene3D; pale: number; own: number }> {
  const p = crossCard(new URLSearchParams(q));
  for (const l of p.layers) await engine.builder.ensure(p, l);
  const sc = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE });
  const rt: RtScene = fromScene3D(sc, { quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
  const glue = sc.solids.filter((s) => s.kind === 'glue');
  const thread = glue.find((s) => isGlueMesh(s.mesh) && s.mesh.look === 'thread');
  expect(thread, 'the card has a long thread').toBeDefined();
  // the thread's solid is in the photo when a mesh with as many points is
  const size = thread!.mesh.position.length;
  const own = Math.max(0, ...glue.flatMap((s) => (isGlueMesh(s.mesh) ? (s.mesh.strands ?? []).map((t) => Math.hypot(t[0][0] - t[t.length - 1][0], t[0][1] - t[t.length - 1][1])) : [])));
  return { sc, pale: rt.meshes.filter((m) => m.positions.length === size && m.indices.length === thread!.mesh.index.length).length, own };
}

describe('the long threads of hot glue in a photo', { timeout: 120000 }, () => {
  it('are the pale ones where new glue lies on a piece', async () => {
    const on = await photoOf('flat=1&skill=0.5');
    expect(on.sc.solids.some((s) => isGlueMesh(s.mesh) && s.mesh.sim)).toBe(true);
    expect(on.pale).toBe(1);
    expect(on.own).toBeLessThan(5);
  });
  it('stay what they were on the bare card', async () => {
    const bare = await photoOf('flat=1&pieces=0&skill=0.5');
    expect(bare.pale).toBe(0);
    expect(bare.own).toBeGreaterThan(5);
  });
});
