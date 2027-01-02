/** A piece in the hand (3D paper): what is drawn in each picture from the press to the change-over after letting go. */
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { RenderInput } from '../../../render/contracts';
import type { Project } from '../../../model/types';

const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;

let make: (p: Project) => RenderInput, start: Project, ppm = 1, HAND: ReturnType<typeof hand>;

/** The renderer without a graphics card: what decides the held pose, and the meshes it gives three.js. */
function hand() {
  return async () => {
    const [{ ThreeRenderer }, { SheetSet }, { SampledLights }, { SceneBuilder }] = await Promise.all([
      import('../ThreeRenderer'), import('../sheets'), import('../lighting'), import('../../scene3d/build'),
    ]);
    return (p0: Project = start) => {
      const set = new SheetSet(new SampledLights().u), builder = new SceneBuilder();
      const first = make(p0), built = builder.build(first);
      const state = { holding: false };
      /* eslint-disable @typescript-eslint/no-explicit-any */
      const r: any = Object.assign(Object.create(ThreeRenderer.prototype), {
        host: { interacting: () => state.holding }, builder, hands: new SceneBuilder(), wholeMs: 0, behind: new WeakSet(), again: null, held: null, pose: undefined,
        want: { passes: 64, spread: true }, filing: false, gone: false, pending: null, invalidate: () => {}, sheets: { dropSpare: () => {} }, flats: { dropSpare: () => {} }, decals: { dropSpare: () => {} }, dressNow: async () => {},
        putOff: () => ({ later: undefined, note: (s: unknown) => s }),
        scene: { key: keyOf(first), built, scene: built, epoch: 0, from: first },
      });
      /** One picture, as ThreeRenderer.sceneFor draws it: where the star is in it, and how many of it there are. */
      const picture = (p: Project) => {
        const input = make(p), key = keyOf(input);
        r.want = { passes: 64, spread: true };
        const held = r.heldScene(input, key, undefined, null);
        let scene = held?.scene;
        if (!scene) {
          if (keyOf(r.scene.from).join() !== key.join()) r.scene = { key, built: builder.build(input), from: input, epoch: r.scene.epoch + 1 };
          scene = r.scene.built;
        }
        set.sync(scene, new Map(), p, held?.pose);
        const star = scene.sheets.filter((s: { layerId: string }) => s.layerId === 'star').map((s: { id: string }) => s.id);
        const meshes = star.flatMap((id: string) => (set as any).entries.get(id)?.mesh ?? []);
        const at = meshes[0] ? [...meshes[0].geometry.getAttribute('position').array as Float32Array] : [];
        const mean = (k: number) => at.reduce((a, v, i) => (i % 3 === k ? a + (3 * v) / at.length : a), 0);
        const drawn = set.group.children.filter((c: any) => meshes.includes(c)).length;
        const xMax = at.reduce((a, v, i) => (i % 3 === 0 ? Math.max(a, v) : a), -Infinity);
        return { x: mean(0), z: mean(2), xMax, drawn, of: meshes.length, held: !!held, job: r.held?.job?.job };
      };
      /* eslint-enable @typescript-eslint/no-explicit-any */
      return { r, state, picture, set };
    };
  };
}
const keyOf = (i: RenderInput): unknown[] => i.layers.map((l) => `${l.layer.id} ${l.layerMatrix.join()} ${(l.layer as { color?: string }).color} ${l.layer.seed}`);

const movedBy = (p: Project, dx: number): Project => ({ ...p, updatedAt: p.updatedAt + 1, layers: p.layers.map((l) => (l.id === 'star' ? { ...l, transform: { ...l.transform, x: l.transform.x + dx } } : l)) });

