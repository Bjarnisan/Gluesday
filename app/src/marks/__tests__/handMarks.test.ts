// What hands leave on a card (src/marks, RND-240): how much at which level, where, and what it must never do.
import { beforeAll, describe, expect, it } from 'vitest';
import { LayerBuilder } from '../../build/builder';
import type { BuiltLayer } from '../../build/types';
import { layerMatrix } from '../../engine/Engine';
import { markCard, MARK_CARDS, type MarkCard } from '../../harness/scenes/makingMarks';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { pxPerMm } from '../../model/units';
import { normalizeProject } from '../../project/zip';
import { toNewestLook } from '../../project/newestLook';
import type { RenderInput, RenderLayer } from '../../render/contracts';
import { movedSince } from '../../three/render/held';
import { buildScene3D } from '../../three/scene3d';
import { cardDirt, dirtOf, glueMess, handsShow } from '../amount';
import { withHands } from '../among';
import { HandMarks } from '../layers';
import { lightOf } from '../ground';
import { planMarks, type Mark } from '../plan';
import { seen } from './seen';

const LEVELS = { daycare: 0, kindergarten: 0.25, weekend: 0.5, master: 0.75, god: 1 } as const;
const made = new Map<string, { p: Project; layers: RenderLayer[]; ppm: number }>();
async function card(c: MarkCard, skill: number): Promise<{ p: Project; layers: RenderLayer[]; ppm: number }> {
  const key = `${c}${skill}`, had = made.get(key);
  if (had) return had;
  const p = markCard(c, { skill }), b = new LayerBuilder(), layers: RenderLayer[] = [];
  b.setWorkers(false);
  for (const layer of p.layers) {
    if (layer.kind !== 'shape') continue;
    const built = (await b.ensure(p, layer)) as BuiltLayer;
    layers.push({ layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: layerMatrix(layer, built) });
  }
  const out = { p, layers, ppm: pxPerMm(p.canvas.dpi) };
  made.set(key, out);
  return out;
}
const dirty = (m: Mark[]): Mark[] => m.filter((x) => x.what !== 'corner');
/** mm2 of the card that a mark changes by more than a little. */
const area = (marks: readonly Mark[]): number => marks.reduce((n, { picture: { kind, rgba } }) => { let k = 0; for (let i = 0; i < rgba.length; i += 4) if (kind === 'rub' ? rgba[i + 1] < 245 : rgba[i + 3] > 12) k++; return n + k / 100; }, 0);

describe('how much hands leave', () => {
  it('plenty at Daycare, some at Kindergarten, a hint at Weekend crafter, none from Master up; none on a card nobody handled', () => {
    const at = Object.values(LEVELS).map((s) => dirtOf(s, 0.35));
    expect(at[0]).toBeGreaterThan(1.2 * at[1]);
    expect(at[1]).toBeGreaterThan(3 * at[2]);
    expect(at[2]).toBeGreaterThan(0);
    expect(at.slice(3)).toEqual([0, 0]);
    expect(dirtOf(0, 0)).toBe(0);
    expect(dirtOf(0, 1)).toBeGreaterThan(dirtOf(0, 0.2));
  });

  it('follows the task levels: clean fingers leave no dirt, glue goes by the slider for mess', () => {
    const p = markCard('pot', { skill: 0 });
    p.pieceDefaults = { ...p.pieceDefaults, tasks: { tidiness: 1 } };
    expect(cardDirt(p)).toBe(0);
    expect(glueMess(p, p.layers[0])).toBeGreaterThan(0.5);
    const neat = markCard('pot', { skill: 0, mess: 0 });
    expect(glueMess(neat, neat.layers[0])).toBe(0);
  });

  it('a card from before has none, until it is updated', () => {
    const old = markCard('pot', { skill: 0, before: true });
    expect(handsShow(old)).toBe(false);
    const again = (p: Project): Project => normalizeProject(JSON.parse(JSON.stringify(p)));
    expect('markedAs' in again(old)).toBe(false);
    expect(again(createProject()).markedAs).toBe(1);
    expect(handsShow(toNewestLook(again(old)))).toBe(true);
    // (nor has one on which nothing was made yet)
    expect(handsShow(createProject())).toBe(false);
  });
});

