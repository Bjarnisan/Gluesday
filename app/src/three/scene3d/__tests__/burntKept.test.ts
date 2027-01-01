/** What is slow to find out about a burn (where the hole ends, how its rim bends, where glue ends at it) is kept between builds, and is what it would be worked out anew. */
import { describe, expect, it, vi } from 'vitest';
import { singeEdges } from '../../../burn/edges';
import { buildGrid, burnResult, writeBurn } from '../../../burn/grid';
import { engine, layerMatrix } from '../../../engine/Engine';
import * as cut from '../../../geometry/cutAway';
import { createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { KeptFew } from '../keptFew';
import { SceneBuilder, type Scene3D } from '../index';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 1;
vi.mock('../../../geometry/cutAway', async (real) => { const m = await real<typeof cut>(); return { ...m, keptInside: vi.fn(m.keptInside), distanceTo: vi.fn(m.distanceTo) }; });

async function burnt(): Promise<Project> {
  engine.builder.setWorkers(false);
  const p = { ...createProject({ dpi: 100, sizeMm: { w: 80, h: 100 } }), id: 'kept after the fire' }, { widthPx: W, heightPx: H } = p.canvas;
  p.layers = [0.3, 0.7].map((x, n) => { const l = createShapeLayer(p, 'rect', '#2e6b3a'); return { ...l, id: `l${n}`, seed: 3 + n, width: 0.35 * W, height: 0.3 * H, transform: { ...l.transform, x: x * W, y: 0.5 * H } }; });
  for (const l of p.layers) await engine.builder.ensure(p, l);
  const shapes = { built: (l: { id: string }) => engine.builder.latest(l.id), matrix: layerMatrix } as never, g = buildGrid(p, shapes);
  for (let t = 0; t < 2.4; t += 1 / 60) { g.sim.permit(26, 50, 9); g.sim.stepHeld(1 / 60, t < 2 ? [{ x: 26, y: 50, power: 4, radius: 3.6 }] : [], t < 2 ? 0 : 3.2); }
  singeEdges(g, 0.5, 3);
  g.sim.crumble();
  writeBurn(p, burnResult(g, shapes));
  for (const l of p.layers) await engine.builder.ensure(p, l);
  return p;
}
const same = (a: Scene3D, b: Scene3D): void => {
  expect([a.version, a.topMm, a.sheets.map((s) => s.id)]).toEqual([b.version, b.topMm, b.sheets.map((s) => s.id)]);
  a.sheets.forEach((s, i) => { for (const k of ['position', 'normal', 'index', 'nearFire'] as const) expect(s.mesh[k], `${s.id} ${k}`).toEqual(b.sheets[i].mesh[k]); });
};

describe('a burnt card built again', () => {
  it('asks nothing of the fire a second time, and is the same as one that knows nothing yet', async () => {
    const p = await burnt(), b = new SceneBuilder(), first = b.build(engine.renderInput(p)), asked = vi.mocked(cut.keptInside).mock.calls.length + vi.mocked(cut.distanceTo).mock.calls.length;
    expect(asked).toBeGreaterThan(2);
    const again = b.build(engine.renderInput(p));
    // (where glue ends at the card is asked with what lies on it: glueEnds)
    expect(vi.mocked(cut.keptInside).mock.calls.length + vi.mocked(cut.distanceTo).mock.calls.length - asked).toBeLessThanOrEqual(1);
    same(again, first);
    // (the same marks as another object: nothing that was kept is known by it)
    const input = engine.renderInput(p), anew = new SceneBuilder().build({ ...input, project: { ...input.project, burn: { ...input.project.burn! } } });
    same(anew, first);
  }, 60_000);

  it('is the same when other cards are built in the middle of it, in the same builder', async () => {
    const p = await burnt(), b = new SceneBuilder(), input = engine.renderInput(p), whole = new SceneBuilder().build(input);
    const other = { ...input, project: { ...input.project, burn: undefined }, layers: input.layers.slice(0, 1) };
    const steps = b.buildSteps(input);
    for (let n = 0; ; n++) {
      const r = steps.next();
      if (r.done) { same(r.value, whole); return; }
      if (n % 25 === 5) b.build(other);
    }
  }, 60_000);

  it('with glue between its pieces: what is open is carried on from blob to blob, also when another burnt card is built in the middle', async () => {
    const p = await burnt(), k = 100 / 25.4, glue = (id: string, x: number, y: number) => ({ ...createGlueLayer(p), id, seed: 5, glue: 'hot-glue' as const, strokes: [{ widthMm: 5, points: [[x * k, y * k], [(x + 14) * k, (y + 3) * k]] as [number, number][] }] });
    const [a, b] = p.layers, full: Project = { ...p, layers: [glue('g0', 20, 46), a, glue('g1', 22, 54), b, glue('g2', 30, 50)] }, fewer: Project = { ...p, layers: [b, glue('g3', 18, 50)] };
    for (const q of [full, fewer]) for (const l of q.layers) await engine.builder.ensure(q, l);
    // (the same marks as another object: each of these starts knowing nothing of the fire)
    const fresh = (q: Project) => engine.renderInput({ ...q, burn: { ...q.burn! } }), whole = new SceneBuilder().build(fresh(full)), one = new SceneBuilder(), steps = one.buildSteps(fresh(full));
    expect(whole.solids.length).toBeGreaterThan(0);
    const bits = (s: Scene3D) => s.solids.map((q) => [q.id, q.mesh.position, q.mesh.index]);
    for (let n = 0; ; n++) {
      const r = steps.next();
      if (r.done) { same(r.value, whole); expect(bits(r.value)).toEqual(bits(whole)); return; }
      if (n % 60 === 5) one.build(fresh(fewer));
    }
  }, 120_000);

  it('keeps only a few, the last asked for longest', () => {
    const few = new KeptFew<number>(2), [a, b, c] = [{}, {}, {}];
    let made = 0;
    const get = (of: object, name = ''): number => few.get(of, name, () => ++made);
    expect([get(a), get(b), get(a), get(c), get(a), get(b)]).toEqual([1, 2, 1, 3, 1, 4]);
    expect(get(b, 'else')).toBe(5);
  });
});