beforeAll(async () => {
  const [E, f] = await Promise.all([import('../../../engine/Engine'), import('../../../model/factory')]);
  E.engine.builder.setWorkers(false);
  const p = f.createProject({ dpi: 100 });
  const under = f.createShapeLayer(p, 'rect', '#b48c64'), star = { ...f.createShapeLayer(p, 'star', '#e8b830'), id: 'star' };
  under.transform = { ...under.transform, x: under.transform.x + 60 };
  p.layers = [under, star];
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  start = p;
  ppm = p.canvas.dpi / 25.4;
  make = (q) => E.engine.renderInput(q);
  HAND = hand();
}, 120000);

/** The star's place in mm, picture by picture: it is `dx` canvas px from where it was. */
const expectAt = (got: { x: number; drawn: number; of: number }, was: number, dx: number) => {
  expect(got.x - was).toBeCloseTo(dx / ppm, 3);
  // (once: not twice, not gone)
  expect(got.drawn).toBe(got.of);
  expect(got.of).toBeGreaterThan(0);
};

it('put away after its last picture, a view keeps nothing of the card in it, and makes the next one as ever', async () => {
  const h = (await HAND())(), was = h.picture(start), { scene } = h.r, gone: string[] = [], free = (name: string) => ({ empty: () => gone.push(name), dispose: () => gone.push(name), dropSpare: () => {} });
  Object.assign(h.r, { sheets: h.set, decals: free('films'), flats: free('flat films'), sums: [{ mean: free('sum'), z: free('depth') }], one: null, three: { resetState: () => {} }, ahead: {} });
  h.r.putAway();
  expect([h.r.scene, h.r.ahead, h.r.sums]).toEqual([null, null, []]);
  expect([gone.sort(), h.set.group.children.length, h.set.casters.children.length]).toEqual([['depth', 'films', 'flat films', 'sum'], 0, 0]);
  h.r.scene = scene;
  expect(h.picture(start)).toEqual(was);
});