describe('where', () => {
  const plans = new Map<string, Mark[]>();
  beforeAll(async () => {
    for (const c of MARK_CARDS) for (const [n, s] of Object.entries(LEVELS)) { const { p, layers, ppm } = await card(c, s); plans.set(`${c} ${n}`, planMarks(p, layers, ppm)); }
  }, 240_000);
  const all = (n: string): Mark[] => MARK_CARDS.flatMap((c) => plans.get(`${c} ${n}`)!);

  it('less with more skill, and most of every card stays clean', () => {
    const a = (['daycare', 'kindergarten', 'weekend', 'master', 'god'] as const).map((n) => area(dirty(all(n))));
    expect(a[0]).toBeGreaterThan(a[1]);
    expect(a[1]).toBeGreaterThan(2 * a[2]);
    expect(a.slice(3)).toEqual([0, 0]);
    for (const c of MARK_CARDS) expect(dirty(plans.get(`${c} weekend`)!).length, c).toBeLessThanOrEqual(5);
  });

  // (the owner: "All of our looks too clean"; photos of the first round changed 1 to 2 % of a card, and before and after looked the same)
  it('is seen from arm\'s length: about 8 % of a Daycare card, 5 % at Kindergarten, half a per cent at Weekend crafter', () => {
    const mean = (skill: number): number => MARK_CARDS.reduce((n, c) => { const { p, layers, ppm } = made.get(`${c}${skill}`)!; return n + seen(p, layers, ppm, 400).share / MARK_CARDS.length; }, 0);
    const [daycare, kindergarten, weekend] = [mean(0), mean(0.25), mean(0.5)];
    expect(daycare).toBeGreaterThan(6.5);
    expect(daycare).toBeLessThan(11);
    expect(kindergarten).toBeGreaterThan(3.2);
    expect(kindergarten).toBeLessThan(6);
    expect(weekend).toBeGreaterThan(0.35);
    expect(weekend).toBeLessThan(0.9);
    for (const c of MARK_CARDS) { const at = [0, 0.25, 0.5].map((k) => { const { p, layers, ppm } = made.get(`${c}${k}`)!; return seen(p, layers, ppm, 400); }); expect(at[0].share, c).toBeGreaterThan(1.3 * at[1].share); expect(at[1].places, c).toBeGreaterThanOrEqual(3); expect(at[2].places, c).toBeLessThanOrEqual(5); }
  }, 60000);

  it('colour comes off dark paper, never off light, and it only takes light away', () => {
    const rubbed = all('daycare').filter((m) => m.what === 'rubbed');
    expect(rubbed.length).toBeGreaterThan(2);
    for (const m of rubbed) expect(lightOf(m.host!.color)).toBeLessThan(0.45);
    for (const m of all('daycare')) if (m.what === 'rubbed' || m.what === 'soiled' || m.what === 'finger') expect(m.picture.kind).toBe('rub');
  });

  it('the corners of a strongly coloured card show its core, each another way', () => {
    const red = plans.get('tree kindergarten')!.filter((m) => m.what === 'corner').map((m) => area([m]));
    expect(red).toHaveLength(4);
    expect(new Set(red.map((v) => v.toFixed(2))).size).toBe(4);
    expect(Math.max(...red)).toBeLessThan(12);
  });

  it('is the same every time, and a piece that is moved keeps its own', async () => {
    const { p, layers, ppm } = await card('tree', 0), twice = planMarks(p, layers, ppm);
    expect(twice.map((m) => [m.what, m.picture.x, m.picture.w])).toEqual(plans.get('tree daycare')!.map((m) => [m.what, m.picture.x, m.picture.w]));
    const glued = twice.find((m) => m.what === 'glue')!, id = glued.host!.rl.layer.id;
    const moved = layers.map((rl) => (rl.layer.id === id ? { ...rl, layerMatrix: Float32Array.from(rl.layerMatrix, (v, i) => (i === 6 ? v + 12 : v)) } : rl));
    expect(planMarks(p, moved, ppm).some((m) => m.what === 'glue' && m.host?.rl.layer.id === id)).toBe(true);
  });

  it('leaves photos alone: nothing lies on one, no dirt beside letters', async () => {
    const { p, layers, ppm } = await card('snowman', 0), photo = layers.map((rl, i) => (i === 3 ? { ...rl, layer: { ...rl.layer, kind: 'image' as const } as unknown as RenderLayer['layer'] } : rl));
    for (const m of planMarks(p, photo, ppm)) expect(m.place !== 'under' && m.host?.rl.layer.id === photo[3].layer.id, m.what).toBe(false);
  });
});

