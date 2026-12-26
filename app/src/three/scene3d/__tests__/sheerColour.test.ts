/** A see-through piece is in 3D paper the colour one chose (three/material colours what comes through it by the sheet's face colour). */
import { beforeAll, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { ShapeLayer } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder } from '..';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

it('a blue piece of tissue paper has a blue face, not the pink of the paper', async () => {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 });
  const l = createShapeLayer(p, 'rect', '#2f66b0') as ShapeLayer;
  p.layers = [{ ...l, id: 'piece', look: { ...l.look, paper: { ...l.look.paper, type: 'tissue' } } }];
  setSeededRandom(null);
  await E.engine.builder.ensure(p, p.layers[0]);
  const sheet = new SceneBuilder().build(E.engine.renderInput(p), {}).sheets.find((s) => s.id.startsWith('piece/') && s.kind === 'paper')!;
  const [r, g, b] = sheet.material.faceColor;
  expect(b).toBeGreaterThan(3 * r);
  expect(b).toBeGreaterThan(2 * g);
});
