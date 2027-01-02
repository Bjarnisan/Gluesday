/**
 * A folded card's pages, a pop-up card and a photo take the road of the flat card for their hot glue: it is worked out in the workers
 * (inPage.ts), the card is there at once and the glue follows, or, for a photo, is awaited. At the end every mesh is what the page makes
 * itself, bit for bit; put away or changed on the way nothing goes on, and with workers that cannot be used the page makes it, as ever.
 */
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import type { GlueLayer, Layer, Project, ShapeLayer } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import type { ScenePose } from '../../../engine/renderModes';
import type { Scene3D } from '..';
import { differs, ended, hold, soon, started, waiting, work, type Program } from './inPage';

afterAll(ended);
afterEach(() => { work.broken = work.held = false; waiting.length = 0; });

/** A sheet, glue over its edge and a piece on that glue; `id`: their names, so that every page has its own. */
function layers(w: Program, p: Project, id: string, lines = 1): Layer[] {
  const { widthPx: W, heightPx: H } = p.canvas;
  const piece = (name: string, x: number, y: number, width: number, height: number, rotation: number): ShapeLayer => {
    const l = w.createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
    return { ...l, id: `${id}${name}`, seed: name.length, width: width * W, height: height * W, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation } };
  };
  const line = (n: number): GlueLayer => ({ ...w.createGlueLayer(p), id: `${id}glue${n}`, seed: 5 + n, glue: 'hot-glue', laid: w.glueLaid('hot-glue', 0.5), strokes: [{ widthMm: 4, points: [[0.3 * W, (0.4 + 0.12 * n) * H], [0.5 * W, (0.42 + 0.12 * n) * H], [0.65 * W, (0.4 + 0.12 * n) * H]] }] });
  return [piece('under', 0.37, 0.4, 0.2, 0.15, 0.1), ...Array.from({ length: lines }, (_, n) => line(n)), piece('top', 0.55, 0.42, 0.15, 0.1, 0.3)];
}
/** Half as wide and high: who makes the glue, and when, does not go by the size of the card. */
const half = (p: Project): Project => ({ ...p, canvas: { ...p.canvas, widthPx: Math.round(p.canvas.widthPx / 2), heightPx: Math.round(p.canvas.heightPx / 2) } });
function card(w: Program, lines = 1): Project {
  w.setSeededRandom(1);
  const p = half(w.createProject({ dpi: 100 }));
  p.id = 'off-page';
  p.layers = layers(w, p, '', lines);
  w.setSeededRandom(null);
  return p;
}
async function inputOf(w: Program, p: Project): Promise<RenderInput> {
  for (const l of p.layers) await w.engine.builder.ensure(p, l);
  return w.engine.renderInput(p);
}
/** The same card with glue nothing is kept of: what the page makes of it itself, with the shapes there are. */
const anew = (input: RenderInput): RenderInput => ({ ...input, layers: input.layers.map((rl) => (rl.layer.kind === 'glue' ? { ...rl, layer: structuredClone(rl.layer) } : rl)) });
const glueOf = (s: Scene3D): string[] => s.solids.filter((q) => q.kind === 'glue').map((q) => q.id);
const FLAT = { flat: true };

