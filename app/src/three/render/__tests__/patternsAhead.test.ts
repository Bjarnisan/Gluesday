// The patterns of papers and foil (three/material/textures.ts) were made on the page by the first sheet that asked: one stop of 0.3 to 0.9 s each, once in
// the middle of a zoom over a card just opened. Workers make them now, before the sheets get their looks. Counted as work (util/__tests__/workOf.ts).
import { expect, it, vi } from 'vitest';
import type { Texture } from 'three';
import { ThreeRenderer } from '../ThreeRenderer';
import type { PaperTypeId } from '../../../model/types';
import { counted } from '../../../util/__tests__/workOf';

const PAPERS: PaperTypeId[] = ['kraft', 'crepe', 'foil', 'kraft', 'construction'];
// (a page without workers would make them itself: here the worker's own function does, in modules of its own, as a worker has)
const asked: string[] = [];
vi.mock('../../../raytrace/photo/heavy', () => ({
  heavy: async (_: string, { of }: { of: never }) => {
    asked.push(JSON.stringify(of));
    return off.makePattern(of);
  },
}));
let off: typeof import('../../material/textures');

it('a card is made ready only once the patterns of its papers have come, and not at all if it is not wanted by then', async () => {
  const did: string[] = [], three = { resetState() {}, setRenderTarget() {}, compile() {}, render() {}, info: { programs: [] } };
  let come = (): void => {};
  const r = Object.assign(Object.create(ThreeRenderer.prototype), {
    three, gone: false, kit: { gl: { isContextLost: () => false } },
    sheets: { patterns: () => new Promise<void>((ok) => (come = () => (did.push('come'), ok()))), *ahead() { did.push('ahead'); return []; } },
  }) as { dressNow(i: unknown, built: unknown, wanted: () => boolean): Promise<void> };
  for (const wanted of [true, false]) {
    const done = r.dressNow({ project: {} }, { sheets: [] }, () => wanted);
    await new Promise((ok) => setTimeout(ok, 5));
    expect(did).toEqual([]);
    come();
    await done;
    expect(did.splice(0)).toEqual(wanted ? ['come', 'ahead'] : ['come']);
  }
});

it('the sheets of a card find the patterns of their papers ready, byte for byte those the page would have made', async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  g.requestAnimationFrame ??= () => 0;
  off = await import('../../material/textures');
  const load = async () => {
    const [E, sheets, lighting, scene3d, factory, textures] = await Promise.all([import('../../../engine/Engine'), import('../sheets'), import('../lighting'), import('../../scene3d'), import('../../../model/factory'), import('../../material/textures')]);
    return { engine: E.engine, ...sheets, ...lighting, ...scene3d, ...factory, textures };
  };
  const card = async (m: Awaited<ReturnType<typeof load>>) => {
    m.engine.builder.setWorkers(false);
    const p = m.createProject({ dpi: 60 });
    p.id = 'p_patterns';
    p.layers = PAPERS.map((type, i) => { const l = m.createShapeLayer(p, 'rect', '#b48c64'); return { ...l, id: `l${i}`, seed: 7 + i, look: { ...l.look, paper: { ...l.look?.paper, type } } }; });
    for (const l of p.layers) await m.engine.builder.ensure(p, l);
    m.textures.paperTextures(); // (the shared ones have a worker of their own)
    return { p, scene: m.buildScene3D(m.engine.renderInput(p)), set: new m.SheetSet(new m.SampledLights().u) };
  };
  const run = (steps: Generator<void, unknown>): unknown => { for (;;) { const r = steps.next(); if (r.done) return r.value; } };
  const made: Record<string, { work: number; of: Map<string, Uint8Array> }> = {};
  for (const way of ['page', 'workers'])
    await counted(load, async (m, workOf) => {
      const { p, scene, set } = await card(m);
      if (way === 'workers') {
        const wait = set.patterns(scene, p);
        expect(wait).not.toBeNull();
        await wait;
        expect(set.patterns(scene, p)).toBeNull();
      }
      const work = workOf(() => run(set.ahead(scene, p)));
      // (asked again they are there: these are the ones the looks were given)
      const of = new Map<string, Uint8Array>(), bytes = (t: Texture): Uint8Array => (t.image as { data: Uint8Array }).data;
      const again = workOf(() => { for (const id of ['kraft', 'crepe'] as const) { const t = m.textures.ownTextures(id, 4)!; of.set(`${id} relief`, bytes(t.tooth)); of.set(`${id} form`, bytes(t.form)); } of.set('foil', bytes(m.textures.facetTexture(true))); });
      expect(again).toBeLessThan(100);
      made[way] = { work, of };
      set.dispose();
    });
  expect(asked.map((q) => JSON.parse(q)).map((q) => q.tile ?? q.facets).sort()).toEqual(['crepe', 'foil', 'kraft']);
  for (const [k, a] of made.page.of) { const b = made.workers.of.get(k)!; expect(a.length === b.length && a.every((v, n) => v === b[n]), k).toBe(true); }
  expect(made.workers.work / made.page.work, `page ${made.page.work}, with workers ${made.workers.work}`).toBeLessThan(0.02);
}, 240_000);
