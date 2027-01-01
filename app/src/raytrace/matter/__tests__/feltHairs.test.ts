/** The hairs of felt in a photo are of the colour the piece was given: a green piece had the red of the paper's usual colour all round its edge. */
import { expect, it } from 'vitest';
import type { ShapeLayer } from '../../../model/types';
import { fromScene3D } from '../../fromScene3d';

it.each([['green', '#2e6b3c', 1], ['blue', '#2f5fa8', 2], ['red', '#bc1d30', 0]] as const)('felt of %s has hairs of that colour', async (_, color, most) => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  g.requestAnimationFrame ??= () => 0;
  const [{ engine }, F, { SceneBuilder }, { LIFE }] = await Promise.all([import('../../../engine/Engine'), import('../../../model/factory'), import('../../../three/scene3d'), import('../../shape/life')]);
  engine.builder.setWorkers(false);
  const p = F.createProject({ dpi: 60 }), l = F.createShapeLayer(p, 'rect', color) as ShapeLayer;
  l.width = l.height = 40;
  l.look = { ...l.look, paper: { ...l.look?.paper, type: 'felt' } };
  p.layers = [l];
  await engine.builder.ensure(p, l);
  const scene = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE });
  const rt = (felt: Set<string>) => fromScene3D(scene, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1, films: new Map(), quality: 'photo', felt });
  const bare = rt(new Set()), hairy = rt(new Set([l.id]));
  expect(hairy.meshes.length, 'the hairs are a mesh of their own').toBe(bare.meshes.length + 1);
  const sizes = new Set(bare.meshes.map((m) => m.indices.length)), hairs = hairy.meshes.filter((m) => !sizes.has(m.indices.length));
  expect(hairs).toHaveLength(1);
  const c = hairy.materials[hairs[0].material].color;
  expect(c.indexOf(Math.max(...c)), c.join()).toBe(most);
}, 120000);
