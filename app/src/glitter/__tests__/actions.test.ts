/**
 * The glitter actions: one undo step with a plain label per pour, blow and removal; one job at a time; a job whose layer
 * changed under it is dropped; a Blow with nothing loose or no glitter says so and leaves no step. The engine is replaced
 * by a fake (setGlitterEnv); the simulation is the stub.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {} } }));

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createGlueLayer, createProject } from '../../model/factory';
import type { AssetMeta } from '../../model/types';
import { blowGlitter, blowableLayers, pourGlitter, pourTarget, removeGlitter, setGlitterEnv } from '../actions';
import { createGlitterLayer, DEPOSIT_ID_RE, GLITTER_MIME } from '../model';
import { blownTo, GLITTER_TEXT } from '../text';
import { mat3Identity } from '../../render/glkit';

const st = () => useStore.getState();
const blobs = new Map<string, Uint8Array>();

function freshCard(withGlue = true) {
  const p = createProject();
  if (withGlue) {
    const g = createGlueLayer(p);
    g.glue = 'pva';
    g.strokes = [{ points: [[100, 200], [500, 200]], widthMm: 8 }];
    p.layers.push(g);
  }
  st().setProject(p);
  useToolPrefs.getState().set({ glitterBusy: null, glitterStep: 'glue', glitterInk: 'gold', glitterSize: 'fine', glitterAmount: 2, glitterStreamMm: 10, glitterStrength: 'normal', glitterDir: 0 });
  st().setUi({ status: 'Ready' });
  return p;
}

const glitterLayers = () => st().project.layers.filter((l) => l.kind === 'glitter');
const labels = () => st().past.map((e) => e.label);

beforeEach(() => {
  blobs.clear();
  setGlitterEnv({
    whenIdle: async () => {},
    latest: () => undefined,
    matrix: () => mat3Identity(),
    register: (meta: AssetMeta, blob: Blob) => {
      void blob.arrayBuffer().then((b) => blobs.set(meta.id, new Uint8Array(b)));
    },
    // the blob is registered a tick late above: read what the test stored synchronously instead
    bytesOf: async (id) => blobs.get(id) ?? null,
  });
});
afterEach(() => setGlitterEnv(null));

/** Waits for the fake registry to have the deposit bytes (a Blob reads asynchronously). */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 5));
};

