/** What lies over the fold of a card goes on over the other leaf, whatever the angle (Project.crossedAs, overFold.ts, docs/research/OVER_FOLD.md), and a card without the mark is as it was. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../../../craftbox/model';
import { createProject, createShapeLayer, createTapeLayer } from '../../../../model/factory';
import { foldCard, overTheFold, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../../../../model/pages';
import type { Layer, Project } from '../../../../model/types';
import { toNewestLook } from '../../../../project/newestLook';
import type { RenderInput } from '../../../../render/contracts';
import { buildScene3D, type Scene3D } from '../../../../three/scene3d';
import { placedPages, poseBook, type Book, type V3 } from '../book';
import { bookFrom } from '../folded';
import { ACROSS, beforeCrease, bendsAt, bridgeMm } from '../overFold';

let build: (p: Project[]) => Promise<RenderInput[]>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = (p) => E.engine.renderInputs(p);
}, 120_000);

const MM = 100 / 25.4, W = 80, H = 90, T = 0.3;
/** On one page: a cord, a button, a sheet of paper, one of card and a strip of tape, all from 30 mm before the fold to some way past it. */
function card(fold: FoldKind, page: PageId, marked = true): Project {
  const made = createProject({ dpi: 100 });
  let p: Project = { ...made, id: 'over', canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  if (!marked) delete p.crossedAs;
  p = switchPage(foldCard(p, fold), page);
  // (a: mm from the fold, s: mm along it)
  const at = (a: number, s: number): [number, number] => (fold === 'side' ? [page === 'inside-left' || page === 'back' ? W - a : a, s] : [s, page === 'inside-left' ? H - a : a]).map((v) => v * MM) as [number, number];
  const path = (s: number): [number, number][] => Array.from({ length: 41 }, (_, k) => at(30 - 1.25 * k, s)), [x, y] = path(12)[0];
  const sheet = (id: string, s: number, type: string): Layer => { const q = createShapeLayer(p, 'rect', '#c33'), [cx, cy] = at(4, s), [w, h] = fold === 'side' ? [44, 12] : [12, 44]; return { ...q, id, seed: 4, width: w * MM, height: h * MM, transform: { ...q.transform, x: cx, y: cy, rotation: 0 }, look: { ...q.look, cut: { ...q.look?.cut, skill: 1 }, paper: { ...q.look?.paper, type } } } as Layer; };
  const [tx, ty] = at(2, 66), tape = createTapeLayer(p, tx, ty, fold === 'side' ? 0 : Math.PI / 2);
  p = { ...p, layers: [{ ...createCraftLayer('yarn', x, y, { yarn: 'cord', sizeMm: 2, seed: 5, path: path(12).map(([a, b]) => [a - x, b - y]) }), id: 'cord' }, sheet('thin', 30, 'tissue'), sheet('card', 48, 'cardstock'), { ...tape, id: 'tape', lengthMm: 40, widthMm: 8 } as Layer] };
  return p;
}
async function posed(p: Project, fold: FoldKind, theta: number, stand = 0): Promise<{ scene: Scene3D; book: Book }> {
  const of = PAGE_IDS.map((page) => pageProject(p, page)), inputs = await build(of), scenes = Object.fromEntries(PAGE_IDS.map((page, i) => [page, buildScene3D(inputs[i], { flat: true })])) as Record<PageId, Scene3D>;
  const book = bookFrom(Object.fromEntries(PAGE_IDS.map((page, i) => [page, of[i]])) as Record<PageId, Project>, fold, scenes, null, () => null);
  delete book.bend;
  return { scene: poseBook(book, { theta, lag: 0, stand, flip: 0, still: true }, `k${theta}|${stand}`).scene, book };
}
/** Of every point of a layer that is more than `far` mm past the fold on its page: how much higher or lower it stands over the other leaf than, lying flat, over its own page. */
function overOther({ scene, book }: { scene: Scene3D; book: Book }, page: PageId, id: string, theta: number, far: number): number[] {
  const leaf = placedPages(book, { theta, lag: 0, stand: 0, flip: 0 })(ACROSS[page]), p: V3 = [0, 0, 0], n: V3 = [0, 0, 0], out: number[] = [];
  leaf(W / 2, -H / 2, 0, 0, 0, 1, p, n);
  const flat = [...book.pages[page].sheets.slice(1), ...book.pages[page].solids].filter((s) => s.layerId === id), now = [...scene.sheets, ...scene.solids].filter((s) => s.layerId === id && !s.id.endsWith('~over the fold'));
  expect(now.length, id).toBe(flat.length);
  now.forEach((s, i) => { const a = flat[i].mesh.position, b = s.mesh.position; for (let k = 0; k < a.length; k += 3) if (beforeCrease(book, page, a[k], a[k + 1]) < -far) out.push((b[k] - p[0]) * n[0] + (b[k + 1] - p[1]) * n[1] + (b[k + 2] - p[2]) * n[2] - (a[k + 2] - T)); });
  return out;
}
const PAST = ['cord', 'thin', 'card', 'tape'];

describe.each(['side', 'top'] as const)('a card with its fold at the %s', (fold) => {
  it.each(PAGE_IDS)('%s: cord, paper, card and tape lie on the other leaf past it, lying open, half open and nearly shut', async (page) => {
    const p = card(fold, page);
    for (const theta of [Math.PI, 1.75, 0.6]) {
      const made = await posed(p, fold, theta);
      for (const id of PAST) {
        const high = overOther(made, page, id, theta, 9);
        expect(high.length, `${id} reaches over`).toBeGreaterThan(10);
        // (the valley at the fold: some tenths)
        expect(Math.max(...high.map(Math.abs)), `${id} at ${theta}`).toBeLessThan(0.55);
      }
    }
  }, 120_000);
});

it('without the mark a cord on the right page goes straight on through the left leaf, and paper ends at the fold', async () => {
  const p = card('side', 'inside-right', false), made = await posed(p, 'side', 1.75), high = overOther(made, 'inside-right', 'cord', 1.75, 9);
  expect(Math.max(...high.map(Math.abs))).toBeGreaterThan(8);
  expect(overOther(made, 'inside-right', 'thin', 1.75, 3)).toEqual([]);
  expect(made.book.bridges).toBeUndefined();
});

it('near the fold it is one smooth piece: no step, and card spans the corner where tissue follows it', async () => {
  const p = card('side', 'inside-right'), { scene, book } = await posed(p, 'side', 1.75);
  const leafs = placedPages(book, { theta: 1.75, lag: 0, stand: 0, flip: 0 }), q: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  leafs('inside-right')(0, -48, 0, 0, 0, 1, q, n);
  const gap = (id: string): number => { const of = (q: { layerId: string | null; material: { decal: unknown } }): boolean => q.layerId === id && !q.material.decal, m = scene.sheets.find(of)!.mesh, src = book.pages['inside-right'].sheets.find(of)!.mesh.position; let least = Infinity; for (let k = 0; k < m.position.length; k += 3) if (Math.abs(src[k]) < 0.8) least = Math.min(least, Math.hypot(m.position[k] - q[0], m.position[k + 2] - q[2])); return least; };
  expect(gap('card')).toBeGreaterThan(gap('thin') + 0.8);
  for (const s of [...scene.sheets, ...scene.solids]) {
    const src = [...book.pages['inside-right'].sheets, ...book.pages['inside-right'].solids].find((o) => o.id === s.id && o.layerId === s.layerId);
    if (!src || !s.layerId || s.layerId === 'cord') continue;
    const a = src.mesh.position, b = s.mesh.position, I = s.mesh.index;
    for (let k = 0; k < I.length; k++) { const u = I[k], v = I[k - (k % 3) + ((k + 1) % 3)], was = Math.hypot(a[3 * u] - a[3 * v], a[3 * u + 1] - a[3 * v + 1], a[3 * u + 2] - a[3 * v + 2]), is = Math.hypot(b[3 * u] - b[3 * v], b[3 * u + 1] - b[3 * v + 1], b[3 * u + 2] - b[3 * v + 2]); if (is > 1.6 * was + 0.5) throw new Error(`${s.layerId}: an edge of ${was.toFixed(2)} mm is ${is.toFixed(2)}`); }
  }
});

it('new cards have the mark, an old one gets it by Update card, and is told of it only when something lies there', () => {
  expect(createProject({}).crossedAs).toBe(1);
  const old = card('side', 'inside-right', false);
  expect(toNewestLook(old).crossedAs).toBe(1);
  expect(overTheFold(old)).toBe(true);
  expect(overTheFold({ ...old, layers: [] })).toBe(false);
  expect(bridgeMm(old, old.layers[2])).toBeGreaterThan(2 * bridgeMm(old, old.layers[1]));
});

it('a piece that ends short of the fold lies flat on its page as ever, and one that just reaches over it bends no wider than that', async () => {
  const p = card('side', 'inside-right'), { book } = await posed(p, 'side', 1.75), right = book.pages['inside-right'], crease = -beforeCrease(book, 'inside-right', 0, -48);
  const at = (past: number): number => { const s = right.sheets.find((q) => q.layerId === 'card' && !q.material.decal)!; return bendsAt({ ...book, pages: { ...book.pages, 'inside-right': { ...right, sheets: [{ ...s, mesh: { ...s.mesh, position: Float32Array.from([30, -48, T, crease - past, -48, T, 20, -40, T]) } }] } } }, 'inside-right', 'card'); };
  expect(at(-1)).toBe(0);
  expect(at(2)).toBeCloseTo(2, 4);
  expect(at(20)).toBe(bridgeMm(p, p.layers.find((l) => l.id === 'card')!));
});
