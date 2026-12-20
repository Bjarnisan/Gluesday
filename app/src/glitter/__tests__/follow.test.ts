/**
 * Glitter follows the glue it was poured on (owner answer glitter-follow-pieces; glitter/follow.ts): the glitter layer's
 * `follow.m` is carried along with its glue by every project edit (group turn, move, scale, mirror), undo restores it, a
 * pour or blow bakes the deposit through it, and a file round trip keeps it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {} } }));

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createGlueLayer, createProject } from '../../model/factory';
import type { AssetMeta, GlitterLayer, GlueLayer, Project } from '../../model/types';
import { blowGlitter, pourGlitter, setGlitterEnv } from '../actions';
import { createGlitterLayer, normalizeGlitterLayer } from '../model';
import { addLattice, decodeDeposit, emptyDeposit, encodeDeposit } from '../deposit/format';
import { affApply, bakeBytes, bakeDeposit, followGlitter, glueAffine, glueDelta, glueTouched, IDENTITY, type Affine } from '../follow';
import { mat3Identity, mat3Mul, mat3Rotate, mat3Scale, mat3Translate } from '../../render/glkit';
import { turnPicked } from '../../state/groupTurn';
import { flipPicked } from '../../state/groupOps';
import { applyGroup } from '../../model/groupsOps';

const st = () => useStore.getState();
const glue = (id = 'gl'): GlueLayer => ({ ...createGlueLayer(createProject()), id, glue: 'pva', strokes: [{ points: [[100, 200], [500, 200]], widthMm: 8 }] });
const glit = (follow?: GlitterLayer['follow']): GlitterLayer => ({ ...createGlitterLayer(createProject()), id: 'glit', depositId: null, follow });
const layerOf = <T,>(id: string) => st().project.layers.find((l) => l.id === id) as unknown as T;
const followOf = () => layerOf<GlitterLayer>('glit').follow!;

/** A card with one glue layer, a glitter layer anchored to it, and optionally a second glue layer. */
function open(opts: { second?: boolean; group?: boolean } = {}): void {
  const p = createProject();
  const g = glue('gl');
  g.transform = { x: 40, y: 30, rotation: 0.2, scale: 1.5, flipX: false };
  p.layers.push(g);
  if (opts.second) p.layers.push({ ...glue('gl2'), transform: { x: 300, y: 300, rotation: 0, scale: 1, flipX: false } });
  p.layers.push(glit({ glue: opts.second ? ['gl', 'gl2'] : ['gl'], m: [1, 0, 0, 1, 0, 0] }));
  if (opts.group) {
    const ids = p.layers.filter((l) => l.kind !== 'glitter').map((l) => l.id);
    const proj = p as unknown as Project;
    st().setProject(proj);
    st().updateProject((d) => void applyGroup(d as never, ids, 'G1'));
    st().setUi({ status: 'Ready' });
    return;
  }
  st().setProject(p);
}

/** Where the glue's first stroke point is on the card, now. */
const cardPoint = (id = 'gl'): [number, number] => {
  const l = layerOf<GlueLayer>(id);
  return affApply(glueAffine(l), l.strokes[0].points[0][0], l.strokes[0].points[0][1]);
};
const near = (a: readonly number[], b: readonly number[], d = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d));

describe('glueAffine', () => {
  it('is the layer matrix of the engine (translate, rotate, scale)', () => {
    const l = glue();
    const m = mat3Mul(mat3Mul(mat3Translate(40, 30), mat3Rotate(0.2)), mat3Scale(1.5, 1.5));
    near(glueAffine({ transform: { x: 40, y: 30, rotation: 0.2, scale: 1.5, flipX: false } }), [m[0], m[1], m[3], m[4], m[6], m[7]], 5);
    expect(l.id).toBe('gl');
  });
});

