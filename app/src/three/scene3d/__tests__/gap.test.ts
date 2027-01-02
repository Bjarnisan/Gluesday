/** What is whole between the leaves of a card that opens, where they part beside the fold (model/cardShapes.ts asPage, cut/hinge.ts spanned), and the straight fold of a card cut with fancy scissors (cut/snippedRect.ts). Both: Project.crossedAs 2. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cardOutline, gapOutline } from '../../../cut/cardOutline';
import { bothLeaves, spanned } from '../../../cut/hinge';
import { snippedRect } from '../../../cut/snippedRect';
import { pointInRing, signedArea, type Ring } from '../../../geometry/polygon';
import { asCut, foldSide, leafOf } from '../../../model/cardShapes';
import { createProject, createShapeLayer } from '../../../model/factory';
import { flatPage, overLayers } from '../../../model/overPage';
import { foldCard, pageProject, PAGE_IDS, switchPage, type FoldKind, type PageId } from '../../../model/pages';
import type { Background, Project } from '../../../model/types';
import type { ScenePose } from '../../../engine/renderModes';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, type Scene3D } from '..';

let E: typeof import('../../../engine/Engine'), build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const MM = 100 / 25.4, W = 80, H = 90, PAGES: [FoldKind, PageId][] = [['side', 'inside-right'], ['side', 'inside-left'], ['top', 'inside-left'], ['top', 'front'], ['side', 'back']];
const blank = (bg: Partial<Background>, fold: FoldKind, mark: 1 | 2 = 2): Project => {
  const made = createProject({ dpi: 100 });
  return foldCard({ ...made, id: 'gap', crossedAs: mark, canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) }, background: { ...made.background, overEdge: 'out', ...bg } }, fold);
};
const shape = (kind: string): Partial<Background> => ({ shape: { v: 1, kind } as Background['shape'] });
/** A strip over the fold of a page, `s` mm down it. */
function strip(p: Project, page: PageId, fold: FoldKind, s: number): Project {
  p = switchPage(p, page);
  const side = foldSide({ fold, page }), q = createShapeLayer(p, 'rect', '#e8b923'), [x, y] = side === 0 ? [0, s] : side === 1 ? [s, 0] : side === 2 ? [W, s] : [s, H], [w, h] = fold === 'side' ? [44, 12] : [12, 44];
  return { ...p, layers: [{ ...q, id: 'over', seed: 4, width: w * MM, height: h * MM, transform: { ...q.transform, x: x * MM, y: y * MM } }] };
}
const area = (s: Scene3D): number => {
  const m = s.sheets.find((q) => q.layerId === 'over' && !q.id.includes('#'))!.mesh, P = m.position, g = m.groups[0];
  let sum = 0;
  for (let i = g.start; i < g.start + g.count; i += 3) { const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]].map((k) => 3 * k); sum += Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1])) / 2; }
  return sum;
};
const inside = (rings: readonly Ring[], x: number, y: number): boolean => rings.reduce((on, r) => on !== pointInRing(x, y, r), false);

it.each(PAGES)('the gap beside the %s fold is filled on %s, the cleft of the heart and what is round it are not', (fold, page) => {
  const p = pageProject(switchPage(blank(shape('heart'), fold), page), page), o = cardOutline(p)!, g = gapOutline(p)!, leaf = leafOf(p)!, { widthPx, heightPx } = p.canvas;
  let filled = 0, lost = 0, over = 0;
  for (let y = 1.5; y < heightPx; y += 3) for (let x = 1.5; x < widthPx; x += 3) {
    const was = inside(o.rings as Ring[], x, y), is = inside(g.rings as Ring[], x, y), far = [x, y, widthPx - x, heightPx - y][foldSide(leaf)];
    if (is && !was) filled++, (over = Math.max(over, far));
    if (was && !is) lost++;
  }
  expect(lost).toBe(0);
  expect(filled).toBeGreaterThan(100);
  // (no further from the fold than the tops of the heart: its own cleft and its far side stay as they are)
  expect(over).toBeLessThan((fold === 'side' ? widthPx : heightPx) * 0.55);
  expect(Math.sign(signedArea(g.rings[0] as Ring))).toBe(Math.sign(signedArea(o.rings[0] as Ring)));
  // (and with the other leaf it is one line: nothing runs along the fold)
  expect(bothLeaves(spanned(o.rings as Ring[], leaf, widthPx, heightPx, o.pxPerMm), leaf, widthPx, heightPx)).toHaveLength(1);
});

