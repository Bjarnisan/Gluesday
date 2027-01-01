/**
 * One piece among many is moved, turned, raised, recut or taken away, again and again, in one builder: every mesh is what a builder that knows nothing makes of
 * that card, to the last bit, and the pieces under which nothing changed are not laid down anew.
 */
import { expect, it } from 'vitest';
import { engine } from '../../../engine/Engine';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { CutToolId, PaperTypeId, Project, ShapeLayer } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder, type Scene3D } from '../index';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 1;
const TOOLS: CutToolId[] = ['scissors', 'burned', 'torn', 'deckle', 'burned', 'folded', 'knife', 'torn'], PAPERS: PaperTypeId[] = ['cardstock', 'construction', 'washi', 'kraft', 'tissue', 'foil', 'watercolor', 'washi'];
function card(): Project {
  setSeededRandom(1);
  const p = { ...createProject({ dpi: 90, sizeMm: { w: 90, h: 110 } }), id: 'one moves' }, { widthPx: W, heightPx: H } = p.canvas;
  p.burnedAs = 3;
  p.layers = Array.from({ length: 16 }, (_, n) => {
    const l = createShapeLayer(p, n % 3 ? 'rect' : 'heart', '#b03a2e') as ShapeLayer;
    return { ...l, id: `p${n}`, seed: 20 + n, width: 0.34 * W, height: 0.24 * H, elevationMm: n % 7 === 6 ? 3 : 0, transform: { ...l.transform, x: (0.18 + 0.21 * (n % 4)) * W, y: (0.15 + 0.22 * Math.floor(n / 4)) * H, rotation: 0.3 * n },
      look: { ...l.look, cut: { ...l.look.cut, tool: TOOLS[n % 8] }, paper: { ...l.look.paper, type: PAPERS[n % 8] } } };
  });
  setSeededRandom(null);
  return p;
}
/** All numbers of all meshes, by name. */
function differs(a: Scene3D, b: Scene3D): string[] {
  const A = [...a.sheets, ...a.solids], B = [...b.sheets, ...b.solids];
  if (A.map((s) => s.id).join() !== B.map((s) => s.id).join()) return ['other sheets'];
  return A.flatMap((s, i) => Object.entries(s.mesh).flatMap(([k, v]) => {
    const w = (B[i].mesh as unknown as Record<string, unknown>)[k];
    if (!ArrayBuffer.isView(v) || !ArrayBuffer.isView(w)) return JSON.stringify(v) === JSON.stringify(w) ? [] : [`${s.id} ${k}`];
    const x = new Uint8Array(v.buffer, v.byteOffset, v.byteLength), y = new Uint8Array(w.buffer, w.byteOffset, w.byteLength);
    return x.length === y.length && x.every((q, n) => q === y[n]) ? [] : [`${s.id} ${k}`];
  })).concat(a.topMm === b.topMm ? [] : ['how high']);
}

it('is what a new builder makes, and only what lies on it is laid anew', async () => {
  engine.builder.setWorkers(false);
  let p = card();
  const one = new SceneBuilder(), { widthPx: W, heightPx: H } = p.canvas;
  const show = async (): Promise<Scene3D> => { for (const l of p.layers) await engine.builder.ensure(p, l); return one.build(engine.renderInput(p)); };
  const edit = (id: string, to: (l: ShapeLayer) => ShapeLayer): void => { p = { ...p, layers: p.layers.map((l) => (l.id === id ? to(l as ShapeLayer) : l)) }; };
  await show();
  const all = one.stats.meshed, before = p;
  const laid: number[] = [];
  const steps: (() => void)[] = [
    () => edit('p5', (l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + 0.06 * W } })),
    () => edit('p0', (l) => ({ ...l, transform: { ...l.transform, rotation: 1 } })),
    () => edit('p6', (l) => ({ ...l, elevationMm: 0 })),
    () => edit('p9', (l) => ({ ...l, look: { ...l.look, cut: { ...l.look.cut, skill: 0.1 } } })),
    () => edit('p4', (l) => ({ ...l, transform: { ...l.transform, y: l.transform.y + 0.03 * H } })),
    () => (p = { ...p, layers: p.layers.filter((l) => l.id !== 'p2') }),
    () => (p = before),
  ];
  for (const [n, step] of steps.entries()) {
    step();
    const was = one.stats.meshed, now = await show();
    laid.push(one.stats.meshed - was);
    expect(differs(now, new SceneBuilder().build(engine.renderInput(p))), `step ${n}`).toEqual([]);
  }
  // (the one that moved and what lies on it: never half the card)
  expect(Math.max(...laid.slice(0, 6)), laid.join()).toBeLessThan(0.5 * all);
}, 120_000);