describe('a piece in the hand', () => {
  it('a press with no move changes nothing', async () => {
    const h = (await HAND())();
    const before = h.picture(start);
    h.state.holding = true;
    const pressed = h.picture(start);
    expect(pressed.held).toBe(false);
    expect([pressed.x, pressed.z]).toEqual([before.x, before.z]);
  }, 60000);

  it('every picture from the first move to the change-over has it once, where the hand has it; up a little until then', async () => {
    const h = (await HAND())();
    const rest = h.picture(start);
    h.state.holding = true;
    let lift = 0;
    for (const dx of [6, 30, 60, 90]) {
      const got = h.picture(movedBy(start, dx));
      expectAt(got, rest.x, dx);
      expect(got.held).toBe(true);
      expect(got.z).toBeGreaterThan(rest.z + 0.3);
      // (never down again while held)
      expect(got.z).toBeGreaterThanOrEqual(lift - 1e-6);
      lift = got.z;
    }
    h.state.holding = false;
    const end = movedBy(start, 90);
    let got = h.picture(end);
    const job = got.job!;
    expectAt(got, rest.x, 90);
    expect(got.held).toBe(true);
    while (got.held) {
      await new Promise((done) => setTimeout(done, 5));
      got = h.picture(end);
      expectAt(got, rest.x, 90);
    }
    expect(await job.done).toBeTruthy();
    // the card as it is now, lying again
    expect(h.r.held).toBeNull();
    expect(h.r.scene.from.layers[1].layer).toBe(end.layers[1]);
    expect(got.z).toBeLessThan(lift);
  }, 120000);

  it('let go: the build starts then, and the next picture goes on with it; one of a card changed meanwhile starts anew (letGo)', async () => {
    const h = (await HAND())();
    // (without a graphics card: the light and the ask as sceneFor gets them in the pictures here)
    Object.defineProperty(h.r, 'ready', { value: true });
    h.r.sceneLight = () => ({ light: undefined });
    h.r.sceneAsk = (input: RenderInput) => ({ input, key: keyOf(input), swell: null });
    h.r.frames = [];
    const rest = h.picture(start);
    h.state.holding = true;
    h.picture(movedBy(start, 40));
    h.state.holding = false;
    const end = movedBy(start, 40);
    h.r.letGo(make(end));
    const job = h.r.held.job.job;
    expect(job).toBeTruthy();
    // (the picture finds it on its way: not begun again)
    const got = h.picture(end);
    expect(got.job).toBe(job);
    expectAt(got, rest.x, 40);
    expect(await job.done).toBeTruthy();
    // (asked twice, or with nothing in the hand: nothing more)
    h.r.letGo(make(end));
    expect(h.r.held?.job?.job ?? job).toBe(job);
    // the card changed between letting go and the picture: that build goes, the picture's own starts
    const h2 = (await HAND())();
    Object.defineProperty(h2.r, 'ready', { value: true });
    h2.r.sceneLight = () => ({ light: undefined });
    h2.r.sceneAsk = (input: RenderInput) => ({ input, key: keyOf(input), swell: null });
    h2.r.frames = [];
    h2.picture(start);
    h2.state.holding = true;
    h2.picture(movedBy(start, 40));
    h2.state.holding = false;
    h2.r.letGo(make(movedBy(start, 40)));
    const early = h2.r.held.job.job;
    const later = h2.picture(movedBy(start, 50));
    expect(later.job).not.toBe(early);
    expect(later.job).toBeTruthy();
  }, 120000);

  it('a card whose hot glue is still coming is held as any other: moved, not built again at each step', async () => {
    const h = (await HAND())();
    const rest = h.picture(start);
    h.r.behind = new WeakMap([[h.r.scene.built, new Promise(() => {})]]);
    h.state.holding = true;
    for (const dx of [6, 30, 60]) {
      const got = h.picture(movedBy(start, dx));
      expect(got.held).toBe(true);
      expectAt(got, rest.x, dx);
    }
    expect(h.r.held.job).toBeNull();
  }, 60000);

  it('changes over all the same when making it ready goes wrong, and never while it is being made ready', async () => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => {}), h = (await HAND())();
    let go!: () => void;
    h.r.dressNow = () => new Promise((_, no) => (go = () => no(new Error('no graphics card'))));
    h.picture(start);
    h.state.holding = true;
    h.picture(movedBy(start, 40));
    h.state.holding = false;
    const end = movedBy(start, 40), { job } = h.picture(end);
    await job!.done;
    await new Promise((done) => setTimeout(done, 5));
    expect(h.picture(end).held, 'built, and not ready yet').toBe(true);
    go();
    await new Promise((done) => setTimeout(done, 5));
    expect(h.picture(end).held).toBe(false);
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  }, 60000);

  it('pressed again while the card is built: that build is dropped, and the hand goes on from the same card', async () => {
    const h = (await HAND())();
    const rest = h.picture(start);
    h.state.holding = true;
    h.picture(movedBy(start, 30));
    h.state.holding = false;
    const job = h.picture(movedBy(start, 30)).job!;
    h.state.holding = true;
    expectAt(h.picture(movedBy(start, 30)), rest.x, 30);
    expectAt(h.picture(movedBy(start, 50)), rest.x, 50);
    expect(await job.done).toBeUndefined();
    expect(h.r.scene.from.layers[1].layer).toBe(start.layers[1]);
  }, 60000);

  it('more hot glue comes while the card is built: the build goes on and is shown, and the glue is added after it (rebuilt)', async () => {
    const { hotArrived, hotSimGeneration } = await import('../../../glue/hotSim/cache');
    const h = (await HAND())();
    h.picture(start);
    h.state.holding = true;
    h.picture(movedBy(start, 30));
    h.state.holding = false;
    const end = make(movedBy(start, 30)), keyAt = () => [...keyOf(end), hotSimGeneration()], first = keyAt(), was = hotSimGeneration();
    expect(h.r.heldScene(end, first, undefined, null)).not.toBeNull();
    const job = h.r.held.job.job;
    // (two answers while it is built: neither throws it away)
    hotArrived();
    hotArrived();
    expect(h.r.heldScene(end, keyAt(), undefined, null)).not.toBeNull();
    expect(h.r.held.job.job).toBe(job);
    expect(await job.done).toBeTruthy();
    // (made ready for its first picture)
    await new Promise((done) => setTimeout(done, 5));
    expect(h.r.heldScene(end, keyAt(), undefined, null)).toBeNull();
    // (shown with the count it was built with: rebuilt() sees that only the glue is newer, and builds once more behind the picture)
    expect(h.r.held).toBeNull();
    expect(h.r.scene.key).toEqual(first);
    expect(h.r.scene.shapes).toBe(was);
    expect(hotSimGeneration()).toBe(was + 2);
  }, 60000);

  it('a hand that rests with the piece asks for the glue of that place once, and drops it when it moves on; never while it moves', async () => {
    const h = (await HAND())();
    const asked: unknown[] = [], dropped: unknown[] = [];
    h.r.builder = Object.assign(Object.create(Object.getPrototypeOf(h.r.builder)), h.r.builder, {
      hotGlue: (i: unknown) => (asked.push(i), null),
      dropHotGlue: (i: unknown) => void dropped.push(i),
    });
    // (a clock of its own: on a busy computer a hand that moved was as slow as one that rests)
    const wait = async (ms: number): Promise<void> => void (await vi.advanceTimersByTimeAsync(ms));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    onTestFinished(() => void vi.useRealTimers());
    h.picture(start);
    h.state.holding = true;
    // (moving: a new place in every picture, sooner than the rest)
    for (const dx of [6, 12, 18, 24]) {
      h.picture(movedBy(start, dx));
      await wait(20);
    }
    expect(asked).toHaveLength(0);
    // (rests: asked once, however many pictures are drawn there)
    h.picture(movedBy(start, 24));
    await wait(150);
    h.picture(movedBy(start, 24));
    await wait(150);
    expect(asked).toHaveLength(1);
    expect(dropped).toHaveLength(0);
    // (moves on: that question is dropped)
    h.picture(movedBy(start, 40));
    expect(dropped).toEqual(asked);
    // (lets go at once: nothing more is asked by the rest)
    h.state.holding = false;
    h.picture(movedBy(start, 40));
    await wait(150);
    expect(asked.length).toBe(2);
    expect(h.r.rest).toBeNull();
  }, 60000);

  const changes: [string, (p: Project) => Project, boolean][] = [
    ['undo', () => start, true],
    ['delete', (p) => ({ ...p, layers: p.layers.filter((l) => l.id !== 'star') }), false],
    ['another layer changed', (p) => ({ ...p, layers: p.layers.map((l) => (l.id === 'star' ? l : { ...l, seed: l.seed + 1 })) }), true],
    ['the card changed', (p) => ({ ...p, background: { ...p.background } }), true],
  ];
  for (const [what, change, there] of changes) {
    it(`${what} while the card is built: the build is dropped and never shown`, async () => {
      const h = (await HAND())();
      const rest = h.picture(start);
      h.state.holding = true;
      h.picture(movedBy(start, 30));
      h.state.holding = false;
      const end = movedBy(start, 30), job = h.picture(end).job!;
      const got = h.picture(change(end));
      expect(got.held).toBe(false);
      expect(h.r.held).toBeNull();
      expect(await job.done).toBeUndefined();
      if (there) expect(got.drawn).toBe(got.of);
      if (what === 'undo') expectAt(got, rest.x, 0);
      else if (there) expectAt(got, rest.x, 30);
      else expect(got.of).toBe(0);
    }, 60000);
  }

  it('the renderer goes (a change of mode) or the card is looked at from the side: the build is dropped', async () => {
    const h = (await HAND())();
    h.picture(start);
    h.state.holding = true;
    h.picture(movedBy(start, 30));
    h.state.holding = false;
    const job = h.picture(movedBy(start, 30)).job!;
    h.r.letGoOfHeld();
    expect(await job.done).toBeUndefined();
    expect(h.r.held).toBeNull();
  }, 60000);
});

