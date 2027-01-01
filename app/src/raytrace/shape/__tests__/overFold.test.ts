/** In a photo too what lies over the fold of a card is on the other leaf past it (Project.crossedAs), and its paper and light go by that leaf; a card without the mark is as it was. In 3D paper: ui/pages/card3d/__tests__/overFold.test.ts. */
import { beforeAll, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { strandOf } from '../../../craftbox/strandOf';
import { createProject, createShapeLayer } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, type Scene3D } from '../../../three/scene3d';
import type { V3 } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { ACROSS, acrossAt, beforeCrease } from '../../../ui/pages/card3d/overFold';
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

const MM = 100 / 25.4, W = 70, H = 60;
async function photographed(fold: FoldKind, page: PageId, pose: 'open' | 'standing', marked = true) {
  const made = createProject({ dpi: 100 });
  let p: Project = { ...made, id: 'over', canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  if (!marked) delete p.crossedAs;
  p = switchPage(foldCard(p, fold), page);
  const long = fold === 'side' ? W : H, at = (a: number, s: number): [number, number] => { const q = (fold === 'side' ? page === 'inside-left' || page === 'back' : page === 'inside-left') ? long - a : a; return fold === 'side' ? [q * MM, s * MM] : [s * MM, q * MM]; };
  const path = Array.from({ length: 41 }, (_, k) => at(22 - 1.1 * k, 15)), [x, y] = path[0], s = createShapeLayer(p, 'rect', '#c33'), [cx, cy] = at(2, 40), [w, h] = fold === 'side' ? [40, 14] : [14, 40];
  p = { ...p, layers: [{ ...createCraftLayer('yarn', x, y, { yarn: 'cord', sizeMm: 2, seed: 5, path: path.map(([a, b]) => [a - x, b - y]) }), id: 'cord' }, { ...s, id: 'sheet', seed: 4, width: w * MM, height: h * MM, transform: { ...s.transform, x: cx, y: cy, rotation: 0 } }] };
  const of = Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>, inputs = await build(PAGE_IDS.map((q) => of[q])), scenes = Object.fromEntries(PAGE_IDS.map((q, i) => [q, buildScene3D(inputs[i], { photo: LIFE, flat: true })])) as Pages<Scene3D>;
  const card: FoldedCard = { book: { ...bookFrom(of, fold, scenes, null), fine: true }, scenes, inputs: {} as FoldedCard['inputs'] }, stood = stand(p, card, { pose, fold }, 2), input = inputs[PAGE_IDS.indexOf(page)];
  const rt = fromScene3D(scenes[page], { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 300, height: 300 }, yarn: new Map(input.layers.flatMap((rl) => { const q = strandOf(input, rl); return q ? [[rl.layer.id, q] as const] : []; })) });
  const flat = rt.meshes.map((m) => ({ positions: m.positions, indices: m.indices, id: m.layerId ?? m.body }));
  for (const _ of bend(rt, card, stood, page));
  /** How far each point of a layer that is well past the fold is from where the other leaf has that place, at the same height. */
  const off = (id: string): number[] => {
    const out: number[] = [], q: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
    flat.forEach((m, i) => {
      if (m.id !== id) return;
      const P = m.positions, now = rt.meshes[i].positions;
      for (let k = 0; k < P.length; k += 3) {
        if (beforeCrease(card.book, page, P[k], -P[k + 1]) > -9) continue;
        const [ax, ay] = acrossAt(card.book, page, P[k], -P[k + 1]);
        stood.place[ACROSS[page]](ax, -ay, P[k + 2], 0, 0, 1, q, n);
        out.push(Math.hypot(now[k] - q[0], now[k + 1] - q[1], now[k + 2] - q[2]));
      }
    });
    return out;
  };
  return { rt, flat, off };
}

it.each([['side', 'inside-right', 'standing'], ['side', 'back', 'standing'], ['side', 'inside-right', 'open'], ['top', 'inside-right', 'standing'], ['side', 'inside-left', 'standing']] as const)('fold at the %s, on %s, %s: cord and paper are on the other leaf past the fold', async (fold, page, pose) => {
  const { rt, flat, off } = await photographed(fold, page, pose);
  for (const id of ['cord', 'sheet']) {
    const far = off(id);
    expect(far.length, id).toBeGreaterThan(20);
    expect(Math.max(...far), id).toBeLessThan(0.05);
  }
  // (the part past the fold is a body of its own, with the same points and the axes of that leaf; no triangle is lost)
  const more = rt.meshes.slice(flat.length);
  expect(more.length).toBeGreaterThan(1);
  for (const m of more) expect(rt.materials[m.material].leaf).not.toEqual(rt.materials[0].leaf);
  const count = (l: readonly { indices: Uint32Array }[]): number => l.reduce((a, m) => a + m.indices.length, 0);
  expect(count(rt.meshes)).toBe(count(flat));
}, 120_000);

it('without the mark a cord goes straight on, and paper is cut off at the fold', async () => {
  const { rt, flat, off } = await photographed('side', 'inside-right', 'standing', false);
  expect(Math.max(...off('cord'))).toBeGreaterThan(8);
  expect(off('sheet')).toEqual([]);
  expect(rt.meshes.length).toBe(flat.length);
}, 120_000);
