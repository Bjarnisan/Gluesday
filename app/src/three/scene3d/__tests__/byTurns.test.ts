/** A builder that is asked for two cards by turns gives each what it gives it alone: here one on which a sheet lies over the fold (SceneBuilder.area), and a plain one. */
import { beforeAll, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import { foldCard, pageProject, switchPage } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { SceneBuilder, type Scene3D } from '..';

let build: (p: Project[]) => Promise<RenderInput[]>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = (p) => E.engine.renderInputs(p);
}, 120_000);

const MM = 100 / 25.4, W = 70, H = 60;
const card = (id: string): Project => {
  const made = createProject({ dpi: 100 });
  return { ...made, id, canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
};
const withSheet = (p: Project, x: number): Project => {
  const s = createShapeLayer(p, 'rect', '#c33');
  return { ...p, layers: [{ ...s, id: 'sheet', seed: 4, width: 40 * MM, height: 14 * MM, transform: { ...s.transform, x: x * MM, y: 30 * MM } }] } as Project;
};
const points = (s: Scene3D): number[][] => s.sheets.map((m) => Array.from(m.mesh.position));
const leftmost = (s: Scene3D): number => Math.min(...s.sheets.filter((m) => m.layerId === 'sheet').flatMap((m) => Array.from(m.mesh.position).filter((_, i) => i % 3 === 0)));

it('a sheet over the fold is whole although a plain card is built in every pause', async () => {
  const over = pageProject(withSheet(switchPage(foldCard(card('over'), 'side'), 'inside-right'), 2), 'inside-right'), plain = withSheet(card('plain'), 2);
  const [a, b] = await build([over, plain]), alone = new SceneBuilder().build(a), plainAlone = new SceneBuilder().build(b);
  expect(leftmost(alone)).toBeLessThan(-10);
  expect(leftmost(plainAlone)).toBeGreaterThan(-0.5);
  const both = new SceneBuilder(), A = both.buildSteps(a), B = both.buildSteps(b);
  let ra = A.next(), rb = B.next(), turns = 0;
  while (!ra.done || !rb.done) {
    if (!ra.done) ra = A.next();
    if (!rb.done) rb = B.next();
    turns++;
  }
  expect(turns).toBeGreaterThan(3);
  expect(points(ra.value as Scene3D)).toEqual(points(alone));
  expect(points(rb.value as Scene3D)).toEqual(points(plainAlone));
}, 120_000);
