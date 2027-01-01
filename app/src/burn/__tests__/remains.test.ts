/** What is left of a pom-pom or a tinsel stem when it has burnt away: it stays on the card, and while the match is held it is seen at once (burn/remains.ts). */
import { describe, expect, it } from 'vitest';
import { buildSprite } from '../../craftbox/sprites';
import { craftSpec, createCraftLayer, staysBurnt } from '../../craftbox/model';
import type { BuiltLayer } from '../../build/types';
import { decodeBurn } from '../../model/burn';
import { createProject, createShapeLayer } from '../../model/factory';
import type { CraftLayer, Layer, Project } from '../../model/types';
import { buildGrid, burnResult, type Shapes } from '../grid';
import { burntThrough, levelsThatStay } from '../remains';
import { layerMatrix } from '../../engine/Engine';

const card = (...of: ((k: number) => Layer)[]): Project => {
  const p = createProject({ dpi: 100, sizeMm: { w: 80, h: 80 } });
  p.layers = of.map((f) => f(p.canvas.dpi / 25.4));
  return p;
};
const ball = (over: Partial<CraftLayer> = {}) => (k: number): Layer => ({ ...createCraftLayer('pompom', 40 * k, 40 * k, { sizeMm: 18, seed: 3 }), id: 'ball', ...over });
const stem = (k: number): Layer => ({ ...createCraftLayer('yarn', 40 * k, 15 * k, { yarn: 'tinsel', path: [[-20 * k, 0], [20 * k, 0]], seed: 3 }), id: 'stem' });
const shapesOf = (p: Project): Shapes => {
  const built = new Map(p.layers.filter((l): l is CraftLayer => l.kind === 'craft').map((l) => [l.id, { layerId: l.id, buildScale: 1, pieces: [], craft: buildSprite(craftSpec(p, l, 1), p.canvas.dpi / 25.4, 1), version: 'v' } as unknown as BuiltLayer]));
  return { built: (l) => built.get(l.id), matrix: (l) => layerMatrix(l, null) };
};
/** All of that thing burnt, and the card under it if `card`. */
function burnt(p: Project, id: string, card = false): ReturnType<typeof burnResult> {
  const shapes = shapesOf(p), g = buildGrid(p, shapes), l = g.level.get(id)!;
  for (const level of card ? [0, l] : [l]) for (let i = 0; i < g.sim.f[level].length; i++) if (g.sim.mat[l][i]) (g.sim.f[level][i] = 0), (g.sim.Tmax[i] = 1), (g.sim.c[level][i] = 1);
  return burnResult(g, shapes);
}

describe('what fire leaves of a thing', () => {
  it('a ball and a stem that burnt right through stay on the card as long as something is under them', () => {
    for (const [p, id] of [[card(ball()), 'ball'], [card(stem), 'stem']] as const) {
      const had = burnt(p, id).layers.find((c) => c.id === id)!;
      expect(had.remove, id).toBeUndefined();
      expect(decodeBurn(had.burn!).gone.some((v) => v > 200), id).toBe(true);
      expect(burnt(p, id, true).layers, id).toContainEqual({ id, remove: true });
    }
  });
  it('one from before goes, as it did', () => {
    expect(burnt(card(ball({ bodyV: undefined })), 'ball').layers).toContainEqual({ id: 'ball', remove: true });
  });
  it('only such things have a picture of what is left, in their own level, with what lies under them', () => {
    const paper = (k: number): Layer => { const l = createShapeLayer(createProject(), 'rect'); l.id = 'paper'; l.width = l.height = 30 * k; l.transform = { ...l.transform, x: 40 * k, y: 40 * k }; return l; };
    const p = card(paper, ball()), level = new Map([['paper', 1], ['ball', 2]]), [one, ...more] = levelsThatStay(p, level);
    expect(more).toEqual([]);
    expect([one.level, one.layers.map((l) => l.id), one.things.map((l) => l.id)]).toEqual([2, ['paper', 'ball'], ['ball']]);
    const q = card(paper, ball({ bodyV: undefined }));
    expect(levelsThatStay(q, level)).toEqual([]);
    expect(p.layers[1]).not.toHaveProperty('burn'); // (the card itself is not touched)
  });
  it('it is the same thing, charred all over', () => {
    const p = card(ball()), l = p.layers[0] as CraftLayer, all = burntThrough(l, p.canvas.dpi), g = decodeBurn(all.burn!), k = p.canvas.dpi / 25.4;
    expect(staysBurnt(all)).toBe(true);
    expect(g.scorch.every((v) => v > 240)).toBe(true);
    expect([g.x0, g.y0].every((v) => v < -9 * k)).toBe(true);
    expect(g.x0 + g.w * g.cell).toBeGreaterThan(9 * k);
    const sum = (c: CraftLayer, of: 0 | 3): number => buildSprite(craftSpec(p, c, 1), k, 1).alb.reduce((n, v, i) => n + (i % 4 === of ? v : 0), 0);
    expect(sum(all, 3)).toBeLessThan(0.95 * sum(l, 3));
    expect(sum(all, 0)).toBeLessThan(0.3 * sum(l, 0));
  });
});
