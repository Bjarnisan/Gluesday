/** What lies over the fold shows its other half on the page beside it, in Standard and on the printed sheet (model/overPage.ts, Project.crossedAs). */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../craftbox/model';
import { defaultOptions, planExport } from '../../export/choices';
import { foldLayout, panelOf, type Face } from '../../export/fold';
import type { RenderInput, RenderLayer } from '../../render/contracts';
import { createProject, createShapeLayer, createTapeLayer } from '../factory';
import { flatPage, overLayers, withOver } from '../overPage';
import { foldCard, HINGE_EDGE, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../pages';
import type { CraftLayer, Layer, Project } from '../types';

const DPI = 120, MM = DPI / 25.4, W = 100, H = 140;
const ACROSS: Record<PageId, PageId> = { 'inside-left': 'inside-right', 'inside-right': 'inside-left', front: 'back', back: 'front' };
const FACE: Record<PageId, Face> = { front: 'front', back: 'back', 'inside-left': 'insideLeft', 'inside-right': 'insideRight' };
const empty = (fold: FoldKind): Project => { const p = createProject({ dpi: DPI }); return foldCard({ ...p, id: 'over', canvas: { ...p.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } }, fold); };
/** A spot on a page so far along its fold and so far from it, px; less than 0: past it. */
const at = (p: Project, fold: FoldKind, page: PageId, along: number, from: number): [number, number] => {
  const { widthPx: w, heightPx: h } = p.canvas, e = HINGE_EDGE[fold][page];
  return e === 'left' ? [from * MM, along * MM] : e === 'right' ? [w - from * MM, along * MM] : e === 'top' ? [along * MM, from * MM] : [along * MM, h - from * MM];
};
const strip = (p: Project, fold: FoldKind, page: PageId, id: string, along = 50, from = 6, turn = 0.1): Layer => {
  const s = createShapeLayer(p, 'rect', '#c8372d'), [x, y] = at(p, fold, page, along, from), side = fold === 'side';
  return { ...s, id, seed: 7, width: (side ? 50 : 16) * MM, height: (side ? 16 : 50) * MM, transform: { ...s.transform, x, y, rotation: turn } };
};
const put = (p: Project, page: PageId, layers: Layer[]): Project => ({ ...switchPage(p, page), layers });
/** Where a point of a page comes to lie on the unfolded sheet, mm. */
function onSheet(p: Project, fold: FoldKind, page: PageId, x: number, y: number, sheet: 'a4' | null): [number, number] {
  const { widthPx: w, heightPx: h } = p.canvas, l = foldLayout(W, H, sheet, undefined, fold), { box, turned } = panelOf(l, FACE[page]), u = x / w, v = y / h;
  return [box.x + (turned ? 1 - u : u) * box.w, box.y + (turned ? 1 - v : v) * box.h];
}
/** Corners of a layer, its own and as it lies on its page. */
const corners = (l: Layer): [number, number][] => { const s = l as Layer & { width: number; height: number }, { x, y, rotation: r } = l.transform; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const u = (a * s.width) / 2, v = (b * s.height) / 2; return [x + u * Math.cos(r) - v * Math.sin(r), y + u * Math.sin(r) + v * Math.cos(r)]; }); };

describe.each(['side', 'top'] as const)('a card folded at the %s', (fold) => {
  it.each(PAGE_IDS)('a piece on %s is whole on the printed sheet: its two halves lie on one another there, on either paper', (page) => {
    const p = put(empty(fold), page, [strip(empty(fold), fold, page, 'a')]), own = flatPage(p, page).layers, far = flatPage(p, ACROSS[page]).layers;
    expect(own.map((l) => l.id)).toEqual(['a']);
    expect(far.map((l) => l.id)).toEqual(['a']);
    for (const sheet of ['a4', null] as const) corners(own[0]).forEach(([x, y], i) => {
      const a = onSheet(p, fold, page, x, y, sheet), b = onSheet(p, fold, ACROSS[page], ...corners(far[0])[i], sheet);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.02);
    });
    // (half of it on either panel: the fold runs through it)
    const { widthPx: w, heightPx: h } = p.canvas, inside = (q: [number, number][]): number => q.filter(([x, y]) => x > 0 && y > 0 && x < w && y < h).length;
    expect(inside(corners(own[0]))).toBeGreaterThan(0); expect(inside(corners(far[0]))).toBeGreaterThan(0);
    expect(inside(corners(own[0])) + inside(corners(far[0]))).toBe(4);
  });
});

