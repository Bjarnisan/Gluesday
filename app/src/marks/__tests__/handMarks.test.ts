// What hands leave on a card (src/marks, RND-240): how much at which level, where, and what it must never do.
import { beforeAll, describe, expect, it, vi } from 'vitest';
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
import { inkFilm } from '../../raytrace/films';
import { toSrgb } from '../../three/render/mixing';
import { srgbToLinear } from '../../three/scene3d/linear';
import { Ground, lightOf, offEdge } from '../ground';
import { planMarks, type Mark } from '../plan';
import { seen } from './seen';

vi.mock('../../build/marks/tooth', () => import('./paperStandIn'));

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

  it('Kindergarten has about half of what Daycare has, Weekend crafter next to nothing, and nowhere does it take over the card', () => {
    const at = [0, 0.25, 0.5].map((skill) => MARK_CARDS.map((c) => { const { p, layers, ppm } = made.get(`${c}${skill}`)!; return seen(p, layers, ppm, 400).share; }));
    const [daycare, kindergarten, weekend] = at.map((v) => v.reduce((a, b) => a + b / v.length, 0));
    expect(kindergarten / daycare).toBeGreaterThan(0.25);
    expect(kindergarten / daycare).toBeLessThan(0.7);
    expect(weekend).toBeLessThan(0.4 * kindergarten);
    // (of the card, by more than 12 of 255: with 9 % the eye went to the stains first)
    expect(Math.max(...at.flat())).toBeLessThan(5);
  }, 60000);

  // (photos of the second round: glue read as coffee, rubbed-off black as bristles)
  it('dried glue keeps the colour of white paper: every channel within 6 %, and within 2 % of each other, drawn by any view', () => {
    const PAPER = [0.97, 0.965, 0.955] as const, lin = PAPER.map(srgbToLinear) as unknown as [number, number, number], what = new Set<string>();
    for (const m of [...all('daycare'), ...all('kindergarten')]) {
      if (!['glue', 'puddle', 'wiped'].includes(m.what)) continue;
      what.add(m.what);
      const { rgba, map, w, h } = m.picture, flat = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < rgba.length; i += 4) if (map[i + 1] > 60) { n++; for (let c = 0; c < 3; c++) flat[c] += (rgba[i + c] / 255 + (1 - rgba[i + 3] / 255) * PAPER[c]) / PAPER[c]; }
      // (3D paper and photos: the same picture as a film in linear light. A dot's brightness there is that of its light)
      const film = inkFilm({ piece: { key: 'm', width: w, height: h, albedo: { width: w, height: h, data: rgba }, ink: { multiply: false, map, gloss: true } }, opacity: 1, under: lin, toUv: [10 / w, 0, 0, 10 / h, 0, 0] } as never, true)!, lit = [0, 0, 0];
      let k = 0;
      for (let i = 0; i < film.tex.data.length; i += 4) if (film.skin!.data[i + 2] > 60) { k++; for (let c = 0; c < 3; c++) lit[c] += toSrgb(srgbToLinear(film.tex.data[i + c] / 255) + (1 - film.tex.data[i + 3] / 255) * lin[c]) / PAPER[c]; }
      for (const mean of [flat.map((v) => v / n), lit.map((v) => v / k)]) {
        for (const v of mean) expect(Math.abs(v - 1), m.what).toBeLessThan(0.06);
        expect(Math.max(...mean) - Math.min(...mean), m.what).toBeLessThan(0.02);
      }
    }
    expect([...what].sort()).toEqual(['glue', 'puddle', 'wiped']);
  });

  it('a puddle is left at Daycare only, and one on a card at most', () => {
    for (const c of MARK_CARDS) expect(plans.get(`${c} daycare`)!.filter((m) => m.what === 'puddle').length, c).toBeLessThanOrEqual(1);
    expect(all('daycare').some((m) => m.what === 'puddle')).toBe(true);
    for (const n of ['kindergarten', 'weekend']) expect(all(n).filter((m) => m.what === 'puddle')).toEqual([]);
  });

  it('no dot of a rub, a smear or a print is more than 40 % darker than what it lies on', () => {
    for (const n of ['daycare', 'kindergarten', 'weekend']) for (const m of all(n)) {
      if (m.picture.kind !== 'rub') continue;
      let least = 255;
      for (let i = 0; i < m.picture.rgba.length; i += 4) least = Math.min(least, m.picture.rgba[i], m.picture.rgba[i + 1], m.picture.rgba[i + 2]);
      expect(least / 255, m.what).toBeGreaterThanOrEqual(0.6);
    }
  });

  /** A rub without its grain: the mean of a mm round every dot; -1 where the piece it came off covers it. */
  const evened = (m: Mark, r = 5): { at: Float32Array; w: number; h: number } => {
    const { rgba, w, h, x, y } = m.picture, sum = new Float64Array((w + 1) * (h + 1)), n = new Float64Array((w + 1) * (h + 1)), at = new Float32Array(w * h).fill(-1);
    const free = (i: number, j: number): boolean => offEdge(m.host!, x + i / 10, y + j / 10) < -0.2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (j + 1) * (w + 1) + i + 1, ok = free(i, j);
      sum[k] = sum[k - 1] + sum[k - w - 1] - sum[k - w - 2] + (ok ? rgba[4 * (j * w + i)] / 255 : 0);
      n[k] = n[k - 1] + n[k - w - 1] - n[k - w - 2] + (ok ? 1 : 0);
    }
    for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
      const a = (j - r) * (w + 1) + i - r, b = a + 2 * r + 1, c = (j + r + 1) * (w + 1) + i - r, d = c + 2 * r + 1, all = n[d] - n[b] - n[c] + n[a];
      if (free(i, j) && all > 0) at[j * w + i] = (sum[d] - sum[b] - sum[c] + sum[a]) / all;
    }
    return { at, w, h };
  };

  // (the limit is the one the soft cloud of the third round had; the grain of the paper, which was missing there, is evened out first)
  it('a rub is soft on all sides and has no strokes: but for the grain of the paper it nowhere changes by more than 6 % from one dot to the third beside it', () => {
    for (const m of all('daycare')) {
      if (m.what !== 'rubbed') continue;
      const { at, w, h } = evened(m);
      let most = 0;
      for (let j = 0; j < h - 3; j++) for (let i = 0; i < w - 3; i++) {
        const a = at[j * w + i], b = at[j * w + i + 3], c = at[(j + 3) * w + i];
        if (a >= 0 && b >= 0) most = Math.max(most, Math.abs(a - b));
        if (a >= 0 && c >= 0) most = Math.max(most, Math.abs(a - c));
      }
      expect(most).toBeLessThan(0.06);
    }
  });

  /** All dots of the rubs of the three cards: how dark, next to what is round it; how high its sheet stands there; how much of the sheet is reached. */
  const dotsOfRubs = (what: Mark['what'][]): { dark: number; near: number; high: number; press: number }[] => MARK_CARDS.flatMap((c) => {
    const { p, layers, ppm } = made.get(`${c}0`)!, g = new Ground(p, layers, ppm), out: { dark: number; near: number; high: number; press: number }[] = [];
    for (const m of plans.get(`${c} daycare`)!) {
      if (!what.includes(m.what)) continue;
      const { x, y, w, rgba, grip } = m.picture, { at } = evened({ ...m, host: m.what === 'rubbed' ? m.host : ({ ...m.host!, piece: { ...m.host!.piece, fields: m.host!.piece.fields.map((v) => -v) } } as Mark['host']) });
      for (let i = 0; i < at.length; i += 3) if (at[i] >= 0 && grip!.press[i] > 12) out.push({ dark: 1 - rgba[4 * i] / 255, near: 1 - at[i], high: g.toothAt(x + ((i % w) + 0.5) / 10, y + (Math.floor(i / w) + 0.5) / 10, m.host!.n + (m.what === 'rubbed' ? 0 : 1)).high, press: grip!.press[i] / 255 });
    }
    return out;
  });
  const goTogether = (v: readonly (readonly [number, number])[]): number => {
    const mean = (k: 0 | 1): number => v.reduce((a, b) => a + b[k], 0) / v.length, a = mean(0), b = mean(1);
    let ab = 0, aa = 0, bb = 0;
    for (const [p, q] of v) (ab += (p - a) * (q - b)), (aa += (p - a) ** 2), (bb += (q - b) ** 2);
    return ab / Math.sqrt(aa * bb);
  };

  // (photo of the third round: two soft grey clouds, as of an airbrush)
  it('rubbed-off colour lies on the bumps of its paper: inside a rub it is dark where the sheet stands high', () => {
    for (const what of ['rubbed', 'soiled'] as const) {
      const v = dotsOfRubs([what]);
      expect(v.length, what).toBeGreaterThan(5000);
      expect(goTogether(v.map((d) => [d.dark - d.near, d.high])), what).toBeGreaterThan(0.4);
    }
  });

  it('it gets less by fewer bumps, not by a paler grey', () => {
    const v = dotsOfRubs(['rubbed', 'soiled']), part = (a: number, b: number) => {
      const d = v.filter((k) => k.press > a && k.press <= b), on = d.filter((k) => k.dark > 0.12);
      return { touched: on.length / d.length, dark: on.reduce((s, k) => s + k.dark, 0) / on.length };
    };
    const near = part(0.42, 1), far = part(0.12, 0.25);
    expect(far.touched).toBeLessThan(0.5 * near.touched);
    expect(far.dark).toBeGreaterThan(0.75 * near.dark);
  });

  it('it is most beside the piece it came off', () => {
    for (const m of all('daycare')) {
      if (m.what !== 'rubbed') continue;
      const { x, y, w, grip } = m.picture, sum = [0, 0], n = [0, 0];
      grip!.press.forEach((v, i) => { const d = -offEdge(m.host!, x + (i % w) / 10, y + Math.floor(i / w) / 10), k = d < 0.3 ? -1 : d < 2.5 ? 0 : d > 7 ? 1 : -1; if (v && k >= 0) (sum[k] += v), n[k]++; });
      if (n[1] > 200) expect(sum[0] / n[0]).toBeGreaterThan(1.4 * (sum[1] / n[1]));
    }
  });

  it('a photo is told how hard it was pressed on, and asks its own bumps: matt, and never darker than the same 40 %', () => {
    for (const m of all('daycare')) {
      if (m.what !== 'rubbed' && m.what !== 'soiled') continue;
      const { rgba, map, w, h, grip } = m.picture, film = inkFilm({ piece: { key: 'm', width: w, height: h, albedo: { width: w, height: h, data: rgba }, ink: { multiply: true, map, grip } }, opacity: 1, under: [1, 1, 1], toUv: [10 / w, 0, 0, 10 / h, 0, 0] } as never, true)!;
      expect(film.grip).toBe('rub');
      let most = 0;
      for (let i = 3; i < film.tex.data.length; i += 4) most = Math.max(most, film.tex.data[i]);
      // (in light: 0.6 of its brightness in sRGB is this much of it. The bumps never take more than all of it: bite.ts held)
      expect(most / 255).toBeLessThan(1 - 0.6 ** 2.2);
      expect(grip!.press.some((v) => v > 40)).toBe(true);
    }
  });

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
