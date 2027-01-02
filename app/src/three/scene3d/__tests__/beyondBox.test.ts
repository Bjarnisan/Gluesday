/**
 * What is laid down reads a little more of the table than its own box, and what it is known by has to say so (build.ts layOne): a piece that comes that near
 * without touching changes it, and it is made anew. What moves further off does not make it anew. Each card is changed in one builder and compared, to
 * the last bit, with what a builder makes that knows nothing yet. Small cards: how far something reads does not go by the size of the card.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { singeEdges } from '../../../burn/edges';
import { buildGrid, burnResult, writeBurn } from '../../../burn/grid';
import { engine, layerMatrix } from '../../../engine/Engine';
import { createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';
import { glueLaid } from '../../../model/newMarks';
import type { CutToolId, GlueLayer, GlueTypeId, Layer, PaperTypeId, Project, ShapeLayer } from '../../../model/types';
import { LIFE } from '../../../raytrace/shape/life';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder, type Scene3D } from '..';
import { boxOf } from '../burntSheet';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 1;
beforeAll(() => engine.builder.setWorkers(false));

const K = 100 / 25.4;
const blank = (id: string): Project => {
  setSeededRandom(1);
  const p = { ...createProject({ dpi: 100, sizeMm: { w: 60, h: 60 } }), id };
  setSeededRandom(null);
  return { ...p, background: { ...p.background, overEdge: 'out' }, layers: [] };
};
/** A piece of paper `w` x `h` mm with its middle at x, y (mm from the left and the top). */
function paper(p: Project, id: string, x: number, y: number, w: number, h: number, more: { tool?: CutToolId; paper?: PaperTypeId; glue?: GlueTypeId; up?: number; skill?: number } = {}): ShapeLayer {
  const l = createShapeLayer(p, 'rect', '#b03a2e') as ShapeLayer;
  return {
    ...l, id, seed: 31, width: w * K, height: h * K, elevationMm: more.up ?? 0, transform: { ...l.transform, x: x * K, y: y * K, rotation: 0, scale: 1 },
    look: { ...l.look, cut: { ...l.look?.cut, tool: more.tool ?? 'scissors', skill: more.skill ?? 0.2 }, paper: { ...l.look?.paper, type: more.paper ?? 'cardstock' }, glue: { ...l.look?.glue, type: more.glue ?? 'glue-stick' } },
  };
}
const glue = (p: Project, id: string, type: GlueTypeId, x: number, y: number, long: number): GlueLayer => ({
  ...createGlueLayer(p), id, seed: 12, glue: type, ...(type === 'hot-glue' ? { laid: glueLaid('hot-glue', 0.5) } : {}), strokes: [{ widthMm: 4, points: [-0.5, -0.25, 0, 0.25, 0.5].map((t) => [(x + t * long) * K, y * K]) }],
});
const inputOf = async (p: Project, layers: Layer[]) => {
  const q = { ...p, layers };
  for (const l of layers) await engine.builder.ensure(q, l);
  return engine.renderInput(q);
};
type Input = Awaited<ReturnType<typeof inputOf>>;
/** Which meshes of two scenes are not the same, to the last bit. */
function differs(a: Scene3D, b: Scene3D): string[] {
  const A = [...a.sheets, ...a.solids], B = [...b.sheets, ...b.solids];
  if (A.map((s) => s.id).join() !== B.map((s) => s.id).join()) return ['other things'];
  return A.filter((s, n) => (['position', 'normal', 'index'] as const).some((k) => {
    const x = s.mesh[k], y = B[n].mesh[k];
    return x.length !== y.length || x.some((v, i) => !Object.is(v, y[i]));
  })).map((s) => s.id);
}
const fresh = (i: Input, o = {}): Scene3D => new SceneBuilder().build(i, o);