describe('a page that follows its glue', { timeout: 120000 }, () => {
  it('is there at once without it, then with it, and ends as the page makes it, bit for bit', async () => {
    const w = await started(), input = await inputOf(w, card(w));
    let came = 0;
    // (the slow shapes wait until the quick glue has been seen: on a busy computer both could be there in the same picture)
    hold(true);
    const part = w.follow(input, FLAT, () => came++), first = part.scene;
    expect(glueOf(first)).toEqual([]);
    expect(first.sheets.filter((s) => s.kind === 'paper').length, 'the paper is there').toBe(2);
    while (!glueOf(part.scene).length || work.busy) await soon();
    const quick = part.scene, seen = came;
    expect(seen, 'the quick glue').toBeGreaterThan(0);
    hold(false);
    await part.settled();
    expect(came, 'the settled').toBeGreaterThan(seen);
    expect(differs(part.scene, quick)).not.toBe('');
    expect(glueOf(part.scene).length).toBeGreaterThan(0);
    expect(differs(part.scene, new w.SceneBuilder().build(anew(input), FLAT))).toBe('');
    // (asked for again as it is, every picture has an input of its own: nothing is built)
    const now = part.scene;
    expect(part.at({ ...input, layers: input.layers.map((l) => ({ ...l, layerMatrix: Float32Array.from(l.layerMatrix) })) })).toBe(now);
    part.stop();
  });

  it('glue that settles while the part is being built is not taken for shown: it is built once more', async () => {
    // (on a busy computer the 0.4 s of the settling went by within one build, which had begun with the quick glue)
    const w = await started(), input = await inputOf(w, card(w)), { buildSteps } = w.SceneBuilder.prototype;
    let slow = 0;
    w.SceneBuilder.prototype.buildSteps = function* (...a) {
      const [now, opts, ...rest] = a;
      let asks = false; // (one that waits for more is followed by another whatever happens)
      const scene = yield* buildSteps.apply(this, [now, { ...opts, later: (until) => { asks = true; opts!.later!(until); } }, ...rest]);
      if (asks || slow++) return scene;
      // (the quick glue is in it; now the slow one comes, and has settled before this build is through)
      expect(w.cache.slowShapePending(['glue0'])).toBe(true);
      hold(false);
      while (w.cache.slowShapePending(['glue0'])) yield;
      return scene;
    };
    hold(true);
    const part = w.follow(input, FLAT, () => {});
    await part.settled();
    w.SceneBuilder.prototype.buildSteps = buildSteps;
    expect(slow, 'the build that the glue settled in, and one more').toBeGreaterThan(1);
    expect(differs(part.scene, new w.SceneBuilder().build(anew(input), FLAT))).toBe('');
    part.stop();
  });

  it('put away before it has settled and shown again, it settles all the same', async () => {
    // (the second line lies on bare card: its name says nothing of whether it has settled until the settling knows of it)
    const w = await started(), input = await inputOf(w, card(w, 2));
    work.held = true;
    const first = w.follow(input, { ...FLAT, whose: 'elsewhere' }, () => {});
    while (glueOf(first.scene).filter((q) => q.includes('#layer-glue')).length < 2) await soon();
    first.stop();
    work.held = false;
    const again = w.follow(anew(input), { ...FLAT, whose: 'elsewhere' }, () => {});
    await again.settled();
    expect(['glue0', 'glue1'].map((q) => w.cache.hotSettleKey(`${q}~elsewhere`))).toEqual(['1,1', '1']);
    expect(differs(again.scene, new w.SceneBuilder().build(anew(input), { ...FLAT, whose: 'elsewhere' }))).toBe('');
    again.stop();
  });

  it('built in steps by a builder that stays: given up half way it lets go of its glue, and the next one settles', async () => {
    const w = await started(), input = await inputOf(w, card(w)), { followSteps } = await import('../follow'), b = new w.SceneBuilder(), finish = (s: ReturnType<typeof followSteps>) => { for (;;) { const r = s.next(); if (r.done) return r.value; } };
    const half = followSteps(input, FLAT, () => {}, b);
    let n = 0;
    while (!half.next().done && ++n < 400 && !w.cache.slowShapePending(['glue0']));
    expect(w.cache.slowShapePending(['glue0']), 'asked for').toBe(true);
    half.return(undefined as never);
    expect(w.cache.slowShapePending(['glue0']), 'let go').toBe(false);
    const was = finish(followSteps(input, FLAT, () => {}, b));
    was.stop();
    const now = finish(followSteps(anew(input), FLAT, () => {}, b));
    await now.settled();
    expect(glueOf(now.scene).length).toBeGreaterThan(0);
    expect(differs(now.scene, new w.SceneBuilder().build(anew(input), FLAT))).toBe('');
    now.stop();
  });

  it('changed on the way ends as the changed card; put away, nothing more is made or told', async () => {
    const w = await started(), p = card(w), input = await inputOf(w, p);
    let came = 0;
    const part = w.follow(input, FLAT, () => came++);
    while (!glueOf(part.scene).length) await soon();
    const other: Project = { ...p, layers: p.layers.map((l) => (l.id === 'top' ? { ...l, transform: { ...l.transform, x: l.transform.x + 20 } } : l)) }, now = await inputOf(w, other);
    part.at(now);
    await part.settled();
    expect(differs(part.scene, new w.SceneBuilder().build(anew(now), FLAT))).toBe('');

    const gone = w.follow(input, { ...FLAT, whose: 'elsewhere' }, () => came++), waits = gone.settled(), was = gone.scene;
    await soon();
    gone.stop();
    await waits;
    const told = came;
    while (work.busy) await soon();
    const asked = work.asked;
    await new Promise((r) => setTimeout(r, 900));
    expect([gone.scene === was, came, work.asked], 'nothing goes on').toEqual([true, told, asked]);
    expect(w.cache.slowShapePending(['glue0~elsewhere'])).toBe(false);
    part.stop();
  });

  it.each(['none', 'dead'] as const)('has its glue from the page when the workers cannot be used (%s)', async (how) => {
    const w = await started(), input = await inputOf(w, card(w));
    work.broken = how;
    const part = w.follow(input, FLAT, () => {});
    await part.settled();
    expect(glueOf(part.scene).length).toBeGreaterThan(0);
    expect(differs(part.scene, new w.SceneBuilder().build(anew(input), FLAT))).toBe('');
    part.stop();
  });
});

