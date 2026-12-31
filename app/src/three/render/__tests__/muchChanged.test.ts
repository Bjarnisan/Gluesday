/** 3D paper after a fire: the card from before stays in the picture while the burnt one is built in steps, and what was made of it is thrown away when the card changes. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RenderInput } from '../../../render/contracts';
import type { Project } from '../../../model/types';
import type { Scene3D } from '../../scene3d';

const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;

/* eslint-disable @typescript-eslint/no-explicit-any */
let make: (p: Project) => RenderInput, start: Project, burnt: Project, Three: any, Builder: typeof import('../../scene3d').SceneBuilder;
const keyOf = (i: RenderInput): unknown[] => [i.project.burn, i.project.background, i.layers.length, ...i.layers.flatMap((l) => [l.layer, l.built, ...l.layerMatrix])];

beforeAll(async () => {
  const [E, f, grid, edges, T, S] = await Promise.all([
    import('../../../engine/Engine'), import('../../../model/factory'), import('../../../burn/grid'), import('../../../burn/edges'), import('../ThreeRenderer'), import('../../scene3d'),
  ]);
  [Three, Builder] = [T.ThreeRenderer, S.SceneBuilder];
  E.engine.builder.setWorkers(false);
  const p = { ...f.createProject({ dpi: 100, sizeMm: { w: 70, h: 90 } }), id: 'three after the fire' }, { widthPx: W, heightPx: H } = p.canvas;
  const piece = (id: string, x: number) => { const l = f.createShapeLayer(p, 'rect', '#b03a2e'); return { ...l, id, seed: 5, width: 0.4 * W, height: 0.3 * H, transform: { ...l.transform, x: x * W, y: 0.4 * H, rotation: 0 } }; };
  p.layers = [piece('a', 0.2), piece('b', 0.7)];
  start = p;
  const shapes = { built: (l: any) => E.engine.builder.latest(l.id), matrix: E.layerMatrix } as any;
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  const fire = grid.buildGrid(p, shapes);
  edges.singeEdges(fire, 0.5, 3);
  fire.sim.crumble();
  // (as the store does: only what changed is new)
  burnt = { ...p, layers: p.layers.map((l) => ({ ...l })) };
  grid.writeBurn(burnt, grid.burnResult(fire, shapes));
  // (the pieces as they came from the builder for each card, whichever is asked for)
  const inputs = new Map<unknown, RenderInput>();
  for (const q of [start, burnt]) { for (const l of q.layers) await E.engine.builder.ensure(q, l); inputs.set(q.burn, E.engine.renderInput(q)); }
  make = (q) => { const has = inputs.get(q.burn)!; return { ...has, project: q, layers: has.layers.map((rl, i) => { const l = q.layers[i]; return l.transform === has.project.layers[i].transform ? { ...rl, layer: l === has.project.layers[i] ? rl.layer : l } : { ...rl, layer: l, layerMatrix: E.layerMatrix(l, rl.built) }; }) }; };
}, 60_000);

let r: any, state: { holding: boolean; building: boolean }, whole: Scene3D, drawn: string[];
beforeEach(() => {
  const builder = new Builder(), first = make(start);
  whole = builder.build(first);
  state = { holding: false, building: false };
  drawn = [];
  r = Object.assign(Object.create(Three.prototype), {
    host: { interacting: () => state.holding, building: () => state.building }, builder, again: null, held: null, pose: undefined, want: { passes: 64, spread: true }, filing: false, gone: false, pending: null,
    invalidate: () => void drawn.push('again'), putOff: () => ({ later: undefined, note: (s: unknown) => s }),
    scene: { key: keyOf(first), built: whole, scene: whole, epoch: 0, shapes: 0, from: first },
  });
});
/** One picture of this card: the scene it goes on from. */
const picture = (p: Project): Scene3D => { const i = make(p); return r.rebuilt(i, keyOf(i), 0, undefined, null).built; };
const bits = (s: Scene3D): string => [s.version, s.topMm, ...[...s.sheets, ...s.solids].map((q) => `${q.id} ${q.meshVersion} ${q.mesh.position.reduce((n, v, k) => (Math.imul(n, 31) + Math.round(v * 1e6) + k) | 0, 7)} ${q.mesh.index.length}`)].join('\n');
const sameBits = (a: Scene3D, b: Scene3D): void => {
  expect(bits(a)).toBe(bits(b));
  a.sheets.forEach((s, i) => expect(s.mesh.position).toEqual(b.sheets[i].mesh.position));
};

