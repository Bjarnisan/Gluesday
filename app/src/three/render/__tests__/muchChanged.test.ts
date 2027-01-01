/**
 * 3D paper when much of the card changes at once (a fire here): the card from before stays in the picture while the new one is built in steps, and what was
 * made of it is thrown away when the card changes. What is quick, small, or under a hand is shown as ever.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
  make = (q) => {
    const has = inputs.get(q.burn)!;
    return { ...has, project: q, layers: q.layers.map((l) => { const i = has.project.layers.findIndex((v) => v.id === l.id), rl = has.layers[i], was = has.project.layers[i]; return l === was ? rl : { ...rl, layer: l, ...(l.transform === was.transform ? {} : { layerMatrix: E.layerMatrix(l, rl.built) }) }; }) };
  };
}, 60_000);

let r: any, state: { holding: boolean; building: boolean; moved: boolean }, whole: Scene3D, drawn: string[];
beforeEach(() => {
  const builder = new Builder(), first = make(start);
  whole = builder.build(first);
  state = { holding: false, building: false, moved: false };
  // (a clock by which nothing is quick, so that every build goes in steps)
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 100));
  drawn = [];
  r = Object.assign(Object.create(Three.prototype, { ready: { value: true } }), {
    host: { interacting: () => state.holding, building: () => state.building, requestRender: () => void drawn.push('again') }, builder, again: null, anew: null, held: null, lack: () => {}, sceneLight: () => ({ light: undefined }), sceneAsk: (i: RenderInput) => ({ input: i, key: keyOf(i), swell: null }), pose: undefined, want: { passes: 64, spread: true }, filing: false, gone: false, pending: null,
    invalidate: () => {}, sheets: { dropSpare: () => {} }, flats: { dropSpare: () => {} }, decals: { dropSpare: () => {} }, dress: async () => {}, putOff: () => ({ later: undefined, note: (s: unknown) => s }),
    scene: { key: keyOf(first), built: whole, scene: whole, epoch: 0, shapes: 0, from: first, raw: first },
  });
});
afterEach(() => void vi.restoreAllMocks());
/** One picture of this card: the scene it goes on from. */
const look = (i: RenderInput): Scene3D => {
  if (state.moved) r.held = {};
  const now = r.shownFor(i);
  r.held = null;
  // (all of one card: what it is drawn from is what its scene was built from, or it is built in one go)
  if (now !== i) expect(now).toBe(r.scene.raw);
  return now === i && keyOf(i).join() !== r.scene.key.join() ? (null as never) : r.scene.built;
};
/** The card on its way is built and ready to be shown. */
const built = async (): Promise<void> => { const { anew } = r; await anew.job.done; for (let n = 0; n < 9 && !anew.built; n++) await Promise.resolve(); };
const picture = (p: Project): Scene3D => look(make(p));
const bits = (s: Scene3D): string => [s.version, s.topMm, ...[...s.sheets, ...s.solids].map((q) => `${q.id} ${q.meshVersion} ${q.mesh.position.reduce((n, v, k) => (Math.imul(n, 31) + Math.round(v * 1e6) + k) | 0, 7)} ${q.mesh.index.length}`)].join('\n');
const sameBits = (a: Scene3D, b: Scene3D): void => {
  expect(bits(a)).toBe(bits(b));
  a.sheets.forEach((s, i) => expect(s.mesh.position).toEqual(b.sheets[i].mesh.position));
};

