/**
 * Threads of a piece glued with hot glue, drawn out of the melt (GlueParams.threadV, GLU-123): a photo draws them in the bead's own clear matter,
 * each grows out of glue that is there, and none is thicker than a hair but at its foot.
 */
import { beforeAll, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { SceneBuilder } from '../../three/scene3d';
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

async function photoOf(seed: number, threadV?: 1) {
  const base = createProject({ dpi: 200 }), mm = 200 / 25.4, p: Project = { ...base, canvas: { ...base.canvas, widthPx: Math.round(60 * mm), heightPx: Math.round(45 * mm) } }, l = createShapeLayer(p, 'rect', '#efe9dc');
  // (the mark comes with drawV 11, model/look.ts: a piece of before has neither)
  p.layers = [{ ...l, drawV: threadV ? l.drawV : 10, id: 'p1', seed, width: 30 * mm, height: 24 * mm, transform: { ...l.transform, x: 26 * mm, y: 24 * mm, scale: 1, rotation: 0.05 }, look: { ...l.look, cut: { ...l.look.cut, skill: 0.2 }, glue: { type: 'hot-glue', mess: 0.9, ...(threadV ? { threadV } : {}) } } }];
  for (const q of p.layers) await engine.builder.ensure(p, q);
  const sc = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE });
  const rt = fromScene3D(sc, { quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
  return { rt, glue: sc.solids.flatMap((s) => (isGlueMesh(s.mesh) ? [s.mesh] : [])) };
}

it('are clear glue in a photo, thin, and each begins in glue', async () => {
  for (const seed of [5, 6]) {
    const { rt, glue } = await photoOf(seed, 1), hair = glue.find((m) => m.look === 'thread')!;
    expect(hair.strands!.length).toBeGreaterThan(1);
    const drawn = rt.meshes.filter((m) => m.uvs?.[1] !== undefined && m.uvs[1] >= THREAD);
    expect(drawn.length).toBe(1);
    expect(rt.materials[drawn[0].material].matter).toBe('glue-hot');
    // (hardly milkier than the bead)
    for (let i = 1; i < drawn[0].uvs!.length; i += 2) expect(drawn[0].uvs![i] - THREAD).toBeLessThan(6);
    // (and not the other views' white solid as well)
    expect(rt.meshes.some((m) => m.positions.length === hair.position.length && m.indices.length === hair.index.length)).toBe(false);
    for (const t of hair.strands!) {
      const far = t.map((_, i) => (i ? Math.hypot(t[i][0] - t[0][0], t[i][1] - t[0][1]) : 0));
      t.forEach((q, i) => { if (far[i] > 2) expect(2 * q[3]).toBeLessThanOrEqual(0.16); });
      expect(2 * t[t.length - 1][3]).toBeLessThan(0.04);
    }
  }
}, 120000);
it('stay as they were without the mark', async () => {
  const { rt, glue } = await photoOf(5), hair = glue.find((m) => m.look === 'thread')!;
  expect(hair.strands).toBeUndefined();
  expect(rt.meshes.some((m) => m.positions.length === hair.position.length && m.indices.length === hair.index.length)).toBe(true);
}, 120000);