describe('the glitter layer follows its glue through the store', () => {
  beforeEach(() => open());

  it('a move of the glue moves the glitter by the same amount', () => {
    const before = cardPoint();
    st().updateLayer('gl', (l) => void (l.transform.x += 25), { label: 'Move' });
    expect(followOf().m.slice(4)).toEqual([25, 0]);
    near(affApply(followOf().m, ...before), cardPoint());
  });

  it('scaling and turning the glue carries the glitter exactly (any point of the old paint lands on the new paint)', () => {
    const p0 = [[120, 80], [500, 400]] as const;
    const mapped0 = p0.map(([x, y]) => affApply(glueAffine(layerOf<GlueLayer>('gl')), x, y));
    st().updateLayer('gl', (l) => {
      l.transform.scale = 2.25;
      l.transform.rotation = 1.1;
      l.transform.x = 77;
    });
    const mapped1 = p0.map(([x, y]) => affApply(glueAffine(layerOf<GlueLayer>('gl')), x, y));
    mapped0.forEach((q, i) => near(affApply(followOf().m, q[0], q[1]), mapped1[i], 5));
  });

  it('two edits compose; the way back is the identity again', () => {
    st().updateLayer('gl', (l) => void (l.transform.x += 25));
    st().updateLayer('gl', (l) => void (l.transform.x -= 25));
    near(followOf().m, IDENTITY, 9);
  });

  it('a group turn of the glue (state/groupTurn) carries the glitter, and one undo restores both', () => {
    open({ group: true });
    st().select(['gl']);
    const before = cardPoint();
    const steps = st().past.length;
    expect(turnPicked(Math.PI / 6, [200, 100]).changed).toBe(true);
    expect(st().past.length).toBe(steps + 1);
    near(affApply(followOf().m, ...before), cardPoint(), 5);
    expect(followOf().m[0]).toBeCloseTo(Math.cos(Math.PI / 6), 6);
    st().undo();
    expect(followOf().m).toEqual([1, 0, 0, 1, 0, 0]);
    near(cardPoint(), before, 9);
    st().redo();
    near(affApply(followOf().m, ...before), cardPoint(), 5);
  });

  it('a mirror of the glue (strokes negated) carries the glitter to the mirrored paint', () => {
    open({ group: true });
    st().select(['gl']);
    const before = cardPoint();
    expect(flipPicked(150)).toBeDefined();
    const after = cardPoint();
    expect(after[0]).not.toBeCloseTo(before[0], 3);
    near(affApply(followOf().m, ...before), after, 5);
    expect(followOf().m[0] * followOf().m[3] - followOf().m[1] * followOf().m[2]).toBeLessThan(0); // a reflection
  });

  it('painting or erasing a stroke does not move the glitter', () => {
    st().updateLayer('gl', (l) => void (l.kind === 'glue' && l.strokes.push({ points: [[5, 5], [9, 9]], widthMm: 4 })));
    expect(followOf().m).toEqual([1, 0, 0, 1, 0, 0]);
    st().updateLayer('gl', (l) => void (l.kind === 'glue' && (l.strokes = [])));
    expect(followOf().m).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('a glitter layer with no follow is left alone, and so is the same project', () => {
    const p = createProject();
    p.layers.push(glue(), { ...glit(), follow: undefined });
    expect(followGlitter(p, p)).toBe(p);
    const q = { ...p, layers: p.layers.map((l) => (l.kind === 'glue' ? { ...l, transform: { ...l.transform, x: 5 } } : l)) } as Project;
    expect(followGlitter(p, q)).toBe(q);
  });
});

describe('glitter on two glue layers', () => {
  beforeEach(() => open({ second: true }));

  it('moves when both moved the same way in one edit', () => {
    st().updateProject((d) => {
      for (const l of d.layers) if (l.kind === 'glue') l.transform.x += 10;
    });
    // (the two glues have different matrices, but the same shift: the same map)
    expect(followOf().m.slice(4)).toEqual([10, 0]);
    const a = glueDelta(layerOf<GlueLayer>('gl'), layerOf<GlueLayer>('gl'));
    expect(a).toEqual(IDENTITY);
  });

  it('stays put when only one of them moved (open decision: no guess)', () => {
    st().updateLayer('gl2', (l) => void (l.transform.x += 60));
    expect(followOf().m).toEqual([1, 0, 0, 1, 0, 0]);
  });
});

describe('bakeDeposit', () => {
  const flakeAt = (x: number, y: number, pitch = 0.2) => {
    const d = emptyDeposit(10, 10);
    const lat = addLattice(d, 'gold', 'gold', pitch);
    lat.data[Math.floor(y / pitch) * lat.w + Math.floor(x / pitch)] = 1;
    return d;
  };
  const slots = (d: ReturnType<typeof flakeAt>) => {
    const lat = d.lattices[0];
    const out: [number, number][] = [];
    lat.data.forEach((v, i) => v && out.push([(i % lat.w) * lat.pitchMm, Math.floor(i / lat.w) * lat.pitchMm]));
    return out;
  };

  it('the identity gives the same bytes back', () => {
    const d = flakeAt(3.01, 4.01);
    expect(bakeBytes(encodeDeposit(d), IDENTITY, 25.4)).toEqual(encodeDeposit(d));
  });

  it('a move carries the flake, a turn about a point too, and the result is deterministic', () => {
    const d = flakeAt(3.01, 4.01);
    const moved = bakeDeposit(d, [1, 0, 0, 1, 2, 1], 25.4); // 1 px = 1 mm
    const s = slots(moved)[0];
    expect(s[0]).toBeCloseTo(5, 0);
    expect(s[1]).toBeCloseTo(5, 0);
    const c = Math.cos(Math.PI / 2);
    const sn = Math.sin(Math.PI / 2);
    const turned: Affine = [c, sn, -sn, c, 10, 0]; // a quarter turn clockwise, then right by 10
    const t = slots(bakeDeposit(d, turned, 25.4))[0];
    const [ex, ey] = affApply(turned, 3.1, 4.1);
    expect(t[0]).toBeCloseTo(ex, 0);
    expect(t[1]).toBeCloseTo(ey, 0);
    expect(encodeDeposit(bakeDeposit(d, turned, 25.4))).toEqual(encodeDeposit(bakeDeposit(d, turned, 25.4)));
  });

  it('flakes moved off the card are counted as gone', () => {
    const moved = bakeDeposit(flakeAt(9.5, 5), [1, 0, 0, 1, 5, 0], 25.4);
    expect(slots(moved)).toEqual([]);
    expect(moved.offCard).toBe(1);
    expect(decodeDeposit(encodeDeposit(moved)).offCard).toBe(1);
  });
});

describe('pour, blow and the file', () => {
  const blobs = new Map<string, Uint8Array>();
  beforeEach(() => {
    blobs.clear();
    setGlitterEnv({
      whenIdle: async () => {},
      latest: () => undefined,
      matrix: () => mat3Identity(),
      register: (meta: AssetMeta, blob: Blob) => void blob.arrayBuffer().then((b) => blobs.set(meta.id, new Uint8Array(b))),
      bytesOf: async (id) => blobs.get(id) ?? null,
    });
    const p = createProject();
    p.layers.push(glue());
    st().setProject(p);
    useToolPrefs.getState().set({ glitterBusy: null, glitterInk: 'gold', glitterSize: 'fine', glitterAmount: 2, glitterStreamMm: 10, glitterStrength: 'normal', glitterDir: 0 });
  });
  afterEach(() => setGlitterEnv(null));
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 5));
  };

  it('a pour records which glue it landed on; a move follows; the next pour bakes and resets', async () => {
    expect(await pourGlitter({ path: null })).toBe('done');
    await settle();
    let l = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.v).toBe(2);
    expect(l.follow).toEqual({ glue: ['gl'], m: [1, 0, 0, 1, 0, 0] });
    st().updateLayer('gl', (g) => void (g.transform.x += 40));
    l = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.follow!.m[4]).toBe(40);
    const old = l.depositId!;
    expect(await pourGlitter({ path: null })).toBe('done');
    await settle();
    l = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.depositId).not.toBe(old);
    expect(l.follow).toEqual({ glue: ['gl'], m: [1, 0, 0, 1, 0, 0] });
  });

  it('a pour dragged far from the glue is not anchored to it', async () => {
    expect(await pourGlitter({ path: [[90, 90], [100, 90]] })).toBe('done');
    const l = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.follow).toBeUndefined();
  });

  it('a blow bakes the moved glitter and resets the map; one undo step undoes the blow only', async () => {
    await pourGlitter({ path: null });
    await settle();
    st().updateLayer('gl', (g) => void (g.transform.y += 20));
    const steps = st().past.length;
    expect(await blowGlitter()).toBe('done');
    expect(st().past.length).toBe(steps + 1);
    const l = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.follow).toEqual({ glue: ['gl'], m: [1, 0, 0, 1, 0, 0] });
    st().undo();
    const u = st().project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(u.follow!.m[5]).toBe(20);
  });

  it('glueTouched: all glue for a pour over everything, near-the-path glue for a drag', () => {
    const p = createProject();
    p.layers.push(glue('g1'));
    const scene = { widthMm: 100, heightMm: 100, pieces: [], glue: [{ order: 0, grab: 0.9, strokes: [{ points: [[10, 20], [60, 20]] as [number, number][], widthMm: 6 }] }] };
    expect(glueTouched(scene as never, p, null, 10)).toEqual(['g1']);
    expect(glueTouched(scene as never, p, [[30, 24]], 10)).toEqual(['g1']);
    expect(glueTouched(scene as never, p, [[30, 60]], 10)).toEqual([]);
  });

  it('the layer file keeps follow; a v1 layer reads as following nothing; a damaged map is dropped', () => {
    const base = { ...glit({ glue: ['gl'], m: [1, 0, 0, 1, 7, 9] }), depositId: 'gd0123456789abcdef', inks: ['gold'] };
    const assets = { gd0123456789abcdef: { id: 'gd0123456789abcdef', kind: 'glitter', name: 'g', mime: 'x', width: 0, height: 0, createdAt: 1 } } as never;
    const ok = normalizeGlitterLayer(JSON.parse(JSON.stringify(base)), assets);
    expect(ok.v).toBe(2);
    expect(ok.follow).toEqual({ glue: ['gl'], m: [1, 0, 0, 1, 7, 9] });
    const v1 = JSON.parse(JSON.stringify({ ...base, v: 1 }));
    delete v1.follow;
    expect(normalizeGlitterLayer(v1, assets).follow).toBeUndefined();
    expect(normalizeGlitterLayer({ ...base, follow: { glue: ['gl'], m: [0, 0, 0, 0, 1, 1] } }, assets).follow).toBeUndefined();
    expect(normalizeGlitterLayer({ ...base, follow: { glue: ['gl'], m: [1, 0, 0, 1, NaN, 1] } }, assets).follow).toBeUndefined();
    expect(normalizeGlitterLayer({ ...base, follow: { glue: [], m: [1, 0, 0, 1, 0, 0] } }, assets).follow).toBeUndefined();
  });
});