describe('among the layers', () => {
  it('right under or on its piece, goes with it in the hand, and keeps its pictures when nothing changed', async () => {
    const { p, layers, ppm } = await card('pot', 0), h = new HandMarks();
    h.plan(p, layers, ppm);
    const all = withHands({ layers, hands: h.lying(layers, true) });
    expect(all.filter((rl) => layers.includes(rl))).toEqual(layers);
    expect(all.length - layers.length).toBe(h.last.marks);
    for (const rl of all) if (!layers.includes(rl)) expect(rl.built!.pieces[0].ink).toBeDefined();
    expect(h.current(p, layers)).toBe(true);
    const held = layers.map((rl, i) => (i === 4 ? { ...rl, layerMatrix: Float32Array.from(rl.layerMatrix, (v, k) => (k === 6 ? v + 50 : v)) } : rl)), then = withHands({ layers: held, hands: h.lying(held, true) });
    expect(h.current(p, held)).toBe(false);
    then.forEach((rl, i) => { const by = rl.layerMatrix[6] - all[i].layerMatrix[6]; expect(Math.abs(by) < 0.01 || Math.abs(by - 50) < 0.01).toBe(true); });
    h.plan(p, held, ppm);
    h.plan(p, layers, ppm);
    expect(withHands({ layers, hands: h.lying(layers, true) }).map((rl) => rl.built!.version)).toEqual(all.map((rl) => rl.built!.version));
  });

  it('in 3D paper they stay where they were planned while a piece is in the hand: that card is only moved, not built again', async () => {
    const { p, layers, ppm } = await card('pot', 0), h = new HandMarks();
    h.plan(p, layers, ppm);
    const held = layers.map((rl, i) => (i === 4 ? { ...rl, layerMatrix: Float32Array.from(rl.layerMatrix, (v, k) => (k === 6 ? v + 50 : v)) } : rl)), at = (l: RenderLayer[]) => h.lying(l, false).map((m) => [...m.rl.layerMatrix]);
    expect(at(held)).toEqual(at(layers));
    const input = (l: RenderLayer[]): RenderInput => ({ project: p, style: 'cutout' as never, layers: l, backgroundImage: null, hands: h.lying(l, false) });
    expect([...movedSince(input(layers), input(held))!.keys()]).toEqual([layers[4].layer.id]);
  });

  it('change nothing of what lies on the card: the sheets and the glue of 3D paper are the same with them and without', async () => {
    const { p, layers, ppm } = await card('pot', 0), h = new HandMarks(), input = (hands?: RenderInput['hands']): RenderInput => ({ project: p, style: 'cutout' as never, layers, backgroundImage: null, hands });
    h.plan(p, layers, ppm);
    const a = buildScene3D(input()), b = buildScene3D(input(h.lying(layers, false)));
    expect(b.sheets.map((s) => [s.id, s.meshVersion])).toEqual(a.sheets.map((s) => [s.id, s.meshVersion]));
    expect(b.solids.map((s) => [s.id, s.meshVersion])).toEqual(a.solids.map((s) => [s.id, s.meshVersion]));
    expect(a.inks).toHaveLength(0);
    expect(new Set(b.inks.map((q) => q.layerId)).size).toBeGreaterThan(0.8 * h.last.marks);
    // (what lies under a piece is drawn before it, what lies on it after it, and only there)
    for (const m of h.lying(layers, false)) for (const q of b.inks.filter((k) => k.layerId === m.rl.layer.id)) {
      const first = b.sheets.findIndex((s) => s.layerId === m.host), on = b.sheets.findIndex((s) => s.id === q.sheet);
      if (m.place === 'under') expect([on < first, q.above <= first]).toEqual([true, true]);
      if (m.place === 'on' && m.host) expect(b.sheets[on].layerId).toBe(m.host);
    }
  }, 60000);
});