describe('pour', () => {
  it('a pour on a card with no glitter starts a glitter layer on top: one step, "Pour glitter"', async () => {
    freshCard();
    const before = st().past.length;
    const r = await pourGlitter({ path: [[10, 25], [60, 25]] });
    expect(r).toBe('done');
    expect(st().past.length).toBe(before + 1);
    expect(labels().at(-1)).toBe('Pour glitter');
    const layers = glitterLayers();
    expect(layers).toHaveLength(1);
    const l = layers[0];
    expect(st().project.layers.at(-1)).toBe(l); // on top of the stack
    expect(l.kind === 'glitter' && l.depositId).toMatch(DEPOSIT_ID_RE);
    if (l.kind !== 'glitter') throw new Error('kind');
    expect(l.actions).toHaveLength(1);
    expect(l.actions[0]).toMatchObject({ k: 'pour', ink: 'gold', size: 'fine', amount: 2, streamMm: 10 });
    expect(l.seq).toBe(1);
    expect(l.inks).toEqual(['gold']);
    expect(l.metal).toBe(2); // the brighter metal is what a new pour is made of
    expect(st().project.assets[l.depositId!]).toMatchObject({ kind: 'glitter', mime: GLITTER_MIME });
    expect(st().selection).toEqual([l.id]);
    expect(st().ui.status).toBe(GLITTER_TEXT.poured);
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('a second pour adds to the same layer and the replaced deposit leaves the asset list', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    const first = glitterLayers()[0];
    if (first.kind !== 'glitter') throw new Error('kind');
    const oldId = first.depositId!;
    await settle();
    useToolPrefs.getState().set({ glitterInk: 'red' });
    await pourGlitter({ path: [[10, 30], [60, 30]] });
    expect(glitterLayers()).toHaveLength(1);
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    expect(l.actions.map((a) => a.k)).toEqual(['pour', 'pour']);
    expect(l.inks).toEqual(['gold', 'red']);
    expect(l.seq).toBe(2);
    expect(l.depositId).not.toBe(oldId);
    expect(st().project.assets[oldId]).toBeUndefined();
    expect(st().project.assets[l.depositId!]).toBeDefined();
    expect(labels().filter((x) => x === 'Pour glitter')).toHaveLength(2);
    // the two actions got different seeds
    expect(l.actions[0].seed).not.toBe(l.actions[1].seed);
  });

  it('undo goes back one pour (the old deposit record is back), redo forward', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    const l1 = glitterLayers()[0];
    if (l1.kind !== 'glitter') throw new Error('kind');
    await pourGlitter({ path: [[10, 30], [60, 30]] });
    st().undo();
    const back = glitterLayers()[0];
    if (back.kind !== 'glitter') throw new Error('kind');
    expect(back.depositId).toBe(l1.depositId);
    expect(st().project.assets[l1.depositId!]).toBeDefined();
    expect(st().ui.status).toBe('Undid: Pour glitter');
    st().undo();
    expect(glitterLayers()).toHaveLength(0);
    st().redo();
    expect(glitterLayers()).toHaveLength(1);
  });

  it('holding still passes a bigger Amount and is clamped to the slider', async () => {
    freshCard();
    await pourGlitter({ path: [[20, 20]], amount: 99 });
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    expect(l.actions[0]).toMatchObject({ k: 'pour', amount: 6, path: [[20, 20]] });
  });

  it('a long drag is stored with at most 128 points', async () => {
    freshCard();
    const path = Array.from({ length: 4000 }, (_, i) => [i * 0.03, 30 + 10 * Math.sin(i / 90)] as [number, number]);
    await pourGlitter({ path });
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    const a = l.actions[0];
    expect(a.k === 'pour' && a.path!.length).toBeLessThanOrEqual(128);
  });

  it('Cover all glue pours with no path; with no glue it says so and makes no step', async () => {
    freshCard();
    expect(await pourGlitter({ path: null })).toBe('done');
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    expect(l.actions[0]).toMatchObject({ k: 'pour', path: null });
    freshCard(false);
    const n = st().past.length;
    expect(await pourGlitter({ path: null })).toBe('nothing');
    expect(st().ui.status).toBe(GLITTER_TEXT.noGlue);
    expect(st().past.length).toBe(n);
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('never moves the checklist step by itself', async () => {
    freshCard();
    useToolPrefs.getState().set({ glitterStep: 'pour' });
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    expect(useToolPrefs.getState().glitterStep).toBe('pour');
    await blowGlitter();
    expect(useToolPrefs.getState().glitterStep).toBe('pour');
  });

  it('only one job at a time: a press while one runs is ignored with a plain line', async () => {
    freshCard();
    useToolPrefs.getState().set({ glitterBusy: 'blow' });
    const n = st().past.length;
    expect(await pourGlitter({ path: [[1, 1], [20, 20]] })).toBe('busy');
    expect(await blowGlitter()).toBe('busy');
    expect(st().ui.status).toBe(GLITTER_TEXT.busyWait);
    expect(st().past.length).toBe(n);
    expect(useToolPrefs.getState().glitterBusy).toBe('blow'); // the other job's flag is not touched
  });

  it('the busy flag is set while the job runs and cleared at the end', async () => {
    freshCard();
    let seen: string | null = 'unset';
    setGlitterEnv({ whenIdle: async () => void (seen = useToolPrefs.getState().glitterBusy) });
    const done = pourGlitter({ path: [[10, 25], [60, 25]] });
    expect(useToolPrefs.getState().glitterBusy).toBe('pour');
    expect(st().ui.status).toBe(GLITTER_TEXT.busyPour);
    await done;
    expect(seen).toBe('pour');
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('a pour whose layer changed while it ran is dropped with the plain line', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    const n = st().past.length;
    // the person undoes while the second pour is reading the layer's deposit
    setGlitterEnv({
      bytesOf: async (id) => {
        st().undo();
        return blobs.get(id) ?? null;
      },
    });
    expect(await pourGlitter({ path: [[10, 40], [60, 40]] })).toBe('cancelled');
    expect(st().ui.status).toBe(GLITTER_TEXT.changedPour);
    expect(st().past.length).toBe(n - 1); // only the undo happened
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('a failing simulation leaves the card alone and clears the flag', async () => {
    freshCard();
    setGlitterEnv({
      whenIdle: async () => {
        throw new Error('boom');
      },
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const n = st().past.length;
    expect(await pourGlitter({ path: [[10, 25], [60, 25]] })).toBe('failed');
    spy.mockRestore();
    expect(st().past.length).toBe(n);
    expect(st().ui.status).toBe(GLITTER_TEXT.failed);
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });
});

describe('where a pour goes', () => {
  it('into the topmost layer when it is glitter, else a new one (a piece added later covers the old glitter)', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    expect(pourTarget(st().project)?.id).toBe(glitterLayers()[0].id);
    const g = createGlueLayer(st().project);
    st().addLayer(g);
    expect(pourTarget(st().project)).toBeNull();
    await settle();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    expect(glitterLayers()).toHaveLength(2);
  });

  it('not into a hidden or locked layer', () => {
    const p = freshCard();
    const l = createGlitterLayer(p);
    l.visible = false; // own flag
    st().addLayer(l);
    expect(pourTarget(st().project)).toBeNull();
    st().updateLayer(l.id, (d) => void (d.visible = true));
    expect(pourTarget(st().project)?.id).toBe(l.id);
    st().updateLayer(l.id, (d) => void (d.locked = true));
    expect(pourTarget(st().project)).toBeNull();
  });
});

describe('blow', () => {
  it('blows the loose glitter off: one step "Blow", loose goes down, held stays', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    const before = glitterLayers()[0];
    if (before.kind !== 'glitter') throw new Error('kind');
    expect(before.stats.stray).toBeGreaterThan(0);
    const n = st().past.length;
    expect(await blowGlitter()).toBe('done');
    expect(st().past.length).toBe(n + 1);
    expect(labels().at(-1)).toBe('Blow');
    const after = glitterLayers()[0];
    if (after.kind !== 'glitter') throw new Error('kind');
    // wet glue holds a flake that is blown across it, so the held count can only grow (the real simulation; the stub kept it)
    expect(after.stats.held).toBeGreaterThanOrEqual(before.stats.held);
    expect(after.stats.stray).toBeLessThan(before.stats.stray);
    expect(after.stats.offCard).toBeGreaterThan(0);
    expect(after.actions.map((a) => a.k)).toEqual(['pour', 'blow']);
    expect(after.actions[1]).toMatchObject({ k: 'blow', strength: 'normal', dirDeg: 0 });
    expect(st().project.assets[before.depositId!]).toBeUndefined();
    expect(st().ui.status).toBe(GLITTER_TEXT.blown);
    st().undo();
    const undone = glitterLayers()[0];
    if (undone.kind !== 'glitter') throw new Error('kind');
    expect(undone.depositId).toBe(before.depositId);
    expect(st().project.assets[before.depositId!]).toBeDefined();
  });

  it('the strength chip is the one stored in the action', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    useToolPrefs.getState().set({ glitterStrength: 'hard' });
    await blowGlitter();
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    expect(l.actions[1]).toMatchObject({ k: 'blow', strength: 'hard' });
  });

  it('the direction pad value is the one stored in the action, with its own status line, and undo is exact', async () => {
    for (const dir of [90, 180, 315] as const) {
      freshCard();
      await pourGlitter({ path: [[10, 25], [60, 25]] });
      await settle();
      const before = glitterLayers()[0];
      if (before.kind !== 'glitter') throw new Error('kind');
      useToolPrefs.getState().set({ glitterDir: dir });
      expect(await blowGlitter()).toBe('done');
      const l = glitterLayers()[0];
      if (l.kind !== 'glitter') throw new Error('kind');
      expect(l.actions[1], `dir ${dir}`).toMatchObject({ k: 'blow', dirDeg: dir });
      expect(st().ui.status).toBe(blownTo(dir));
      expect(st().ui.status).not.toBe(GLITTER_TEXT.blown);
      st().undo();
      const undone = glitterLayers()[0];
      if (undone.kind !== 'glitter') throw new Error('kind');
      expect(undone.depositId).toBe(before.depositId);
      expect(undone.actions).toHaveLength(1);
    }
  });

  it('Daycare never blows towards you: a downward pick is stored and blown sideways, and the status says so', async () => {
    const want: [number, number][] = [[135, 90], [180, 90], [225, 270], [0, 0], [90, 90], [270, 270], [315, 315]];
    for (const [pick, stored] of want) {
      freshCard();
      st().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = 0), { label: 'Default skill', noHistory: true });
      await pourGlitter({ path: [[10, 25], [60, 25]] });
      await settle();
      useToolPrefs.getState().set({ glitterDir: pick as 0 });
      await blowGlitter();
      const l = glitterLayers()[0];
      if (l.kind !== 'glitter') throw new Error('kind');
      expect(l.actions[1], `pick ${pick}`).toMatchObject({ k: 'blow', dirDeg: stored, skill: 0 });
      expect(st().ui.status).toBe(stored !== pick ? GLITTER_TEXT.daycareSideways : blownTo(stored as 0));
    }
  });

  it('other levels blow every direction as picked, God-like included', async () => {
    for (const skill of [0.25, 0.5, 0.75, 1]) {
      freshCard();
      st().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = skill), { label: 'Default skill', noHistory: true });
      await pourGlitter({ path: [[10, 25], [60, 25]] });
      await settle();
      useToolPrefs.getState().set({ glitterDir: 225 });
      await blowGlitter();
      const l = glitterLayers()[0];
      if (l.kind !== 'glitter') throw new Error('kind');
      expect(l.actions[1], `skill ${skill}`).toMatchObject({ dirDeg: 225, skill });
    }
  });

  it('with no glitter on the card it says so and leaves no step', async () => {
    freshCard();
    const n = st().past.length;
    expect(await blowGlitter()).toBe('nothing');
    expect(st().ui.status).toBe(GLITTER_TEXT.noGlitter);
    expect(st().past.length).toBe(n);
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('with nothing loose it says "Nothing loose to blow." and leaves no step', async () => {
    freshCard();
    useToolPrefs.getState().set({ glitterAmount: 0.6 });
    // a pour far from the glue leaves loose flakes; a few blows leave none (the stub keeps a share, then rounds to none)
    await pourGlitter({ path: [[100, 140], [100, 141]], amount: 0.6 });
    await settle();
    for (let i = 0; i < 12; i++) {
      await blowGlitter();
      await settle();
    }
    const n = st().past.length;
    expect(await blowGlitter()).toBe('nothing');
    expect(st().ui.status).toBe(GLITTER_TEXT.nothingLoose);
    expect(st().past.length).toBe(n);
  });

  it('a blow works on every glitter layer in ONE step', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    st().addLayer(createGlueLayer(st().project)); // covers the first glitter layer's place at the top
    await pourGlitter({ path: [[10, 35], [60, 35]] });
    await settle();
    expect(glitterLayers()).toHaveLength(2);
    const n = st().past.length;
    await blowGlitter();
    expect(st().past.length).toBe(n + 1);
    for (const l of glitterLayers()) expect(l.kind === 'glitter' && l.actions.at(-1)?.k).toBe('blow');
  });

  it('a hidden or locked glitter layer is not blown', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    const l = glitterLayers()[0];
    expect(blowableLayers(st().project)).toHaveLength(1);
    st().updateLayer(l.id, (d) => void (d.locked = true));
    expect(blowableLayers(st().project)).toHaveLength(0);
    // the glitter is there but cannot change now: the line says what to do (not "there is no glitter")
    const n = st().past.length;
    expect(await blowGlitter()).toBe('nothing');
    expect(st().ui.status).toBe(GLITTER_TEXT.glitterAside);
    expect(st().past.length).toBe(n);
  });

  it('a blow whose layer changed while it ran is dropped', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    await settle();
    const n = st().past.length;
    setGlitterEnv({
      whenIdle: async () => {
        st().undo(); // the pour is undone while the blow is working
      },
    });
    expect(await blowGlitter()).toBe('cancelled');
    expect(st().ui.status).toBe(GLITTER_TEXT.changedBlow);
    expect(st().past.length).toBe(n - 1);
  });
});

describe('remove', () => {
  it('takes the layer and its deposit record off in one step "Remove glitter", and undo brings them back', async () => {
    freshCard();
    await pourGlitter({ path: [[10, 25], [60, 25]] });
    const l = glitterLayers()[0];
    if (l.kind !== 'glitter') throw new Error('kind');
    const n = st().past.length;
    expect(removeGlitter(l.id)).toBe(true);
    expect(st().past.length).toBe(n + 1);
    expect(labels().at(-1)).toBe('Remove glitter');
    expect(glitterLayers()).toHaveLength(0);
    expect(st().project.assets[l.depositId!]).toBeUndefined();
    expect(st().selection).toEqual([]);
    st().undo();
    expect(glitterLayers()).toHaveLength(1);
    expect(st().project.assets[l.depositId!]).toBeDefined();
    expect(removeGlitter('nope')).toBe(false);
  });
});
