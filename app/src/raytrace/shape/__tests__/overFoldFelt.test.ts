/** Felt and a cord with a bow over the fold of a card: what each of them has of its own holds on the other leaf too (LayerBase.bentV, CraftLayer.knotV, Project.crossedAs). */
import { beforeAll, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { strandOf } from '../../../craftbox/strandOf';
import { createProject, createShapeLayer } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, switchPage, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, type Scene3D } from '../../../three/scene3d';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { beforeCrease } from '../../../ui/pages/card3d/overFold';
import { fromScene3D } from '../../fromScene3d';
import { LIFE } from '../life';
import { bend, stand, type FoldedCard, type Pages } from '../standing';

let build: (p: Project[]) => Promise<RenderInput[]>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = (p) => E.engine.renderInputs(p);
}, 120_000);

const MM = 100 / 25.4, W = 80, H = 90;
it('in a photo of the standing card the face of felt past the fold is a bent face still, and the bow is on the other leaf with its knot', async () => {
  const made = createProject({ dpi: 100 }), page: PageId = 'inside-right';
  let p: Project = switchPage(foldCard({ ...made, id: 'felt', canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } }, 'side'), page);
  const s = createShapeLayer(p, 'rect', '#3f7d4c'), cord = createCraftLayer('yarn', 40 * MM, 65 * MM, { yarn: 'cord', sizeMm: 2, seed: 5, path: Array.from({ length: 53 }, (_, k): [number, number] => [-k * MM, 0]) });
  p = { ...p, layers: [{ ...s, id: 'felt', seed: 4, width: 50 * MM, height: 24 * MM, transform: { ...s.transform, x: 2 * MM, y: 30 * MM }, look: { ...s.look, paper: { ...s.look?.paper, type: 'felt' } } }, { ...cord, id: 'cord', look: { cut: { skill: 0.95 } } }] as Project['layers'] };
  const of = Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>, inputs = await build(PAGE_IDS.map((q) => of[q])), scenes = Object.fromEntries(PAGE_IDS.map((q, i) => [q, buildScene3D(inputs[i], { photo: LIFE, flat: true })])) as Pages<Scene3D>;
  const card: FoldedCard = { book: { ...bookFrom(of, 'side', scenes, null), fine: true }, scenes, inputs: {} as FoldedCard['inputs'] }, stood = stand(p, card, { pose: 'standing', fold: 'side' }, 2), input = inputs[PAGE_IDS.indexOf(page)], lines = strandOf(input, input.layers.find((l) => l.layer.id === 'cord')!)!;
  const rt = fromScene3D(scenes[page], { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 300, height: 300 }, felt: new Set(['felt']), yarn: new Map([['cord', lines]]) } as Parameters<typeof fromScene3D>[1]), flat = rt.meshes.length;
  const turns = lines.lines().filter((l) => l.wound && l.shut?.[0] && l.shut[1]);
  expect(turns).toHaveLength(2);
  expect(turns.some((l) => l.pts.every(([x, y]) => beforeCrease(card.book, page, ...lines.to(x, y)) < -8))).toBe(true);
  for (const _ of bend(rt, card, stood, page));
  const more = rt.meshes.slice(flat).map((m) => rt.materials[m.material]), felt = more.filter((m) => m.matter === 'felted');
  // (its face and its cut side; the face knows that it is bent)
  expect(felt.some((m) => m.bentFace)).toBe(true);
  expect(felt.every((m) => m.leaf)).toBe(true);
  expect(more.length).toBeGreaterThan(felt.length);
}, 120_000);