describe('a piece in the hand is whole', () => {
  it('asks for no new mesh while the old one was not trimmed, for one when it was, and goes on being shown when let go', async () => {
    const [{ movedSince }, { wholeInHand }] = await Promise.all([import('../held'), import('../../../model/cardShapes')]);
    const star = new Set(['star']), held = (p: Project) => wholeInHand(p, star);
    // picked up in the middle of the card and moved: only moved
    expect(movedSince(make(start), make(held(movedBy(start, 30))))?.size).toBe(1);
    // picked up where it lies over the edge, trimmed: its mesh is not the whole piece
    const over = movedBy(start, start.canvas.widthPx / 2);
    expect(movedSince(make(over), make(held(movedBy(over, 5))))).toBeNull();
    expect(movedSince(make(over), make(held(over)))).toBeNull();
    // (unless the caller makes that mesh: then it is noted, moved or not)
    const whole = new Set<string>(), still = new Set<string>();
    expect(movedSince(make(over), make(held(movedBy(over, 5))), whole)?.size).toBe(1);
    expect(movedSince(make(over), make(held(over)), still)?.size).toBe(0);
    expect([[...whole], [...still]]).toEqual([['star'], ['star']]);
    // let go: the whole one is shown where it is until the card is built
    expect(movedSince(make(held(start)), make(movedBy(start, start.canvas.widthPx / 2)))?.size).toBe(1);
  }, 60000);

  it('picked up over the edge: only that piece is made whole, held from the first picture; let go where it was, the card is as before', async () => {
    const { wholeInHand } = await import('../../../model/cardShapes');
    const held = (p: Project) => wholeInHand(p, new Set(['star'])), over = movedBy(start, start.canvas.widthPx / 2), W = start.canvas.widthPx / ppm;
    const h = (await HAND())(over);
    const rest = h.picture(over);
    // (trimmed at the edge as it lies)
    expect(rest.xMax).toBeLessThan(W + 0.01);
    let builds = 0;
    const build = h.r.builder.build;
    h.r.builder.build = (...a: unknown[]) => (builds++, build.apply(h.r.builder, a));
    h.state.holding = true;
    // the press: no move yet, and already whole, held, the card itself not built
    const pressed = h.picture(held(over));
    expect([pressed.held, builds]).toEqual([true, 0]);
    expect(pressed.xMax).toBeGreaterThan(W + 5);
    expect(pressed.drawn).toBe(pressed.of);
    expect([...h.r.held.base.whole]).toEqual(['star']);
    for (const dx of [6, 30, 0]) {
      const got = h.picture(held(movedBy(over, dx)));
      expect([got.held, builds]).toEqual([true, 0]);
      expectAt(got, pressed.x, dx);
    }
    // let go where it was picked up: built again in steps, and then just as it was
    h.state.holding = false;
    let got = h.picture(over);
    const job = got.job!;
    expect(got.held).toBe(true);
    while (got.held) {
      await new Promise((done) => setTimeout(done, 5));
      got = h.picture(over);
    }
    expect(await job.done).toBeTruthy();
    expect([got.x, got.z, got.xMax]).toEqual([rest.x, rest.z, rest.xMax]);
  }, 120000);
});