it('a card whose leaves do not part has nothing to fill', () => {
  for (const kind of ['rounded', 'stamp']) {
    const p = pageProject(switchPage(blank(shape(kind), 'side'), 'inside-right'), 'inside-right'), sum = (r: readonly Ring[]): number => Math.abs(signedArea(r[0]));
    expect(sum(gapOutline(p)!.rings as Ring[]) / sum(cardOutline(p)!.rings as Ring[]), kind).toBeLessThan(1.02);
  }
});

describe.each(PAGES)('%s fold, %s', (fold, page) => {
  it('a strip that may stick out is whole between the leaves of a heart; one that is trimmed, and one on an older card, is not', async () => {
    const of = async (over: 'out' | 'cut', mark: 1 | 2 = 2): Promise<number> => area(buildScene3D(await build(pageProject(strip(blank({ ...shape('heart'), overEdge: over }, fold, mark), page, fold, fold === 'side' ? 60 : 40), page)), { flat: true }));
    const whole = await of('out'), cut = await of('cut');
    expect(whole).toBeGreaterThan(cut * 1.15);
    expect(whole).toBeGreaterThan(470);
    // (as it was: trimmed at the edge, and at the fold)
    expect(await of('out', 1)).toBeLessThan(cut);
  }, 120_000);
});

it('the half on the page beside it is whole there too, a piece of its own choice keeps that, and what is printed is cut along the card', () => {
  const p = strip(blank(shape('heart'), 'side'), 'inside-right', 'side', 60), q = switchPage(p, 'inside-left');
  expect(pageProject(p, 'inside-right').background.overEdge).toBe('gap');
  expect(flatPage(q, 'inside-left').background.overEdge).toBe('gap');
  expect(overLayers(q)[0].overEdge).toBeUndefined();
  const own = { ...p, layers: p.layers.map((l) => ({ ...l, overEdge: 'cut' as const })) };
  expect(overLayers(switchPage(own, 'inside-left'))[0].overEdge).toBe('cut');
  expect(asCut(flatPage(q, 'inside-left')).background.overEdge).toBeUndefined();
  // (the same page every time, or every view would begin anew)
  expect(pageProject(strip(blank({}, 'side'), 'inside-right', 'side', 60), 'inside-right').background.overEdge).toBeUndefined();
});

describe.each(['deckle', 'pinking'] as const)('a card that opens, cut with %s scissors', (edge) => {
  it('has a straight fold, and the same edge on all its pages', () => {
    for (const fold of ['side', 'top'] as const) {
      const p = blank({ edge }, fold), front = cardOutline(pageProject(p, 'front'))!.rings[0] as Ring, w = p.canvas.widthPx, h = p.canvas.heightPx;
      for (const page of PAGE_IDS) {
        const r = cardOutline(pageProject(p, page))!.rings[0] as Ring, far = (q: readonly [number, number]): number => [q[0], q[1], w - q[0], h - q[1]][foldSide({ fold, page })], on = r.filter((q) => far(q) < 1e-6), k = fold === 'side' ? 1 : 0, long = fold === 'side' ? H : W;
        expect((Math.max(...on.map((q) => q[k])) - Math.min(...on.map((q) => q[k]))) / MM, `${fold} ${page}`).toBeGreaterThan(long - 3.2);
        // (no other side is straight)
        for (const d of [0, 1, 2, 3].filter((d) => d !== foldSide({ fold, page }))) expect(r.filter((q) => [q[0], q[1], w - q[0], h - q[1]][d] < 1e-6).length, `${fold} ${page} ${d}`).toBe(0);
        expect(r.length).toBe(front.length);
        expect(Math.abs(signedArea(r))).toBeCloseTo(Math.abs(signedArea(front)), 3);
      }
    }
  });
  it('a single card, and one from before, have the line they had', () => {
    expect(cardOutline({ ...blank({ edge }, 'side'), opening: undefined })).toBeNull();
    expect(cardOutline(pageProject(blank({ edge }, 'side', 1), 'front'))).toBeNull();
    const r = snippedRect(edge, W, H);
    expect(r.filter(([x, y]) => x < 1e-6 || -y < 1e-6 || W - x < 1e-6 || H + y < 1e-6)).toHaveLength(0);
  });
});

it('a card seen with all its pages at once has each piece once: the half that comes over is only for what shows one page', () => {
  const p = switchPage(strip(blank({}, 'side'), 'inside-right', 'side', 60), 'inside-left'), ids = (): string[] => E.engine.renderInput(p).layers.map((l) => l.layer.id);
  expect(ids()).toEqual(['over']);
  E.engine.setScenePose({} as ScenePose);
  try { expect(ids()).toEqual([]); } finally { E.engine.setScenePose(null); }
  expect(ids()).toEqual(['over']);
});