it('a builder that begins with what another made lays only what changed, the same as from nothing, and leaves the other as it was', async () => {
  engine.builder.setWorkers(false);
  const p = card(), moved = { ...p, layers: p.layers.map((l) => (l.id === 'p5' ? { ...l, transform: { ...l.transform, x: l.transform.x + 20 } } : l)) };
  const input = async (q: Project) => { for (const l of q.layers) await engine.builder.ensure(q, l); return engine.renderInput(q); };
  const first = new SceneBuilder(), was = first.build(await input(p), { flat: true }), all = first.stats.meshed;
  const next = new SceneBuilder().startFrom(first), now = next.build(await input(moved), { flat: true });
  expect(next.stats.meshed).toBeLessThan(0.7 * all);
  expect(differs(now, new SceneBuilder().build(await input(moved), { flat: true }))).toEqual([]);
  expect(differs(first.build(await input(p), { flat: true }), was)).toEqual([]);
  expect(first.stats.meshed).toBe(0);
});

it('a page that is turned away and back again is there: nothing of it is laid anew, and what changed on the way is', async () => {
  engine.builder.setWorkers(false);
  const { foldCard, switchPage } = await import('../../../model/pages');
  const front = foldCard(card(), 'side'), inside = switchPage(front, 'inside-right'), one = new SceneBuilder();
  const show = async (q: Project): Promise<Scene3D> => { for (const l of q.layers) await engine.builder.ensure(q, l); return one.build(engine.renderInput(q)); };
  const was = await show(front);
  await show(inside);
  expect(differs(await show(switchPage(inside, 'front')), was)).toEqual([]);
  expect(one.stats.meshed).toBe(0);
  await show(inside);
  const back = switchPage(inside, 'front'), moved = { ...back, layers: back.layers.map((l) => (l.id === 'p5' ? { ...l, transform: { ...l.transform, x: l.transform.x + 20 } } : l)) }, now = await show(moved);
  expect(one.stats.meshed).toBeGreaterThan(0);
  expect(differs(now, new SceneBuilder().build(engine.renderInput(moved)))).toEqual([]);
  // (another card: nothing of this one is kept)
  await show({ ...card(), id: 'another' });
  expect((one as unknown as { others: Map<string, unknown> }).others.size).toBe(0);
});

it('a piece whose very rim lies on the edge of the one beside it is laid anew when that one comes to lie lower, though their boxes do not touch', async () => {
  engine.builder.setWorkers(false);
  const p = card(), { widthPx: W, heightPx: H } = p.canvas, mm = 90 / 25.4;
  const rect = (id: string, x: number, y: number, w: number, h: number, type: PaperTypeId): ShapeLayer => {
    const l = p.layers[1] as ShapeLayer;
    return { ...l, id, seed: 7, width: w, height: h, elevationMm: 0, transform: { ...l.transform, x, y, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, tool: 'knife' }, paper: { ...l.look.paper, type } } };
  };
  const show = async (q: Project, b: SceneBuilder): Promise<Scene3D> => { for (const l of q.layers) await engine.builder.ensure(q, l); return b.build(engine.renderInput(q)); };
  const r = (() => { let a = 5; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(), hits: string[] = [];
  let laid = 0;
  for (let n = 0; n < 62; n++) {
    const gap = 0.02 + 0.5 * r(), ph = 0.4 * r(), turn = n % 2 ? 0 : (r() - 0.5) * 0.02, y = 0.5 * H + 0.4 * mm * r();
    const w = 0.3 * W, X = 0.3 * W + ph * mm, board = rect('board', X, y, 0.298 * W, 0.28 * H, 'cardstock'), beside = rect('beside', X, y, w, 0.3 * H, 'kraft'), piece0 = rect('piece', X + w + (gap + 0.17) * mm, y, w, 0.3 * H, n % 3 ? 'tissue' : 'cardstock'), piece = { ...piece0, transform: { ...piece0.transform, rotation: turn } };
    const first = { ...p, layers: [board, beside, piece] }, then = { ...p, layers: [{ ...board, transform: { ...board.transform, y: 0.12 * H } }, beside, piece] }, one = new SceneBuilder();
    await show(first, one);
    const now = await show(then, one), d = differs(now, await show(then, new SceneBuilder()));
    laid += one.stats.meshed;
    if (d.length) hits.push(`HIT ${n} gap ${gap.toFixed(3)} phase ${ph.toFixed(3)} turn ${turn.toFixed(4)} y ${(y - 0.5 * H).toFixed(3)}: ${d.join()}`);
  }
  // (6 of these 62 lay as they had lain)
  expect(hits).toEqual([]);
  expect(laid).toBeLessThan(6 * 62);
});
