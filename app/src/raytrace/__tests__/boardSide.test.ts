/** The cut side of grey board stands upright in a photo; the leaning side of pale paper (RND-227) made a pale strip along it. Only on a card made since (Project.rimmedAs 2). */
import { beforeAll, expect, it } from 'vitest';
import { MEASURED_GREY_BOARD } from '../../model/measuredPaper';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer, PaperTypeId, Project } from '../../model/types';
import { olderLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { SceneBuilder } from '../../three/scene3d';
import { edgeLookOf } from '../shape/look';
import { LIFE } from '../shape/life';

let engine: typeof import('../../engine/Engine')['engine'];
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  ({ engine } = await import('../../engine/Engine'));
  engine.builder.setWorkers(false);
}, 90000);

function card(type: PaperTypeId, rimmedAs: Project['rimmedAs']): Project {
  const base = createProject({ dpi: 120 }), mm = 120 / 25.4, p: Project = { ...base, canvas: { ...base.canvas, widthPx: Math.round(50 * mm), heightPx: Math.round(40 * mm) } }, l = createShapeLayer(p, 'rect', type === 'greyboard' ? MEASURED_GREY_BOARD : '#f4f0e6');
  if (rimmedAs) p.rimmedAs = rimmedAs;
  else delete p.rimmedAs;
  p.layers = [{ ...l, id: 'b', seed: 9, width: 30 * mm, height: 22 * mm, transform: { ...l.transform, x: 25 * mm, y: 20 * mm, scale: 1 }, look: { ...l.look, paper: { ...l.look?.paper, type, printMode: 'none' } } } as Layer];
  return p;
}
const leans = async (p: Project, builder = new SceneBuilder()): Promise<boolean> => {
  for (const q of p.layers) await engine.builder.ensure(p, q);
  const s = builder.build(engine.renderInput(p), { photo: LIFE }).sheets.find((q) => q.layerId === 'b' && q.kind === 'paper')!;
  return !!edgeLookOf(s)!.lean;
};

it('grey board stands upright, pale paper leans as before', async () => {
  expect(createProject().rimmedAs).toBe(2);
  expect([await leans(card('greyboard', 2)), await leans(card('cardstock', 2))]).toEqual([false, true]);
  // (one saved before keeps its look, also where the same builder makes both, as after "Update the card")
  const one = new SceneBuilder();
  expect([await leans(card('greyboard', 1), one), await leans(card('greyboard', 2), one), await leans(card('greyboard', 1), one)]).toEqual([true, false, true]);
}, 60000);
it('the mark is saved, and only a card with grey board on it is told of the change', () => {
  for (const mark of [undefined, 1, 2] as const) expect(unpackProject(packProject(card('greyboard', mark), [])).project.rimmedAs).toBe(mark);
  const told = (p: Project): boolean => olderLook(p).items.some((i) => i.id === 'boardSide');
  expect([told(card('greyboard', 1)), told(card('cardstock', 1)), told(card('greyboard', 2))]).toEqual([true, false, false]);
});
