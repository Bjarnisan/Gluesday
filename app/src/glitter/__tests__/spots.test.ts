/**
 * "Glitter on bright spots" (GLU-188): what counts as a bright spot, which glitter it gets, how neatly the dabs land by
 * skill, the one step that puts them on the card, and that they go where the photo goes. Pictures are drawn here in numbers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { counted } from '../../util/__tests__/workOf';

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {} } }));

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createImageLayer, createProject } from '../../model/factory';
import type { GlitterLayer, GlueLayer, ImageLayer, Project } from '../../model/types';
import { removeGlitter } from '../actions';
import { glueAffine } from '../follow';
import { findSpots } from '../spots/detect';
import { nearestInk, oklab, lin } from '../spots/colour';
import { glitterBrightSpots, setSpotSliders, setSpotsEnv } from '../spots/make';
import { deleteSelection, duplicateSelection } from '../../ui/panels/layerOps';
import { copySelection, pastePieces } from '../../ui/viewport/shortcuts';
import { startDesk, stopDesk } from '../../desk/session';
import { putBack, takeableScraps } from '../../desk/ui/actions';
import { packProject, unpackProject } from '../../project/zip';
import { foundFrom } from '../spots/pick';
import { decodeLevels, encodeLevels, patchOf } from '../spots/patch';
import { dabInks, dabShapes, readSpots, spotCount, type GlueSpots } from '../spots/record';
import { GLITTER_TEXT } from '../text';
import { sanitizeLayerOptionals } from '../../project/zip';
import { layKind, pointAt, spotsOf } from '../spots/make';
import { countOf, usePointing } from '../spots/pointing';
import { onThing, thingMark } from '../spots/thing';

// ---------------------------------------------------------------------------
// Pictures in numbers
// ---------------------------------------------------------------------------

const W = 300;
const H = 200;
type RGB = [number, number, number];
function picture(ground: RGB, discs: [x: number, y: number, r: number, c: RGB][] = []): Uint8ClampedArray {
  const a = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c = ground;
      for (const [cx, cy, r, col] of discs) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) c = col;
      a.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
    }
  return a;
}
const inkOf = (r: number, g: number, b: number) => {
  const [L, a, bb] = oklab(lin(r), lin(g), lin(b));
  return nearestInk(L, a, bb);
};

describe('what a bright spot is', () => {
  it('finds lamps on a dark ground, each in its colour', () => {
    const spots = findSpots(picture([14, 18, 30], [[60, 60, 4, [255, 60, 60]], [150, 100, 4, [80, 255, 110]], [240, 140, 4, [255, 255, 255]]]), W, H);
    expect(spots).toHaveLength(3);
    const at = (x: number) => spots.find((s) => Math.abs(s.x - x) < 3)!;
    expect(at(60).ink).toBe('red');
    expect(at(150).ink).toBe('green');
    expect(['snow', 'silver']).toContain(at(240).ink);
  });

  it('finds none on a white wall, a large white shape or a plain dark picture', () => {
    expect(findSpots(picture([236, 234, 230]), W, H)).toHaveLength(0);
    expect(findSpots(picture([120, 110, 100], [[150, 100, 70, [250, 250, 248]]]), W, H)).toHaveLength(0);
    expect(findSpots(picture([20, 20, 26]), W, H)).toHaveLength(0);
  });

  it('leaves a small glint in a skin colour alone', () => {
    expect(findSpots(picture([205, 150, 125], [[150, 100, 2.5, [255, 250, 245]]]), W, H)).toHaveLength(0);
  });

  it('never picks the colour-changing glitter', () => {
    for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) expect(inkOf(r, g, b)).not.toBe('holo');
  });

  it('drops a spot the cut-out has taken away, and gives photo pixels of the part looked at', () => {
    const mask = picture([255, 255, 255], [[240, 140, 30, [0, 0, 0]]]);
    const seen = [{ x: 60, y: 60, r: 4, ink: 'red', score: 1 }, { x: 240, y: 140, r: 4, ink: 'gold', score: 1 }];
    const found = foundFrom(seen, { x: 100, y: 50, w: 600, h: 400 }, W, H, mask);
    expect(found.list).toEqual([{ x: 220, y: 170, r: 8, ink: 'red', g: 0 }]);
    expect(found.strong).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// The record and the dabs
// ---------------------------------------------------------------------------

const rec = (n: number, extra: Partial<GlueSpots> = {}): GlueSpots => ({ v: 1, of: 'card', list: Array.from({ length: n }, (_, i) => ({ x: 100 + i * 40, y: 200, r: 6, ink: 'gold' })), strong: Math.min(n, 8), many: 0.5, much: 0.5, ...extra });
const place = { cx: 0, cy: 0, k: 1, scale: 1, dpi: 300 };

describe('the dabs', () => {
  it('the middle of "How many spots" is the clearly strong ones, the left end one, the right end all', () => {
    expect([0, 0.5, 1].map((many) => spotCount(rec(20, { many })))).toEqual([1, 8, 20]);
  });

  it('at God-like sits on the spot; at Daycare is larger and beside it', () => {
    const list = rec(8);
    const miss = (skill: number) => dabShapes(list, place, skill, 7).map((s, i) => Math.hypot((s.points[0][0] + s.points[1][0]) / 2 - list.list[i].x, (s.points[0][1] + s.points[1][1]) / 2 - list.list[i].y));
    const wide = (skill: number) => dabShapes(list, place, skill, 7).map((s) => s.widthMm);
    expect(Math.max(...miss(1))).toBeLessThan(1);
    expect(miss(0).reduce((a, b) => a + b) / 8).toBeGreaterThan(8);
    wide(0).forEach((w, i) => expect(w).toBeGreaterThan(wide(1)[i] * 1.5));
    expect(dabShapes(list, place, 0, 7)).toEqual(dabShapes(list, place, 0, 7));
  });

  it('a slider changes no dab that stays', () => {
    expect(dabShapes(rec(20, { many: 1 }), place, 0.5, 7).slice(0, 8)).toEqual(dabShapes(rec(20), place, 0.5, 7));
  });

  it('keeps to eight colours', () => {
    const inks = ['gold', 'silver', 'red', 'green', 'blue', 'copper', 'pink', 'purple', 'snow'];
    const all = rec(9, { strong: 9, list: inks.map((ink, i) => ({ x: i * 30, y: 10, r: 4, ink })) });
    expect(new Set(dabInks(all, 8)).size).toBe(8);
  });

  it('a file made elsewhere: rubbish is dropped, a huge list is cut, what is left is sound', () => {
    const good = { x: 10, y: 10, r: 4, ink: 'gold' };
    const layer = {
      kind: 'glue',
      spots: {
        v: 1, of: 'gone', strong: '7', many: 'all', much: 9, extra: 'x'.repeat(100),
        list: [null, 'no', { ...good, x: '10' }, { ...good, ink: 'mud' }, { ...good, r: -1 }, { ...good, r: 1e12 }, { ...good, evil: {}, p: { x: 0, y: 0, s: 1, w: 1e6, h: 1e6, d: '' } }, { ...good, p: { x: 0, y: 0, s: 1, w: 3, h: 3, d: 'y'.repeat(1e6) } }, ...Array.from({ length: 100000 }, () => good)],
      },
    } as never;
    sanitizeLayerOptionals(layer);
    const s = (layer as { spots: GlueSpots }).spots;
    expect(s.list.length).toBeLessThanOrEqual(60);
    expect(s.list.every((m) => typeof m.x === 'number' && m.ink === 'gold' && !m.p && !('evil' in m))).toBe(true);
    expect([s.strong, s.many, s.much, 'extra' in s]).toEqual([s.list.length, 0.5, 1, false]);
    for (const bad of [{ kind: 'glue', spots: 'x' }, { kind: 'image', spots: rec(2) }] as never[]) {
      sanitizeLayerOptionals(bad);
      expect('spots' in (bad as object)).toBe(false);
    }
  });

  it('reads a record of this version and no other', () => {
    expect(readSpots(rec(3))).toEqual(rec(3, { strong: 3 }));
    for (const bad of [null, {}, { ...rec(3), v: 2 }, { ...rec(3), list: [] }, { ...rec(3), list: [{ x: 'a' }] }]) expect(readSpots(bad)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// On the card
// ---------------------------------------------------------------------------

const st = () => useStore.getState();
const glue = () => st().project.layers.filter((l): l is GlueLayer => l.kind === 'glue');
const glitter = () => st().project.layers.filter((l): l is GlitterLayer => l.kind === 'glitter');
const photo = () => st().project.layers.find((l): l is ImageLayer => l.kind === 'image')!;
let spots: { x: number; y: number; r: number; ink: string }[] = [];

beforeEach(() => {
  spots = [{ x: 200, y: 200, r: 14, ink: 'gold' }, { x: 600, y: 300, r: 14, ink: 'red' }, { x: 400, y: 600, r: 14, ink: 'gold' }];
  setSpotsEnv({
    find: async () => ({ list: spots, strong: spots.length }),
    blob: () => new Blob(['x']),
    register: () => {},
    matrix: (layer) => {
      const [a, b, c, d, e, f] = glueAffine(layer as never);
      return new Float32Array([a, b, 0, c, d, 0, e, f, 1]) as never;
    },
  });
  const p = createProject();
  p.layers = [];
  p.assets.pic = { id: 'pic', kind: 'photo', name: 'pic', mime: 'image/jpeg', width: 800, height: 800, createdAt: 0 } as never;
  p.layers.push({ ...createImageLayer(p, { sourceAssetId: 'pic', maskAssetId: null, crop: { x: 0, y: 0, w: 800, h: 800 } }) });
  st().setProject(p);
  useToolPrefs.getState().set({ glitterBusy: null });
});
afterEach(() => setSpotsEnv(null));

describe('the button', () => {
  it('lays one dab of glue per spot and glitter in the colours, in one step', async () => {
    expect(await glitterBrightSpots(photo().id)).toBe('done');
    expect(st().past).toHaveLength(1);
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image', 'glue', 'glitter']);
    expect(glue()[0].strokes).toHaveLength(3);
    expect([...glitter()[0].inks].sort()).toEqual(['gold', 'red']);
    expect(glitter()[0].stats.held).toBeGreaterThan(100);
    // (Weekend crafter, the default: a stray grain here and there)
    expect(glitter()[0].stats.stray).toBeLessThan(glitter()[0].stats.held / 5);
    expect(st().selection).toEqual([glitter()[0].id]);
    st().undo();
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image']);
  });

  it('pressed again takes the place of what it made before', async () => {
    await glitterBrightSpots(photo().id);
    await glitterBrightSpots(photo().id);
    expect(glue()).toHaveLength(1);
    expect(glitter()).toHaveLength(1);
    expect(Object.values(st().project.assets).filter((a) => a.kind === 'glitter')).toHaveLength(1);
  });

  it('says so in one line when there is no bright spot, and leaves the card alone', async () => {
    spots = [];
    expect(await glitterBrightSpots(photo().id)).toBe('none');
    expect(st().ui.status).toBe(GLITTER_TEXT.spots.none);
    expect(st().past).toHaveLength(0);
  });

  it('the sliders lay it again in the same two layers; a drag is one step', async () => {
    await glitterBrightSpots(photo().id);
    const id = glitter()[0].id;
    await setSpotSliders(id, { many: 0.25 });
    await setSpotSliders(id, { many: 0 });
    expect(glitter()[0].id).toBe(id);
    expect(glue()[0].strokes).toHaveLength(1);
    expect(st().past).toHaveLength(2);
  });

  it('the glue and glitter go with the photo, its hiding and its deletion', async () => {
    await glitterBrightSpots(photo().id);
    st().updateProject((d) => void (d.layers[0].transform.x += 100));
    expect(glue()[0].transform).toEqual(photo().transform);
    expect(glitter()[0].follow!.m[4]).toBeCloseTo(100);
    st().updateProject((d) => void (d.layers[0].visible = false));
    expect([glue()[0].visible, glitter()[0].visible]).toEqual([false, false]);
    st().updateProject((d) => void d.layers.splice(0, 1));
    expect(st().project.layers).toHaveLength(0);
    st().undo();
    expect(st().project.layers).toHaveLength(3);
  });

  it('a new crop lays the same dabs on the same places of the picture', async () => {
    await glitterBrightSpots(photo().id);
    const where = () => {
      const l = photo();
      const s = glue()[0].strokes[0];
      return (s.points[0][0] + s.points[1][0]) / 2 / l.sourceScale + l.crop.x + l.crop.w / 2;
    };
    const before = where();
    st().updateProject((d) => {
      const l = d.layers[0] as ImageLayer;
      l.crop = { x: 100, y: 0, w: 700, h: 800 };
    });
    expect(where()).toBeCloseTo(before, 3);
  });

  it('works on the picture printed on the card', async () => {
    st().updateProject((d) => {
      d.layers = [];
      d.background.imageAssetId = 'pic';
    });
    expect(await glitterBrightSpots('card')).toBe('done');
    expect(st().project.layers.map((l) => l.kind)).toEqual(['glue', 'glitter']);
    st().updateProject((d) => void (d.background.imageAssetId = null));
    expect(st().project.layers).toHaveLength(0);
  });

  it('the skill moves it: spilled at Daycare, ultrafine with nothing astray at God-like, one undo step with the skill', async () => {
    const skill = (v: number) => st().updateProject((d) => void (d.pieceDefaults = { ...(d.pieceDefaults ?? {}), skill: v }), { label: 'skill' });
    skill(0);
    await glitterBrightSpots(photo().id);
    expect(glitter()[0].stats.stray).toBeGreaterThan(0);
    expect(glitter()[0].inks.every((k) => k.endsWith(':chunky'))).toBe(true);
    const steps = st().past.length;
    skill(1);
    await vi.waitFor(() => expect(glue()[0].laid?.skill).toBe(1));
    expect(glitter()[0].inks.every((k) => k.endsWith(':ultrafine'))).toBe(true);
    expect(glitter()[0].stats.stray).toBe(0);
    expect(glitter()[0].stats.held).toBeGreaterThan(100);
    expect(st().past).toHaveLength(steps + 1);
  });

  it('the outline of a light is read from the picture and followed', () => {
    const rgba = picture([10, 12, 20], [[150, 100, 6, [255, 240, 200]]]);
    const p = patchOf(rgba, W, H, { x: 150, y: 100, r: 6, ink: 'gold' }, false);
    const levels = decodeLevels(p.d, p.w * p.h);
    const lit = levels.reduce((n, l) => n + (l >= 2 ? 1 : 0), 0);
    expect(lit).toBeGreaterThan(90);
    expect(lit).toBeLessThan(140);
    expect(encodeLevels(levels)).toBe(p.d);
  });

  it('opening lays nothing again, and the record keeps only the sliders', async () => {
    await glitterBrightSpots(photo().id);
    st().updateProject((d) => void (d.layers[0].kind === 'image' && (d.layers[0].crop.h -= 100)));
    await vi.waitFor(() => expect(st().past.length).toBe(2));
    await setSpotSliders(glitter()[0].id, {});
    expect(Object.keys(glue()[0].spots!).sort()).toEqual(['list', 'many', 'much', 'of', 'strong', 'v']);
    // the same card opened once more, its pieces new objects with their fields in another order
    const saved = JSON.parse(JSON.stringify(st().project)) as Project;
    const p = saved.layers[0] as ImageLayer;
    p.crop = { h: p.crop.h, w: p.crop.w, y: p.crop.y, x: p.crop.x };
    st().setProject(saved, { kind: 'open' });
    await new Promise((r) => setTimeout(r, 50));
    expect(st().project).toBe(saved);
    expect(st().dirty).toBe(false);
  });

  it('a duplicated photo brings its own glue and glitter, in the same step', async () => {
    await glitterBrightSpots(photo().id);
    st().select([photo().id]);
    const [copy] = duplicateSelection(20);
    await vi.waitFor(() => expect(glitter()).toHaveLength(2));
    await setSpotSliders(glitter()[1].id, {});
    expect(glue().map((g) => g.spots!.of).sort()).toEqual([st().project.layers.find((l) => l.kind === 'image' && l.id !== copy)!.id, copy].sort());
    expect(new Set(glitter().map((g) => g.follow!.glue[0])).size).toBe(2);
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image', 'glue', 'glitter', 'image', 'glue', 'glitter']);
    expect(st().past).toHaveLength(2);
    st().undo();
    expect([glue().length, glitter().length]).toEqual([1, 1]);
  });

  /** Every photo has a pair of its own: its glue names it, its glitter lies on that glue and has been laid. */
  const eachHasItsOwn = (n: number) => {
    const photos = st().project.layers.filter((l) => l.kind === 'image').map((l) => l.id);
    expect([photos.length, glue().length, glitter().length]).toEqual([n, n, n]);
    expect(glue().map((g) => g.spots!.of).sort()).toEqual([...photos].sort());
    expect(glitter().map((g) => g.follow!.glue[0]).sort()).toEqual(glue().map((g) => g.id).sort());
    for (const g of glitter()) expect(st().project.assets[g.depositId!]?.kind).toBe('glitter');
    for (const g of glue()) expect(g.transform).toEqual(st().project.layers.find((l) => l.id === g.spots!.of)!.transform);
  };
  const settledAt = (n: number) => vi.waitFor(() => (eachHasItsOwn(n), expect(useToolPrefs.getState().glitterBusy).toBeNull()));

  it.each([['the photo', () => [photo().id]], ['all three', () => st().project.layers.map((l) => l.id)], ['photo and glitter', () => [photo().id, glitter()[0].id]]] as const)('a pasted photo brings it, again and again, whether what was picked is %s', async (_name, pick) => {
    await glitterBrightSpots(photo().id);
    const at = photo().transform;
    st().select([...pick()]);
    copySelection();
    pastePieces();
    await settledAt(2);
    expect(st().past).toHaveLength(2);
    expect(photo().transform).toEqual(at);
    pastePieces();
    await settledAt(3);
    st().undo();
    st().undo();
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image', 'glue', 'glitter']);
  });

  it('duplicating photo, glue and glitter together makes one pair for the copy, not one on the old photo', async () => {
    await glitterBrightSpots(photo().id);
    st().select(st().project.layers.map((l) => l.id));
    duplicateSelection(20);
    await settledAt(2);
  });

  it('a photo cut out of the card and pasted has it again', async () => {
    await glitterBrightSpots(photo().id);
    const seeds = [glue()[0].seed, glitter()[0].seed], { held } = glitter()[0].stats;
    st().select([photo().id]);
    copySelection(true);
    expect(st().project.layers).toEqual([]);
    pastePieces(undefined, true);
    await settledAt(1);
    expect([glue()[0].seed, glitter()[0].seed]).toEqual(seeds);
    expect(Math.abs(glitter()[0].stats.held / held - 1)).toBeLessThan(0.1);
  });

  it('a photo thrown on the desk brings it back, also from a saved card, and one that had none brings none', async () => {
    startDesk();
    try {
      for (const had of [true, false]) {
        if (had) await glitterBrightSpots(photo().id);
        const seeds = [glue()[0]?.seed, glitter()[0]?.seed];
        st().select([photo().id]);
        deleteSelection();
        expect(st().project.layers).toEqual([]);
        const file = unpackProject(packProject(st().project, [])).project;
        expect(file.desk).toEqual(st().project.desk);
        st().setProject({ ...file, assets: st().project.assets });
        // (every scrap of it: a half brings what lay on that half)
        const [scrap] = takeableScraps(st().project);
        expect(putBack(scrap.key)).toBe(true);
        if (!had) {
          await new Promise((r) => setTimeout(r, 50));
          expect(glue()).toEqual([]);
          continue;
        }
        await settledAt(1);
        expect([glue()[0].seed, glitter()[0].seed]).toEqual(seeds);
        expect(st().past).toHaveLength(1);
        st().setProject({ ...st().project, layers: [photo()], desk: undefined });
      }
    } finally {
      stopDesk();
    }
  });

  it('Remove takes the made glue with the glitter', async () => {
    await glitterBrightSpots(photo().id);
    removeGlitter(glitter()[0].id);
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image']);
  });
});