describe('on the page beside it', () => {
  const p0 = empty('side');
  it('is the very piece, with its own seed, and the same object while that page is the same', () => {
    const p = switchPage(put(p0, 'inside-right', [strip(p0, 'side', 'inside-right', 'a')]), 'inside-left'), [a] = overLayers(p);
    expect(a.seed).toBe(7);
    expect(overLayers({ ...p, layers: [createShapeLayer(p, 'heart')] })[0]).toBe(a);
    // (and another piece of its page that moves leaves it as it is)
    const q = switchPage(put(p, 'inside-right', [...switchPage(p, 'inside-right').layers, strip(p0, 'side', 'inside-right', 'b', 90, 60)]), 'inside-left');
    expect(overLayers(q)).toHaveLength(1);
    expect(overLayers(q)[0]).toBe(a);
  });
  it('is not one that ends before the fold or is hidden, nothing that is written, and nothing on a card from before (crossedAs)', () => {
    const a = strip(p0, 'side', 'front', 'a'), near = strip(p0, 'side', 'front', 'b', 50, 40), hidden = { ...strip(p0, 'side', 'front', 'c'), visible: false }, text = { ...createShapeLayer(p0, 'rect'), id: 'd', kind: 'text', text: 'Hello', written: {}, sizeMm: 30, letterSpacing: 0, lineSpacing: 1, transform: a.transform } as unknown as Layer;
    const p = switchPage(put(p0, 'front', [a, near, hidden, text]), 'back');
    expect(overLayers(p).map((l) => l.id)).toEqual(['a']);
    // (with either step of the mark: 3D paper and photos of such a card showed the piece whole already)
    for (const crossedAs of [1, 2] as const) expect(overLayers({ ...p, crossedAs })).toHaveLength(1);
    expect(overLayers({ ...p, crossedAs: undefined })).toEqual([]);
    expect(flatPage({ ...p, crossedAs: undefined }, 'back')).toEqual(pageProject({ ...p, crossedAs: undefined }, 'back'));
  });
  it('lies on top of what is there; where two go over the fold and meet, one of them is on top on both sides of it', () => {
    const order = (page: PageId, q: Project): string[] => flatPage(q, page).layers.map((l) => l.id);
    let p = put(p0, 'inside-left', [strip(p0, 'side', 'inside-left', 'L1', 20, 60), strip(p0, 'side', 'inside-left', 'L2', 50)]);
    p = put(p, 'inside-right', [strip(p0, 'side', 'inside-right', 'R1', 20, 60), strip(p0, 'side', 'inside-right', 'R2', 54)]);
    expect(order('inside-left', p)).toEqual(['L1', 'L2', 'R2']);
    expect(order('inside-right', p)).toEqual(['R1', 'L2', 'R2']);
    expect(withOver(p, 'inside-right', 'side', p.layers, [])).toBe(p.layers);
  });
  it('is not asked for by 3D paper and photos, which bend the piece itself over the fold', () => {
    const p = put(p0, 'inside-right', [strip(p0, 'side', 'inside-right', 'a')]);
    expect(pageProject(p, 'inside-left').layers).toEqual([]);
  });
});

