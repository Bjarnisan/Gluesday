/**
 * GLU-168: a photo draws the long threads of new hot glue as they are: thick and clear where they
 * leave it, drawn out thin and pale. As clear hairs of even width they hardly show. Glue saved without the mark keeps the threads it has.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { crossCard } from '../../harness/scenes/glueCross';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import { isGlueMesh } from '../../three/scene3d/glueMesh';
import { fromScene3D } from '../fromScene3d';
import { THREAD } from '../matter/field';
import { LIFE } from '../shape/life';

let engine: typeof import('../../engine/Engine')['engine'];

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  ({ engine } = await import('../../engine/Engine'));
  engine.builder.setWorkers(false);
}, 90000);

/** `long`: the long threads that a photo draws in the glue, points x, y, z, radius and how milky; `live`: is the other views' thread in the photo? `milk`: the most any drawn thread has. */
async function photoOf(q: string): Promise<{ sc: Scene3D; long: number[][][]; live: boolean; milk: number }> {
  const p = crossCard(new URLSearchParams(q));
  for (const l of p.layers) await engine.builder.ensure(p, l);
  const sc = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE });
  const rt = fromScene3D(sc, { quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
  const glue = sc.solids.flatMap((s) => (isGlueMesh(s.mesh) ? [s.mesh] : [])), thread = glue.find((m) => m.look === 'thread');
  expect(thread, 'the card has a long thread').toBeDefined();
  const long = glue.flatMap((m) => m.strands ?? []).filter((t) => Math.hypot(t[0][0] - t[t.length - 1][0], t[0][1] - t[t.length - 1][1]) > 5);
  let milk = 0;
  for (const m of rt.meshes) if (m.uvs && rt.materials[m.material].matter === 'glue-hot') for (let i = 1; i < m.uvs.length; i += 2) if (m.uvs[i] > 50) milk = Math.max(milk, (m.uvs[i] - THREAD) / 100);
  return { sc, long, milk, live: rt.meshes.some((m) => m.positions.length === thread!.position.length && m.indices.length === thread!.index.length) };
}

describe('the long threads of hot glue in a photo', { timeout: 120000 }, () => {
  it.each([['on a piece', 'flat=1'], ['with nothing on or under it', 'flat=1&pieces=0']])('new glue %s: thick and clear where they leave it, thin and pale at the end', async (_, q) => {
    const on = await photoOf(`${q}&skill=0.5`);
    expect(on.live).toBe(false);
    expect(on.long.length).toBeGreaterThan(0);
    for (const t of on.long) {
      const r = t.map((p) => p[3]), mid = r[r.length >> 1];
      expect(r[0]).toBe(Math.max(...r));
      expect(r[0]).toBeGreaterThan(1.5 * mid);
      expect(2 * mid).toBeGreaterThan(0.13);
      expect(r[r.length - 1]).toBeLessThan(0.5 * mid);
      expect(t[0][4]).toBe(0);
      expect(t[t.length - 1][4]).toBeGreaterThan(0.3);
    }
    expect(on.milk).toBeGreaterThan(0.3);
  });
  it('without the mark, on the bare card: hairs of even width and no milk of their own, as they were', async () => {
    const old = await photoOf('flat=1&pieces=0&over=0&skill=0.5');
    expect(old.live).toBe(false);
    expect(old.long.length).toBeGreaterThan(0);
    for (const t of old.long) { expect(new Set(t.map((p) => p[3])).size).toBe(1); expect(t.every((p) => p.length === 4)).toBe(true); }
    expect(old.milk).toBe(0);
  });
  it('without the mark, on a piece: the other views\' thread, as it was', async () => {
    const old = await photoOf('flat=1&over=0&skill=0.5');
    expect(old.live).toBe(true);
    expect(old.long).toEqual([]);
  });
  it('one that runs over the edge of a piece hangs down from it, with no step', async () => {
    const down = (await photoOf('flat=1&skill=0')).long.filter((t) => Math.max(...t.map((p) => p[2])) - Math.min(...t.map((p) => p[2])) > 1.5);
    expect(down.length).toBeGreaterThan(0);
    for (const t of down) for (let i = 1; i < t.length; i++) expect(Math.abs(t[i][2] - t[i - 1][2])).toBeLessThan(0.35);
  });
});