describe('3D paper after a fire', () => {
  it('shows the card from before until the burnt one is there, which is the one that is built in one go', async () => {
    expect(picture(burnt)).toBe(whole);
    const { again } = r;
    let told = false;
    void again.burnt.until.then(() => (told = true));
    expect(r.pending).not.toBeNull();
    expect(picture(burnt)).toBe(whole);
    expect(r.again).toBe(again);
    await again.job.done;
    await Promise.resolve();
    // (built, and still not in a picture: what waits for it goes on waiting)
    expect([drawn.length, told]).toEqual([1, false]);
    const now = picture(burnt);
    await Promise.resolve();
    expect(told).toBe(true);
    expect(r.again).toBeNull();
    expect(now).not.toBe(whole);
    expect(r.scene.epoch).toBe(1);
    sameBits(now, new Builder().build(make(burnt)));
    // and back again, as undo does
    expect(picture(start)).toBe(now);
    await r.again.job.done;
    sameBits(picture(start), whole);
  }, 60_000);

  it('throws away what it has when the card changes meanwhile, and builds the card as it now is', async () => {
    picture(burnt);
    const { again } = r, other = { ...burnt, background: { ...burnt.background, color: '#336699' } };
    let told = false;
    void again.burnt.until.then(() => (told = true));
    expect(picture(other)).toBe(whole);
    expect(await again.job.done).toBeUndefined();
    expect(told).toBe(true);
    expect(r.again).not.toBe(again);
    await r.again.job.done;
    sameBits(picture(other), new Builder().build(make(other)));
    // taken back before it is there: nothing is built
    r.scene = { ...r.scene, built: whole, scene: whole, key: keyOf(make(start)), from: make(start) };
    picture(burnt);
    const last = r.again;
    expect(picture(start)).toBe(whole);
    expect(r.again).toBeNull();
    expect(await last.job.done).toBeUndefined();
  }, 60_000);

  it('waits for the pieces that burnt, and is built once, not first with the old ones', async () => {
    const all = make(burnt), was = make(start), early: RenderInput = { ...all, layers: all.layers.map((rl, i) => ({ ...rl, built: was.layers[i].built })) };
    const show = (i: RenderInput): Scene3D => r.rebuilt(i, keyOf(i), 0, undefined, null).built;
    state.building = true;
    expect(show(early)).toBe(whole);
    expect([r.again.job, !!r.again.burnt]).toEqual([null, true]);
    expect(show(early)).toBe(whole);
    state.building = false;
    expect(show(all)).toBe(whole);
    await r.again.job.done;
    sameBits(show(all), new Builder().build(all));
    // (one that comes later still: the same way)
    r.scene = { ...r.scene, from: early, key: keyOf(early) };
    show(all);
    expect(r.again?.burnt).toBeDefined();
    r.dropAgain();
  }, 60_000);

  it('does not wait under a hand, for a file, or when a piece was moved as well: the card is built in one go there', () => {
    const none = (p: Project): void => { picture(p); expect(r.again).toBeNull(); };
    state.holding = true;
    none(burnt);
    state.holding = false;
    r.filing = true;
    none(burnt);
    r.filing = false;
    none({ ...burnt, layers: burnt.layers.map((l, i) => (i ? l : { ...l, transform: { ...l.transform, x: l.transform.x + 5 } })) });
    // (looked at from closer while it is being built, it goes on)
    picture(burnt);
    const { again } = r;
    state.holding = true;
    picture(burnt);
    expect(r.again).toBe(again);
    r.dropAgain();
  });
});