it('a bow goes over the fold, though the strand it is tied in ends before it', () => {
  const p0 = empty('side'), cord = (skill: number, end: number): Layer => ({ ...createCraftLayer('yarn', 60 * MM, 50 * MM, { yarn: 'cord', sizeMm: 2, seed: 5, path: Array.from({ length: 41 }, (_, k): [number, number] => [((end - 60) * k * MM) / 40, 0]) }), id: 'cord', look: { cut: { skill } } }) as Layer;
  const there = (l: Layer): number => overLayers(switchPage(put(p0, 'inside-right', [l]), 'inside-left')).length;
  expect(there(cord(0.95, 6))).toBe(1);
  expect(there(cord(0.95, 20))).toBe(0);
  // (who ties none)
  expect(there(cord(0.5, 6))).toBe(0);
});

describe('what is printed', () => {
  const p0 = empty('side'), p = put(p0, 'front', [strip(p0, 'side', 'front', 'a')]);
  it('has a back of its own for the half that comes over, though nothing was ever put on it', () => {
    const plan = planExport(p, 'home', { ...defaultOptions('home', p), sheet: 'a4' });
    expect(plan.project.layers.map((l) => l.id)).toEqual(['a']);
    expect(plan.faces?.back?.layers.map((l) => l.id)).toEqual(['a']);
    const spread = planExport(put(p0, 'inside-left', [strip(p0, 'side', 'inside-left', 'b')]), 'send', { ...defaultOptions('send', p), pages: 'spread' });
    expect(spread.spread?.pages.map((q) => q.layers.map((l) => l.id))).toEqual([['b'], ['b']]);
  });
  it('a kit has each piece once', () => {
    const q = put(put(p0, 'back', [strip(p0, 'side', 'back', 'b')]), 'front', [strip(p0, 'side', 'front', 'a', 100)]), plan = planExport(q, 'home', { ...defaultOptions('home', q), make: 'kit' });
    expect(plan.project.layers.map((l) => l.id)).toEqual(['a']);
  });
});

describe('drawn', () => {
  let input: (p: Project) => Promise<RenderInput>;
  beforeAll(async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../engine/Engine');
    engine.builder.setWorkers(false);
    input = async (p) => (await engine.renderInputs([p]))[0];
  }, 120_000);
  const shape = (rl: RenderLayer): unknown => (!rl.built ? (({ transform: _, ...own }) => own)(rl.layer) : rl.built.craft ? [Array.from(rl.built.craft.alb.slice(0, 4e5))] : rl.built.pieces.map((q) => [q.x, q.y, q.rings]));

  it('both halves are one build: paper, tape, and cord that a strip of tape on its own page holds down', async () => {
    const p0 = empty('side'), x = at(p0, 'side', 'inside-right', 90, 0)[0], y = 90 * MM;
    const cord = { ...createCraftLayer('yarn', x - 30 * MM, y, { yarn: 'cord', sizeMm: 2.6, seed: 5, path: Array.from({ length: 60 }, (_, k): [number, number] => [k * MM, 8 * Math.sin(k / 5)]) }), id: 'cord' } as CraftLayer;
    const tape = { ...createTapeLayer(p0, x + 12 * MM, y, 1.4), id: 'holds', lengthMm: 24, widthMm: 12 }, over = { ...createTapeLayer(p0, x + 4 * MM, 20 * MM, 0), id: 'tape', lengthMm: 50, widthMm: 14 };
    const p = put(p0, 'inside-right', [strip(p0, 'side', 'inside-right', 'a'), cord, tape, over]);
    const there = await input(p), here = await input(switchPage(p, 'inside-left')), flat = await input(flatPage(p, 'inside-left'));
    for (const id of ['a', 'cord', 'tape']) {
      const own = there.layers.find((l) => l.layer.id === id)!;
      for (const q of [here, flat]) { const other = q.layers.find((l) => l.layer.id === id)!; expect(other, id).toBeDefined(); expect(shape(other), id).toEqual(shape(own)); expect(other.layerMatrix[6] - own.layerMatrix[6]).toBeCloseTo(p.canvas.widthPx, 3); }
    }
    expect(here.layers.some((l) => l.layer.id === 'holds')).toBe(false);
  }, 120_000);
});