describe('pieces made whole in the hand, some apart', () => {
  /** A star over the left edge, one over the right, a piece between them; `glue`: with hot glue between and above. */
  const card = async (glue: boolean, grouped: boolean, beside: false | 'with' | 'alone' | 'glued' = false): Promise<Project> => {
    const [E, f] = await Promise.all([import('../../../engine/Engine'), import('../../../model/factory')]);
    const p = f.createProject({ dpi: 100 }), W = p.canvas.widthPx, H = p.canvas.heightPx;
    const star = (id: string, x: number, glued = 'pva') => {
      const l = { ...f.createShapeLayer(p, 'star', '#e8b830'), id };
      l.transform = { ...l.transform, x, y: H / 2 };
      l.look = { ...l.look, glue: { ...l.look.glue, type: glued as never, mess: 0.9, amount: 0.9 } };
      return l;
    };
    const line = (id: string, y: number) => ({
      id, kind: 'glue', name: 'glue', visible: true, locked: false, opacity: 1, blend: 'normal', elevationMm: 0, look: {}, seed: 4242,
      transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, glue: 'hot-glue',
      strokes: [{ widthMm: 4, points: Array.from({ length: 20 }, (_, i) => [W * (0.1 + 0.8 * (i / 19)), y + 20 * Math.sin(i / 3)] as [number, number]) }],
    }) as unknown as Project['layers'][number];
    p.layers = beside === 'alone' ? [star('B', 1.6 * W)]
      : beside === 'glued' ? [star('A', 0), line('G1', H / 2), star('B', 1.6 * W), line('G2', H / 2 + 30), star('M', W / 2, 'hot-glue')]
      : glue
      ? [star('A', 0), line('G1', H / 2), star('M', W / 2, 'hot-glue'), star('B', W), line('G2', H / 2 + 30), star('T', W / 3, 'hot-glue')]
      : [star('A', 0), star('M', W / 2), star('B', beside ? 1.6 * W : W)];
    if (grouped) p.groups = { v: 1, list: [{ id: 'g1', name: 'Group', visible: true, locked: false }], parent: { A: 'g1', B: 'g1' } } as never;
    for (const l of p.layers) await E.engine.builder.ensure(p, l);
    return p;
  };
  /** The order of the pieces' sheets, and for every solid and ink the pieces of the sheets just under and over it. */
  const shape = (s: { sheets: { layerId: string | null }[]; solids: { id: string; above?: number }[]; inks: { id: string; above: number }[] }) => ({
    order: s.sheets.map((q) => q.layerId),
    between: [...s.solids, ...s.inks].map((q) => `${q.id} ${q.above === undefined ? '-' : `${s.sheets[q.above - 1]?.layerId ?? '^'}|${s.sheets[q.above]?.layerId ?? '$'}`}`).sort(),
  });

  for (const [what, glue, grouped, beside] of [['two over the edge, one between', false, false, false], ['with hot glue between and above', true, false, false], ['two of a group', false, true, false], ['one all beside the card, unseen until it is picked up', false, false, 'with'], ['one beside the card alone on it', false, false, 'alone'], ['one beside the card with hot glue just under and just over it', true, false, 'glued']] as const)
    it(`${what}: each in its own place, as a full build has them`, async () => {
      const [{ wholeInHand }, { SceneBuilder }] = await Promise.all([import('../../../model/cardShapes'), import('../../scene3d/build')]);
      const p = await card(glue, grouped, beside), h = (await HAND())(p);
      h.picture(p);
      // (beside the card it is not seen: it has no sheets)
      expect(h.r.scene.built.sheets.some((q: { layerId: string }) => q.layerId === 'B')).toBe(!beside);
      h.state.holding = true;
      const ids = p.layers.map((l) => l.id).filter((id) => id === 'A' || id === 'B');
      const input = make(wholeInHand(p, new Set(ids)));
      let builds = 0;
      const build = h.r.builder.build;
      h.r.builder.build = (...a: unknown[]) => (builds++, build.apply(h.r.builder, a));
      const got = h.r.heldScene(input, keyOf(input), undefined, null);
      expect(got).not.toBeNull();
      expect([[...h.r.held.base.whole].sort(), builds]).toEqual([ids, 0]);
      const full = new SceneBuilder().build(input), mine = shape(got.scene);
      expect(mine).toEqual(shape(full));
      // (and both are whole: they reach past the card's edges)
      const xs = (id: string) => got.scene.sheets.filter((q: { layerId: string }) => q.layerId === id).flatMap((q: { mesh: { position: Float32Array } }) => [...q.mesh.position].filter((_, i) => i % 3 === 0));
      if (ids.includes('A')) expect(Math.min(...xs('A'))).toBeLessThan(-1);
      expect(Math.max(...xs('B'))).toBeGreaterThan(p.canvas.widthPx / ppm + 1);
    }, 120000);
});