describe('3D paper when much of the card changes', () => {
  it('shows the card from before until the burnt one is there, which is the one that is built in one go', async () => {
    expect(picture(burnt)).toBe(whole);
    expect(r.current()).toBe(false);
    const { anew: again } = r;
    let told = false;
    void again.until.then(() => (told = true));
    expect(picture(burnt)).toBe(whole);
    expect(r.anew).toBe(again);
    await built();
    // (built, and still not in a picture: what waits for it goes on waiting)
    expect([drawn.length, told]).toEqual([1, false]);
    const now = picture(burnt);
    await Promise.resolve();
    expect(told).toBe(true);
    expect(r.anew).toBeNull();
    expect(now).not.toBe(whole);
    expect(r.scene.epoch).toBe(1);
    sameBits(now, new Builder().build(make(burnt)));
    // and back again, as undo does
    expect(picture(start)).toBe(now);
    await built();
    sameBits(picture(start), whole);
  }, 60_000);

  it('throws away what it has when the card changes meanwhile, and builds the card as it now is', async () => {
    picture(burnt);
    const { anew: again } = r, other = { ...burnt, background: { ...burnt.background, color: '#336699' } };
    let told = false;
    void again.until.then(() => (told = true));
    expect(picture(other)).toBe(whole);
    expect(await again.job.done).toBeUndefined();
    expect(told).toBe(true);
    expect(r.anew).not.toBe(again);
    await built();
    sameBits(picture(other), new Builder().build(make(other)));
    // taken back before it is there: nothing is built
    r.scene = { ...r.scene, built: whole, scene: whole, key: keyOf(make(start)), from: make(start), raw: make(start) };
    picture(burnt);
    const last = r.anew;
    expect(picture(start)).toBe(whole);
    expect(r.anew).toBeNull();
    expect(await last.job.done).toBeUndefined();
  }, 60_000);

  it('waits for the pieces that burnt, and is built once, not first with the old ones', async () => {
    const all = make(burnt), was = make(start), early: RenderInput = { ...all, layers: all.layers.map((rl, i) => ({ ...rl, built: was.layers[i].built })) };
    const show = look;
    state.building = true;
    expect(show(early)).toBe(whole);
    expect([r.anew.job, !!r.anew.until]).toEqual([null, true]);
    expect(show(early)).toBe(whole);
    state.building = false;
    expect(show(all)).toBe(whole);
    await built();
    sameBits(show(all), new Builder().build(all));
    // (one that comes later still: the same way)
    r.scene = { ...r.scene, from: early, raw: early, key: keyOf(early) };
    show(all);
    expect(r.anew?.until).toBeDefined();
    r.dropAnew();
  }, 60_000);

  it('does not wait under a hand, or when a piece was let go just now: the card is built in one go there', () => {
    const none = (p: Project): void => { picture(p); expect(r.anew).toBeNull(); };
    state.holding = true;
    none(burnt);
    state.holding = false;
// (drawn elsewhere than the scene has it: it would jump back)
    state.moved = true;
    none(burnt);
    state.moved = false;
    // (looked at from closer while it is being built, it goes on)
    picture(burnt);
    const { anew: again } = r;
    state.holding = true;
    picture(burnt);
    expect(r.anew).toBe(again);
    r.dropAnew();
  });

  it('is not overtaken by the card from before, which was being built again for its hot glue', async () => {
    let dropped = false;
    r.again = { job: { cancel: () => void (dropped = true), done: new Promise(() => {}) }, key: r.scene.key, shapes: 0, built: whole };
    picture(burnt);
    expect([dropped, r.again]).toEqual([true, null]);
    await built();
    sameBits(picture(burnt), new Builder().build(make(burnt)));
  }, 60_000);

  it('goes the same way for one thing that changed, but not for another card, another size, or one thing under a hand on the card', () => {
    const edit = (n: number): Project => ({ ...start, layers: start.layers.map((l, i) => (i < n ? { ...l, opacity: 0.9 } : l)) });
    const goes = (p: Project): string => { picture(p); const on = r.anew ? (r.anew.one ? 'one' : 'much') : 'no'; r.dropAnew(); return on; };
    expect([goes(start), goes(edit(1)), goes(edit(2))]).toEqual(['no', 'one', 'much']);
    expect([goes({ ...start, layers: start.layers.slice(1) }), goes({ ...start, layers: [] })]).toEqual(['one', 'much']);
    expect(goes({ ...start, background: { ...start.background, edge: 'torn' } })).toBe('much');
    expect([goes({ ...burnt, id: 'another' }), goes({ ...burnt, canvas: { ...burnt.canvas } })]).toEqual(['no', 'no']);
    state.holding = true;
    expect(goes(edit(1))).toBe('no');
  });

  it('one thing that goes on changing is seen on the way: each that was begun is finished and shown, and the last one comes', async () => {
    const made = [0, 1, 2, 3, 4].map((o): Project => ({ ...start, layers: start.layers.map((l, i) => (i ? l : { ...l, transform: { ...l.transform, x: l.transform.x + o } })) })), seen = (n: number): Project => made[n];
    const now = (): number => r.scene.raw.project.layers[0].transform.x - start.layers[0].transform.x;
    picture(seen(1));
    const { anew } = r;
    expect([look(make(seen(2))), look(make(seen(3)))]).toEqual([whole, whole]);
    expect(r.anew, 'not begun anew').toBe(anew);
    await built();
    const first = picture(seen(3));
    expect(now()).toBe(1);
    sameBits(first, new Builder().build(make(seen(1))));
    // (the next picture, which was asked for, begins the last)
    picture(seen(3));
    await built();
    sameBits(picture(seen(3)), new Builder().build(make(seen(3))));
    expect([now(), r.anew]).toEqual([3, null]);
    // taken back on the way: what was there stays, and nothing else is shown
    const there = r.scene.built;
    picture(seen(4));
    expect([picture(seen(3)), r.anew]).toEqual([there, null]);
  }, 60_000);

  it('a hand that takes hold while one thing is on its way goes on from that, finished', () => {
    const other = { ...start, layers: start.layers.map((l, i) => (i ? l : { ...l, transform: { ...l.transform, x: l.transform.x + 7 } })) }, moved = { ...other, layers: other.layers.map((l, i) => (i ? { ...l, transform: { ...l.transform, x: l.transform.x + 2 } } : l)) };
    picture(other);
    state.holding = true;
    // (pressed, and nothing moved yet: it goes on behind)
    expect(picture(other)).toBe(whole);
    const input = make(moved);
    expect(r.shownFor(input)).toBe(input);
    expect([r.anew, r.scene.raw.project]).toEqual([null, other]);
    sameBits(r.scene.built, new Builder().build(make(other)));
  }, 60_000);

  it('does not wait long for a piece that is being cut again and again', () => {
    const edit = (o: number): Project => ({ ...start, layers: start.layers.map((l, i) => (i ? l : { ...l, opacity: o })) });
    state.building = true;
    picture(edit(0.9));
    expect(r.anew.job).toBeNull();
    for (let n = 0; n < 3; n++) picture(edit(0.8 - n / 10));
    expect(r.anew.job, 'a quarter of a second is over').not.toBeNull();
    r.dropAnew();
  });

  it('is in the very next picture when it is quick', () => {
    vi.spyOn(performance, 'now').mockReturnValue(5);
    const now = picture(burnt);
    expect(now).not.toBe(whole);
    expect([r.anew, r.current(), r.scene.epoch]).toEqual([null, true, 1]);
    sameBits(now, new Builder().build(make(burnt)));
  }, 60_000);
});
