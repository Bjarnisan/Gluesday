/**
 * A card with a burnt edge, in 3D paper: its picture with the brown along that edge, and how far everything is from it, are kept while all that they are made from
 * is the same (build.ts Singed). One builder goes from card to card, each another in one thing; every time it has what a builder has that knows nothing.
 */
import { beforeAll, expect, it } from 'vitest';
import { engine } from '../../../engine/Engine';
import { createProject, createShapeLayer } from '../../../model/factory';
import { foldCard, switchPage } from '../../../model/pages';
import type { Project, ShapeLayer } from '../../../model/types';
import { LIFE } from '../../../raytrace/shape/life';
import { counted } from '../../../util/__tests__/workOf';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder, type Scene3D } from '..';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 1;
beforeAll(() => engine.builder.setWorkers(false));

const card = (w = 40, h = 50): Project => {
  setSeededRandom(1);
  const p = createProject({ dpi: 100, sizeMm: { w, h } }), l = createShapeLayer(p, 'rect', '#b03a2e') as ShapeLayer, k = 100 / 25.4;
  setSeededRandom(null);
  return { ...p, id: 'singed', background: { ...p.background, edge: 'burned', color: '#f3ecdc' }, layers: [{ ...l, id: 'it', seed: 3, width: 8 * k, height: 8 * k, transform: { ...l.transform, x: 20 * k, y: 20 * k, rotation: 0 } }] };
};
const moved = (p: Project, by: number): Project => ({ ...p, layers: p.layers.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + by } })) });
const paint = (p: Project, more: Partial<Project['background']>): Project => ({ ...p, background: { ...p.background, ...more } });
const inputOf = async (p: Project) => { for (const l of p.layers) await engine.builder.ensure(p, l); return engine.renderInput(p); };
const face = (s: Scene3D) => s.sheets[0].material;
/** What is seen and known of the card's edge: a sum of its picture, and how far some spots are from it. */
const edgeOf = (s: Scene3D, w: number, h: number): string => {
  const { albedo, burntEdge } = face(s), far: number[] = [];
  let sum = 0;
  if (albedo) for (let i = 0; i < albedo.data.length; i++) sum = (Math.imul(sum, 31) + albedo.data[i]) | 0;
  if (burntEdge) for (let j = 0; j <= 12; j++) for (let i = 0; i <= 10; i++) far.push(burntEdge((i * w) / 10, (-j * h) / 12));
  return [albedo ? `${albedo.width} x ${albedo.height} ${sum}` : 'no picture', ...far].join(' ');
};

it('whatever becomes another about the card: its edge is as it would be made now; and the very same while nothing does', async () => {
  const p = card(), old = { ...p, burnedAs: undefined }, folded = foldCard(p, 'side'), oldFolded = { ...foldCard(old, 'side'), id: 'singed before' }, one = new SceneBuilder(), seen = new Map<string, string>();
  const heart = paint(p, { shape: { v: 1, kind: 'heart' } });
  const cards: [string, Project][] = [
    ['first', p], ['a piece moved', moved(p, 9)], ['another colour', paint(p, { color: '#3a5f8a' })], ['a shape', heart], ['a shape in that colour', paint(heart, { color: '#3a5f8a' })],
    ['cut with scissors', paint(p, { edge: 'scissors' })], ['burnt again', p], ['larger', card(44, 50)], ['another card', { ...p, id: 'singed too' }], ['as it was burnt before', old], ['that, larger', { ...card(44, 50), burnedAs: undefined }],
    ['folded', folded], ['its inside', switchPage(folded, 'inside-left')], ['its back', switchPage(folded, 'back')], ['its front again', folded], ['folded as before', oldFolded], ['its inside, as before', switchPage(oldFolded, 'inside-left')],
  ];
  let was: Scene3D | null = null;
  for (const [what, q] of cards) {
    const input = await inputOf(q), k = q.canvas.dpi / 25.4, w = q.canvas.widthPx / k, h = q.canvas.heightPx / k, now = one.build(input), edge = edgeOf(now, w, h);
    expect(edge, what).toBe(edgeOf(new SceneBuilder().build(input), w, h));
    if (what === 'a piece moved') expect([face(now).albedo === face(was!).albedo, face(now).burntEdge === face(was!).burntEdge]).toEqual([true, true]);
    else seen.set(edge, what);
    was = now;
  }
  // (the same as one before: burnt again, the front again, and the back, which is turned over as the left inside is)
  expect(seen.size).toBe(cards.length - 4);
}, 60_000);

it('a photo in between leaves it, and a card that is not burnt gives it up', async () => {
  const p = card(), one = new SceneBuilder(), of = (b: SceneBuilder) => (b as unknown as { singed: { picture?: unknown } | null }).singed, input = await inputOf(p), first = one.build(input);
  one.build(input, { photo: LIFE });
  expect(face(one.build(input)).albedo).toBe(face(first).albedo);
  one.build(await inputOf(paint(p, { edge: 'scissors' })));
  expect(of(one)).toBeNull();
  // (a page that was left keeps its own; another card clears them all)
  const folded = foldCard(p, 'side'), front = one.build(await inputOf(folded));
  one.build(await inputOf(switchPage(folded, 'inside-right')));
  expect(face(one.build(await inputOf(folded))).albedo).toBe(face(front).albedo);
}, 60_000);

// (the last test of the file: util/__tests__/workOf.ts)
it('a piece moved on it is a small part of the work of the first build', async () => {
  const input = await inputOf(card()), next = await inputOf(moved(card(), 4));
  await counted(() => import('../index'), (m, workOf) => {
    const one = new m.SceneBuilder(), first = workOf(() => one.build(input));
    // (an eightieth of it when written; a twelfth when the edge was browned anew)
    expect(workOf(() => one.build(next))).toBeLessThan(first / 30);
  });
}, 60_000);