describe('a piece laid beside another, not touching it', () => {
  /**
   * The sheets of `it` that are another there, once a piece of foil (that lies further beyond its outline than other paper) has come from far off to `gap` mm
   * right of the box of each. The lattice of the ground is not where the boxes are: both lie a little further along it each time.
   */
  async function beside(gap: number, look: Parameters<typeof paper>[6], o = {}): Promise<Set<string>> {
    const p = blank('beside'), changed = new Set<string>();
    for (const off of [0, 0.1, 0.2, 0.3]) {
      const it = paper(p, 'it', 24 + off, 24, 15, 11, look), low = (x: number, y: number) => paper(p, 'low', x, y, 9, 9, { paper: 'foil' });
      const far = await inputOf(p, [low(52, 52), it]), was = fresh(far, o), one = new SceneBuilder(), left = boxOf(was.sheets.find((s) => s.layerId === 'low' && s.kind === 'paper')!.mesh)[0];
      one.build(far, o);
      for (const s of was.sheets.filter((q) => q.layerId === 'it')) {
        const at = await inputOf(p, [low(52 + boxOf(s.mesh)[2] + gap - left, 24), it]), now = fresh(at, o);
        expect(differs(one.build(at, o), now), `${s.id}, ${off}`).toEqual([]);
        if (differs(was, now).includes(s.id)) changed.add(s.kind);
      }
    }
    return changed;
  }
  it.each([0.1, 0.4, 0.6])('%f mm from its box: the film of glue is as if it was made so', async (gap) => expect([...(await beside(gap, {}))]).toContain('film'), 60_000);
  it.each([0.1, 0.4])('%f mm from its box: thin paper, and the glue under it', async (gap) => expect([...(await beside(gap, { paper: 'tissue' }))].sort()).toEqual(gap < 0.2 ? ['film', 'paper'] : ['film']), 60_000);
  it('in a photo, whose ground is finer', async () => expect([...(await beside(0.1, {}, { photo: LIFE }))]).toContain('film'), 60_000);

  it('the long fibres of torn washi lie on what is under them millimetres from its box', async () => {
    const p = blank('fibres'), it = paper(p, 'it', 24, 24, 15, 11, { tool: 'torn', paper: 'washi', skill: 0.9 }), one = new SceneBuilder(), seen: Scene3D['sheets'][number]['mesh'][] = [];
    for (const x of [52, 40, 39, 38, 37.5]) {
      const input = await inputOf(p, [paper(p, 'low', x, 24, 9, 14), it]), now = one.build(input);
      expect(differs(now, fresh(input)), `${x}`).toEqual([]);
      seen.push(now.sheets.find((s) => s.layerId === 'it' && s.kind === 'paper')!.mesh);
    }
    // (37.5: its edge 1.5 mm from the paper's own)
    expect(new Set(seen).size).toBeGreaterThan(1);
  }, 60_000);

  it('dragged past it further off, it makes nothing anew but itself', async () => {
    const p = blank('past'), neat = { skill: 0.9 }, one = new SceneBuilder(), made: number[] = [];
    const lie = [paper(p, 'it', 24, 14, 15, 11, neat), paper(p, 'washi', 24, 30, 15, 11, { ...neat, tool: 'torn', paper: 'washi' }), paper(p, 'up', 24, 46, 15, 11, { ...neat, up: 3 }), glue(p, 'line', 'glue-stick', 24, 54, 11)], low = (x: number, y: number) => paper(p, 'low', x, y, 9, 9, neat);
    // (glue comes out from under a piece by millimetres, and fibres stand out of washi: the farthest of all that)
    const was = fresh(await inputOf(p, [low(50, 14), ...lie])), end = (id: string, side: 0 | 2) => was.sheets.filter((s) => s.layerId === id && (id !== 'low' || s.kind === 'paper')).map((s) => boxOf(s.mesh)[side]);
    const right = Math.max(...lie.flatMap((l) => end(l.id, 2))) - (end('low', 0)[0] - 50);
    // (so far is its left edge from the right ends of the others, mm)
    for (const clear of [9, 5, 3, 2, 1.5, 1.2, 1]) for (const y of [14, 30, 46, 54]) {
      const input = await inputOf(p, [low(right + clear, y), ...lie]);
      expect(differs(one.build(input), fresh(input)), `${clear} ${y}`).toEqual([]);
      made.push(one.stats.meshed);
    }
    // (the piece, and the glue under it)
    expect(made.slice(1)).toEqual(made.slice(1).map(() => 2));
  }, 60_000);
});

it('hot glue beside a piece that is pressed on hot glue holds it flat: as it lies now, in a photo', async () => {
  const p = blank('held'), on = glue(p, 'under', 'hot-glue', 16, 30, 10), it = paper(p, 'it', 20, 30, 22, 14, { glue: 'hot-glue' }), one = new SceneBuilder(), o = { photo: LIFE };
  const seen = new Set<string>();
  for (const x of [54, 39, 36, 54]) {
    const input = await inputOf(p, [on, glue(p, 'beside', 'hot-glue', x, 30, 4), it]), now = fresh(input, o);
    expect(differs(one.build(input, o), now), `${x}`).toEqual([]);
    seen.add(now.sheets.find((s) => s.layerId === 'it')!.mesh.position.slice(0, 3000).join());
  }
  expect(seen.size).toBeGreaterThan(1);
}, 60_000);

it('the burnt edge of a card is held down by what is glued on it now, and is not made anew for what moves further in', async () => {
  const b = blank('burnt edge'), p: Project = { ...b, background: { ...b.background, edge: 'burned' } }, one = new SceneBuilder(), cards: Scene3D['sheets'][number]['mesh'][] = [];
  for (const [x, y] of [[30, 30], [32, 31], [7, 30], [7, 36], [30, 30]]) {
    const input = await inputOf(p, [paper(p, 'it', x, y, 10, 10)]), now = one.build(input);
    expect(differs(now, fresh(input)), `${x} ${y}`).toEqual([]);
    cards.push(now.sheets[0].mesh);
  }
  expect(cards[1]).toBe(cards[0]);
  expect(cards[2].position).not.toEqual(cards[1].position);
  expect(cards[3].position).not.toEqual(cards[2].position);
}, 60_000);

it('glue over a burnt hole ends where the paper under it ends now', async () => {
  const p = blank('hole'), shapes = { built: () => undefined, matrix: layerMatrix } as never, g = buildGrid(p, shapes);
  for (let t = 0; t < 2.4; t += 1 / 60) { g.sim.permit(30, 30, 9); g.sim.stepHeld(1 / 60, t < 2 ? [{ x: 30, y: 30, power: 4, radius: 3.6 }] : [], t < 2 ? 0 : 3.2); }
  singeEdges(g, 0.5, 3);
  g.sim.crumble();
  writeBurn(p, burnResult(g, shapes));
  const line = glue(p, 'line', 'glue-stick', 30, 30, 24), one = new SceneBuilder(), ends = new Set<number>();
  for (const x of [27, 28, 31, 27]) {
    const input = await inputOf(p, [paper(p, 'it', x, 30, 7, 12), line]), now = fresh(input);
    expect(differs(one.build(input), now), `${x}`).toEqual([]);
    ends.add(now.sheets.find((s) => s.layerId === 'line')!.mesh.index.length);
  }
  expect(ends.size).toBeGreaterThan(1);
}, 60_000);
