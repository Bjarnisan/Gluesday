/** Paper and tape go over the fold of a card with a shape or a torn or burnt edge too, and end at the edge of the other leaf (cut/hinge.ts bothLeaves, rim.ts wideRim, Project.crossedAs). */
import { beforeAll, describe, expect, it } from 'vitest';
import { foldSide } from '../../../model/cardShapes';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { foldCard, HINGE_EDGE, pageProject, switchPage, type FoldKind, type PageId } from '../../../model/pages';
import type { Background, Layer, Project } from '../../../model/types';
import { LIFE } from '../../../raytrace/shape/life';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, type Scene3D } from '..';
import { rimOf, wideRim } from '../rim';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const MM = 100 / 25.4, W = 80, H = 90;
const EDGES: Record<string, Partial<Background>> = { heart: { shape: { v: 1, kind: 'heart' } as Background['shape'] }, stamp: { shape: { v: 1, kind: 'stamp' } as Background['shape'] }, torn: { edge: 'torn' }, burnt: { edge: 'burned' }, scissors: { edge: 'scissors' }, clean: {} };
/** A wide sheet and a strip of tape over the fold of one page, and a small sheet that ends before it. `far`: the sheet reaches so far over, mm. */
function card(edge: string, fold: FoldKind, page: PageId, marked = true, far = 24): Project {
  const made = createProject({ dpi: 100 });
  let p: Project = { ...made, id: 'leaves', canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) }, background: { ...made.background, ...EDGES[edge] } };
  if (!marked) delete p.crossedAs;
  p = switchPage(foldCard(p, fold), page);
  const e = HINGE_EDGE[fold][page], side = fold === 'side', long = far + 20, mid = (20 - far) / 2, s = side ? 36 : 26;
  const at = (a: number, b: number): [number, number] => (e === 'left' ? [a, b] : e === 'right' ? [W - a, b] : e === 'top' ? [b, a] : [b, H - a]).map((v) => v * MM) as [number, number];
  const sheet = (id: string, a: number, b: number, l: number, t: number): Layer => { const q = createShapeLayer(p, 'rect', '#c33'), [x, y] = at(a, b); return { ...q, id, seed: 4, width: (side ? l : t) * MM, height: (side ? t : l) * MM, transform: { ...q.transform, x, y }, look: { ...q.look, cut: { ...q.look?.cut, skill: 1 } } } as Layer; };
  // (a heart's two leaves hold together only on a few mm)
  const [tx, ty] = at(0, s + (edge === 'heart' ? 0 : 12));
  return { ...p, layers: [sheet('over', mid, s, long, 10), sheet('near', 22, s, 12, 8), { ...createTapeLayer(p, tx, ty, side ? 0 : Math.PI / 2), id: 'tape', lengthMm: 30, widthMm: 8 } as Layer] };
}
/** How far past the fold a point of a page lies, mm. */
const past = (fold: FoldKind, page: PageId, x: number, y: number): number => [-x, y, x - W, -H - y][foldSide({ fold, page })];
const of = (s: Scene3D, id: string): Scene3D['sheets'][number] => s.sheets.find((q) => q.layerId === id && q.kind !== 'film')!;

describe.each(Object.keys(EDGES))('a card with its edge: %s', (edge) => {
  it.each([['side', 'inside-right'], ['side', 'inside-left'], ['top', 'inside-left'], ['top', 'front'], ['side', 'back']] as [FoldKind, PageId][])('%s fold, %s: what lies over the fold is whole there', async (fold, page) => {
    const p = pageProject(card(edge, fold, page), page), scene = buildScene3D(await build(p), { flat: true });
    for (const [id, reach] of [['over', 23.5], ['tape', 14]] as const) {
      const { position: P, edgeMm: E } = of(scene, id).mesh;
      let most = -Infinity, atFold = 0, inner = 0;
      for (let i = 0; i < E.length; i++) { const d = past(fold, page, P[3 * i], P[3 * i + 1]); most = Math.max(most, d); if (Math.abs(d) < 1.2) { atFold++; inner = Math.max(inner, E[i]); } }
      expect(most, id).toBeGreaterThan(edge === 'heart' ? 8 : reach);
      // (no edge runs along the fold: in the middle of the strip the nearest one is its own side)
      expect(atFold, id).toBeGreaterThan(4);
      if (id === 'over') expect(inner, id).toBeGreaterThan(edge === 'heart' ? 1.5 : 3);
    }
  }, 120_000);
});

it('it ends at the edge of the other leaf, in 3D paper and in photos', async () => {
  for (const edge of ['heart', 'torn', 'burnt']) {
    const p = pageProject(card(edge, 'side', 'inside-right', true, 78), 'inside-right'), input = await build(p), both = wideRim(rimOf(p)!, p.background.past!, p.canvas.widthPx / MM, p.canvas.heightPx / MM);
    for (const scene of [buildScene3D(input, { flat: true }), buildScene3D(input, { photo: LIFE })]) {
      const P = of(scene, 'over').mesh.position;
      let most = 0, out = 0;
      for (let i = 0; i < P.length; i += 3) { most = Math.max(most, -P[i]); out = Math.max(out, -both.inside(P[i], P[i + 1])); }
      expect(most, edge).toBeGreaterThan(60);
      // (a torn edge: each piece tears along a line of its own, near the card's)
      expect(out, edge).toBeLessThan(edge === 'torn' ? 3 : 0.5);
    }
  }
}, 120_000);

it('a card on which nothing goes over, and one from before, is as it was', async () => {
  for (const edge of ['heart', 'torn', 'burnt']) {
    const none = card(edge, 'side', 'inside-right'), q = { ...none, layers: none.layers.filter((l) => l.id === 'near') };
    expect(pageProject(q, 'inside-right').background.past).toBeUndefined();
    const old = pageProject(card(edge, 'side', 'inside-right', false), 'inside-right'), P = of(buildScene3D(await build(old), { flat: true }), 'over').mesh.position;
    expect(old.background.past).toBeUndefined();
    let most = -Infinity;
    for (let i = 0; i < P.length; i += 3) most = Math.max(most, -P[i]);
    expect(most, edge).toBeLessThan(0.5);
  }
  for (const edge of ['deckle', 'pinking'] as const) { const c = card('scissors', 'side', 'inside-right'); expect(pageProject({ ...c, background: { ...c.background, edge } }, 'inside-right').background.past, edge).toBeUndefined(); }
}, 120_000);