describe('the cards that stand', { timeout: 120000 }, () => {
  /** The folded card's view as the 3D paper mode asks it for pictures, with an engine that only cuts. */
  async function folded(w: Program) {
    const { useStore } = await import('../../../state/store'), { useRenderMode } = await import('../../../state/renderMode'), view = await import('../../../ui/pages/card3d/cardView'), { pageProject } = await import('../../../model/pages');
    let pose: ScenePose | null = null;
    const e = w.engine as unknown as Record<string, unknown>;
    Object.assign(e, { setScenePose: (q: ScenePose | null) => (pose = q), requestRender: () => {}, setInteracting: () => {}, whenIdle: async () => {} });
    const three = () => useRenderMode.setState((s) => ({ status: { ...s.status, mode: 'three' } }));
    w.setSeededRandom(1);
    const p = half(w.createProject({ dpi: 100 })), face = { color: '#ffffff' as const, imageAssetId: null };
    p.id = 'folded';
    const page = (id: string) => ({ face, layers: layers(w, p, id) });
    const project: Project = { ...p, layers: layers(w, p, 'front-'), opening: { v: 1, fold: 'side', open: 'front', parked: { 'inside-left': page('left-'), 'inside-right': page('right-'), back: { face, layers: [] } } } };
    w.setSeededRandom(null);
    three();
    useStore.setState({ project });
    const { computeLight } = await import('../../../render/light');
    const picture = async (): Promise<Scene3D> => {
      const input = await inputOf(w, pageProject(useStore.getState().project, 'front'));
      return pose!.apply(new w.SceneBuilder().build(input, { later: () => {} }), input, computeLight(input.project));
    };
    return { view, project, useStore, three, picture, on: () => !!pose };
  }
  const settled = async (w: Program, ids: string[]): Promise<void> => { do await soon(); while (work.busy || w.cache.slowShapePending(ids)); await new Promise((r) => setTimeout(r, 120)); };
  /** The picture once it has stopped changing: what has settled is built in steps behind it, which a busy computer takes its time for. */
  const still = async (picture: () => Promise<Scene3D>): Promise<Scene3D> => {
    let now = await picture();
    for (let quiet = 0; quiet < 8;) {
      await new Promise((r) => setTimeout(r, 60));
      const next = await picture();
      quiet = differs(now, next) ? 0 : quiet + 1;
      now = next;
    }
    return now;
  };
  const PAGES = ['left-glue0', 'right-glue0', 'front-glue0'];

  it.each(['at its first picture', 'in steps beside the picture'])('a folded card (made %s) is there at once, its glue follows on every page; closed or changed meanwhile, all is well', async (how) => {
    const w = await started(), f = await folded(w), { requestAnimationFrame: asleep, cancelAnimationFrame: none } = globalThis;
    // (as ThreeRenderer.poseSoon does it)
    if (how.startsWith('in')) {
      const { runInSteps } = await import('../../../util/stepRunner'), { pageProject } = await import('../../../model/pages'), { computeLight } = await import('../../../render/light');
      let job: { cancel(): void } | null = null;
      (w.engine as unknown as Record<string, unknown>).poseSoon = async (make: (open: Scene3D, input: RenderInput, light: unknown) => Generator<void, unknown>) => {
        const input = await inputOf(w, pageProject(f.useStore.getState().project, 'front'));
        job?.cancel();
        const mine = (job = runInSteps(make(new w.SceneBuilder().build(input, { later: () => {} }), input, computeLight(input.project))));
        return mine.done;
      };
    }
    // (the view's own clock stands still)
    Object.assign(globalThis, { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
    try {
      // (no glue comes before the first picture has been asked for, however long that takes here; made in steps, the slow is held back after it as well)
      hold('all');
      await f.view.showCard('open');
      const first = await f.picture();
      hold(how.startsWith('in'));
      expect(first.solids.filter((s) => s.kind === 'glue')).toEqual([]);
      const away = ['left-glue0', 'right-glue0'];
      expect(w.cache.slowShapePending(away), 'on its way').toBe(true);
      // (left meanwhile: nothing goes on for the pages that are not on screen any more)
      f.view.leaveCardView();
      expect([f.on(), w.cache.slowShapePending(away)]).toEqual([false, false]);
      work.held = false;
      for (const go of waiting.splice(0)) go();
      await settled(w, ['front-glue0']);

      f.three();
      await f.view.showCard('open');
      await f.picture();
      // (changed while it is on its way: folded anew, with what is on it now)
      const p = f.project, parked = p.opening!.parked, changed: Project = { ...p, opening: { ...p.opening!, parked: { ...parked, 'inside-left': { ...parked['inside-left']!, layers: parked['inside-left']!.layers.filter((l) => l.id !== 'left-top') } } } };
      f.useStore.setState({ project: changed });
      while (work.busy) await soon();
      await new Promise((r) => setTimeout(r, 50));
      await f.picture();
      await settled(w, PAGES);
      let end = await still(f.picture);
      // (a page that was folded late is quiet too while its glue goes on settling: nothing is at an end as long as some of it is on its way)
      while (work.busy || w.cache.slowShapePending(PAGES)) await settled(w, PAGES), (end = await still(f.picture));
      expect(end.sheets.some((s) => s.layerId === 'left-top')).toBe(false);
      for (const id of PAGES) expect(end.solids.some((s) => s.layerId === id), id).toBe(true);
      // folded once more from nothing but the shapes, on the page
      f.view.leaveCardView();
      f.three();
      f.useStore.setState({ project: structuredClone(changed) });
      w.cache.hotSimSync(true); // (as a file: all of it made on the page)
      try {
        await f.view.showCard('open');
        expect(differs(end, await f.picture())).toBe('');
      } finally { w.cache.hotSimSync(false); }
      f.view.leaveCardView();
    } finally { Object.assign(globalThis, { requestAnimationFrame: asleep, cancelAnimationFrame: none }); }
  });

  it('a pop-up card is there at once, its glue follows, and it is the one the page makes', async () => {
    const w = await started(), p = card(w), input = await inputOf(w, p);
    const { popupScenes } = await import('../../../popup/scene'), { solve } = await import('../../../popup/solver'), { unitsOf } = await import('../../../popup/units'), { computeLight } = await import('../../../render/light');
    const ppm = p.canvas.dpi / 25.4, W = p.canvas.widthPx / ppm, H = p.canvas.heightPx / ppm;
    // (the sheet at the top stands, so the glue on the wall has not that on it)
    const units = unitsOf([{ layerId: 'top', z: 2, rings: [[[0.45 * W, 0.5 * H], [0.65 * W, 0.5 * H], [0.65 * W, 0.8 * H], [0.45 * W, 0.8 * H]]] }], W * H), plan = { solution: solve(units.map((u) => u.piece), W, H), units, moved: new Map<string, number>(), art: { colors: new Map<string, number[]>() } };
    expect(plan.solution.layers.length).toBe(1);
    const light = computeLight(p);
    let came = 0;
    const make = popupScenes(() => came++), picture = (of: typeof make, from: RenderInput) => of({ ...from }, light, plan, 1.2, 'v');
    // (the flat card's own glue is asked for at the same time, with the piece on it: neither may take the other's away. The slow shapes
    // wait until the quick glue has been seen: on a busy computer both could be there in the same picture)
    hold(true);
    const flat = w.follow(input, FLAT, () => {});
    expect(glueOf(picture(make, input))).toEqual([]);
    while (!glueOf(picture(make, input)).length || work.busy) await soon();
    const quick = picture(make, input), seen = came;
    expect(seen, 'the quick glue').toBeGreaterThan(0);
    hold(false);
    await Promise.all([make.settled(), flat.settled()]);
    expect(came, 'the settled').toBeGreaterThan(seen);
    const end = picture(make, input);
    expect(differs(end, quick)).not.toBe('');
    expect(glueOf(end).length).toBeGreaterThan(0);
    expect(differs(flat.scene, new w.SceneBuilder().build(anew(input), FLAT)), 'the flat card').toBe('');
    w.cache.hotSimSync(true);
    try { expect(differs(end, picture(popupScenes(), anew(input))), 'the pop-up').toBe(''); } finally { w.cache.hotSimSync(false); }
    make.stop();
    flat.stop();
  });
});

describe('the ray traced view one works in', { timeout: 120000 }, () => {
  it('has its glue from the workers and waits for it; the same bits as the page makes, also once it has settled', async () => {
    const w = await started(), input = await inputOf(w, card(w, 2)), { builtWhole } = await import('../whole'), opts = {}, rest = async (): Promise<void> => {};
    const builder = new w.SceneBuilder(), asked = work.asked;
    work.held = true;
    const quick = await builtWhole(builder, input, opts, rest, () => false);
    expect(work.asked).toBeGreaterThan(asked);
    expect(glueOf(quick!).length, 'never without its glue').toBeGreaterThan(1);
    expect(differs(quick!, new w.SceneBuilder().build(anew(input), opts))).toBe('');
    work.held = false;
    for (const go of waiting.splice(0)) go();
    do await soon(); while (work.busy || w.cache.slowShapePending(['glue0', 'glue1']));
    const end = await builtWhole(builder, input, opts, rest, () => false);
    expect(differs(end!, quick!), 'it has settled').not.toBe('');
    expect(differs(end!, new w.SceneBuilder().build(anew(input), opts))).toBe('');
  });
  it('left meanwhile it ends; with workers that cannot be used the page makes the glue', async () => {
    const w = await started(), input = await inputOf(w, card(w)), { builtWhole } = await import('../whole'), rest = async (): Promise<void> => {};
    let left = false;
    const waits = builtWhole(new w.SceneBuilder(), input, {}, rest, () => left);
    left = true;
    expect(await waits).toBe(null);
    while (work.busy) await soon();
    for (const how of ['dead', 'none'] as const) {
      const v = await started(), its = await inputOf(v, card(v));
      work.broken = how;
      const { builtWhole: built } = await import('../whole'), made = await built(new v.SceneBuilder(), its, {}, rest, () => false);
      expect(glueOf(made!).length, how).toBeGreaterThan(0);
      expect(differs(made!, new v.SceneBuilder().build(anew(its), {}))).toBe('');
      work.broken = false;
    }
  });
});

describe('the glue of a photo', { timeout: 120000 }, () => {
  const photo = async () => ({ photo: (await import('../../../raytrace/shape/life')).LIFE });

  it('is worked out in the workers before the first sheet is made: the same bits as on the page, with the slow shapes', async () => {
    const w = await started(), input = await inputOf(w, card(w, 2)), { photoGlue, photoStrokes } = await import('../photoGlue'), LIFE = await photo();
    const strokes = photoStrokes([input]);
    expect(strokes.length).toBe(2);
    await w.cache.laySlow(strokes);
    expect(photoStrokes([input])).toEqual([]);
    const asked = work.asked;
    await photoGlue([input]);
    expect(work.asked - asked, 'one job a layer').toBe(2);
    // (all of it is there: not asked for again, and the build makes none)
    await photoGlue([input]);
    expect(work.asked - asked).toBe(2);
    const made = new w.SceneBuilder().build(input, LIFE);
    expect(glueOf(made).length).toBeGreaterThan(1);
    expect(differs(made, new w.SceneBuilder().build(anew(input), LIFE))).toBe('');
  });

  it('goes when no photo is wanted any more, and is worked out again for the next: the same bits', async () => {
    const w = await started(), input = await inputOf(w, card(w)), { photoGlue } = await import('../photoGlue'), { dropPhotoGlue } = await import('../glue'), LIFE = await photo();
    await photoGlue([input]);
    const made = new w.SceneBuilder().build(input, LIFE), asked = work.asked;
    await photoGlue([input]);
    expect(work.asked, 'there').toBe(asked);
    dropPhotoGlue();
    await photoGlue([input]);
    expect(work.asked, 'made again').toBe(asked + 1);
    expect(differs(new w.SceneBuilder().build(input, LIFE), made)).toBe('');
  });

  it.each(['none', 'dead'] as const)('is whole all the same when no worker can be used (%s), and stopped it ends at once', async (how) => {
    const w = await started(), input = await inputOf(w, card(w)), { photoGlue } = await import('../photoGlue'), LIFE = await photo();
    const stop = new AbortController(), waits = photoGlue([input], { signal: stop.signal });
    stop.abort();
    await waits;
    work.broken = how;
    await photoGlue([input]);
    const made = new w.SceneBuilder().build(input, LIFE);
    expect(glueOf(made).length).toBeGreaterThan(0);
    expect(differs(made, new w.SceneBuilder().build(anew(input), LIFE))).toBe('');
  });
});

describe('a small picture of a card with hot glue', { timeout: 120000 }, () => {
  it('has its scene made in steps, with the glue that a file presses itself, bit for bit, and takes nothing from the card on screen', async () => {
    const w = await started(), p = card(w, 2), input = await inputOf(w, p), { ThreeRenderer } = await import('../../render/ThreeRenderer'), { computeLight } = await import('../../../render/light'), { followSteps } = await import('../follow');
    expect(typeof followSteps).toBe('function');
    const key = (i: RenderInput): unknown[] => [i.project, ...i.layers.flatMap((l) => [l.layer, l.built]), w.cache.hotSimGeneration()];
    const r = Object.assign(Object.create(ThreeRenderer.prototype, { ready: { value: true } }), {
      scene: null, builder: new w.SceneBuilder(), filing: false, gone: false, pose: undefined, kit: { gl: { isContextLost: () => false } },
      sceneAsk: (i: RenderInput) => ({ input: i, key: key(i), swell: undefined }), sceneLight: () => ({ light: computeLight(input.project) }), dress: async () => {},
    }) as unknown as { readyFile(i: RenderInput): Promise<void>; scene: { built: Scene3D; key: unknown[] } | null };
    // (the card on screen shows the same glue, and goes on waiting for it)
    const shown = w.follow(anew(input), FLAT, () => {});
    await r.readyFile(input);
    expect(r.scene).not.toBeNull();
    expect(r.scene!.key).toEqual(key(input));
    await shown.settled();
    expect(glueOf(shown.scene).length).toBeGreaterThan(0);
    shown.stop();
    w.cache.hotSimSync(true);
    try { expect(differs(r.scene!.built, new w.SceneBuilder().build(anew(input)))).toBe(''); } finally { w.cache.hotSimSync(false); }
  });
});