// ---------------------------------------------------------------------------
// Pointing at things (GLU-191)
// ---------------------------------------------------------------------------

/** A red disc of radius 40 photo px round (x, y), darker in its lower half. */
const disc = (x: number, y: number) => {
  const n = 80;
  const rgba = new Uint8ClampedArray(n * n * 4), cover = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const on = Math.hypot(i - 39.5, j - 39.5) <= 39;
      rgba.set(on ? (j < 40 ? [220, 30, 40, 255] : [70, 10, 14, 255]) : [240, 240, 240, 255], (j * n + i) * 4);
      cover[j * n + i] = on ? 255 : 0;
    }
  return thingMark(rgba, cover, n, n, [x - 40, y - 40, x + 40, y + 40])!;
};

describe('pointing at things', () => {
  const centres: [number, number][] = [[200, 200], [500, 200], [350, 500]];
  beforeEach(() => {
    usePointing.getState().set({ kind: null });
    setSpotsEnv({
      find: async () => ({ list: spots, strong: spots.length }),
      blob: () => new Blob(['x']),
      register: () => {},
      matrix: (layer) => {
        const [a, b, c, d, e, f] = glueAffine(layer as never);
        return new Float32Array([a, b, 0, c, d, 0, e, f, 1]) as never;
      },
      alike: async (_id, _photo, at, only) => ({ all: true, things: (only ? [at] : centres).map(([x, y]) => ({ box: [x - 40, y - 40, x + 40, y + 40], mask: '' })) }),
      marks: async (job) => job.things.map((t) => ({ mark: disc(t.box[0] + 40, t.box[1] + 40), lab: [0.5, 0.15, 0.08], tint: new Blob() })),
    });
  });
  const things = () => spotsOf(st().project, photo().id)?.things ?? [];

  it('a mark takes the thing\'s colour, shape and shade', () => {
    const m = disc(200, 200);
    expect(m.ink).toBe('red');
    expect([onThing(m, 200, 200), onThing(m, 236, 236), onThing(m, 200, 162)]).toEqual([true, false, true]);
    expect(m.p!.d).toMatch(/3/);
    expect(m.p!.d).toMatch(/1/);
  });

  it('one click glitters all like it in one step; a click on one takes that one off', async () => {
    expect(await pointAt(photo().id, [200, 200], false)).toEqual({ did: 'added', count: 3, all: true });
    expect(st().past).toHaveLength(1);
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image', 'glue', 'glitter']);
    expect(things().map((m) => m.ink)).toEqual(['red', 'red', 'red']);
    expect(glitter()[0].stats.held).toBeGreaterThan(1000);
    const held = glitter()[0].stats.held;
    expect((await pointAt(photo().id, [500, 200], false)).did).toBe('removed');
    expect(things()).toHaveLength(2);
    expect(glitter()[0].stats.held).toBeLessThan(held);
    expect(st().past).toHaveLength(2);
    await pointAt(photo().id, [200, 200], false);
    await pointAt(photo().id, [350, 500], false);
    expect(st().project.layers.map((l) => l.kind)).toEqual(['image']);
  });

  it('"How many" takes fewer or more of what one click found, without looking again; one taken off by hand stays off', async () => {
    let looked = 0;
    setSpotsEnv({
      find: async () => ({ list: spots, strong: spots.length }),
      blob: () => new Blob(['x']),
      register: () => {},
      matrix: (layer) => {
        const [a, b, c, d, e, f] = glueAffine(layer as never);
        return new Float32Array([a, b, 0, c, d, 0, e, f, 1]) as never;
      },
      alike: async () => (looked++, { all: true, sure: 2, things: centres.map(([x, y]) => ({ box: [x - 40, y - 40, x + 40, y + 40] as [number, number, number, number], mask: '' })) }),
      marks: async (job) => job.things.map((t) => ({ mark: disc(t.box[0] + 40, t.box[1] + 40), lab: [0.5, 0.15, 0.08] as [number, number, number], tint: new Blob() })),
    });
    usePointing.getState().set({ kind: null });
    await pointAt(photo().id, [200, 200], false);
    expect(things()).toHaveLength(2);
    const move = async (many: number) => {
      usePointing.getState().set({ kind: { ...usePointing.getState().kind!, many } });
      await layKind();
    };
    expect([0, 0.5, 1].map((many) => countOf({ ...usePointing.getState().kind!, many }))).toEqual([1, 2, 3]);
    await move(1);
    expect(things()).toHaveLength(3);
    await move(0);
    expect(things()).toHaveLength(1);
    expect(st().past).toHaveLength(3);
    await move(1);
    await pointAt(photo().id, [500, 200], false);
    await move(0.5);
    await move(1);
    expect(things()).toHaveLength(2);
    expect(things().some((m) => onThing(m, 500, 200))).toBe(false);
    expect(looked).toBe(1);
  });

  it('"Only this one" takes one; clicking again adds no second copy', async () => {
    await pointAt(photo().id, [200, 200], true);
    await pointAt(photo().id, [500, 200], true);
    expect(things()).toHaveLength(2);
    await pointAt(photo().id, [700, 700], false);
    expect(things().length).toBeLessThanOrEqual(5);
    expect(things().filter((m) => onThing(m, 200, 200))).toHaveLength(1);
  });

  it('the bright spots and what was pointed at live side by side, and reach a saved card', async () => {
    await glitterBrightSpots(photo().id);
    await pointAt(photo().id, [700, 100], true);
    await glitterBrightSpots(photo().id);
    const rec = spotsOf(st().project, photo().id)!;
    expect([rec.v, rec.list.length, rec.things!.length]).toEqual([2, 3, 1]);
    expect(glitter()).toHaveLength(1);
    const layer = JSON.parse(JSON.stringify(glue()[0]));
    sanitizeLayerOptionals(layer);
    expect(layer.spots).toEqual(rec);
  });

  it('every hand covers the thing, a skilled one right to its edge and no further', async () => {
    const { paintFlakes } = await import('../spots/paint');
    const card = { wMm: 100, hMm: 100, dpi: 300 };
    const at = { transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, cx: 0, cy: 0, k: 1, part: { x: 0, y: 0, w: 800, h: 800 }, photo: 'pic', mask: null };
    const record: GlueSpots = { v: 2, of: 'x', list: [], things: [disc(300, 300)], strong: 0, many: 0.5, much: 0.5 };
    const run = (skill: number) => paintFlakes(record, at, card, skill, 7, () => false);
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) expect(run(skill).held).toBeGreaterThan(10);
    expect(run(1).stray).toBe(0);
    expect(run(0).stray).toBeGreaterThan(run(1).stray);
  });
});

it('a huge list of spots in a file made elsewhere is cut without going through it (last: it loads modules of its own)', async () => {
  const good = { x: 10, y: 10, r: 4, ink: 'gold' }, layer = { kind: 'glue', spots: { v: 1, of: 'gone', list: [{ ...good, p: { x: 0, y: 0, s: 1, w: 3, h: 3, d: 'y'.repeat(1e6) } }, ...Array.from({ length: 100000 }, () => good)] } } as never;
  // (rounds of its loops, not milliseconds: util/__tests__/workOf.ts; 1,800 when written)
  expect(await counted(() => import('../../project/zip'), (m, workOf) => workOf(() => m.sanitizeLayerOptionals(layer)))).toBeLessThan(10000);
});
