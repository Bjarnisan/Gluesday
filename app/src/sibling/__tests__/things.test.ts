/** Where it puts things, that they are Daycare's, and that taking them off leaves yours (its glitter included). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {} } }));

import { pourGlitter, pourTarget, setGlitterEnv } from '../../glitter/actions';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { recordDesk } from '../../desk/record';
import { cloneLayer } from '../../ui/panels/layerOps';
import { normalizeProject } from '../../project/zip';
import { getStyle } from '../../model/styles';
import { mat3Identity } from '../../render/glkit';
import { useStore } from '../../state/store';
import { siblingPieces, takeOffSibling } from '../choice';
import { findSpot, takenBoxes } from '../places';
import { sun } from '../things';
import type { AssetMeta } from '../../model/types';

const st = () => useStore.getState();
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
  st().setProject(createProject(), { resetHistory: true });
});
afterEach(() => setGlitterEnv(null));

const itsPour = () =>
  pourGlitter({
    path: [[20, 80], [35, 80]],
    own: {
      ink: 'purple',
      amount: 1,
      size: 'chunky',
      wanted: () => true,
      add: (d, l) => {
        l.sibling = 1;
        d.layers.push(l as never);
      },
      added: () => {},
    },
  });

describe('little sibling: glitter of its own', () => {
  it('never goes into your glitter, yours never into its, and taking its off leaves yours as it was', async () => {
    expect(await pourGlitter({ path: [[60, 25], [90, 25]] })).toBe('done');
    const yours = st().project.layers[0];
    const picked = st().selection;
    expect(await itsPour()).toBe('done');
    expect(st().project.layers).toHaveLength(2);
    expect(st().project.layers[0]).toBe(yours);
    expect(st().selection).toEqual(picked);
    expect(pourTarget(st().project)).toBeNull();
    expect(await pourGlitter({ path: [[60, 40], [90, 40]] })).toBe('done');
    expect(st().project.layers).toHaveLength(3);
    const before = st().project.layers.filter((l) => !l.sibling);
    expect(takeOffSibling()).toBe(1);
    expect(st().project.layers).toEqual(before);
    for (const l of before) if (l.kind === 'glitter') expect(st().project.assets[l.depositId!]).toBeTruthy();
    st().undo();
    expect(siblingPieces(st().project)).toHaveLength(1);
  });

  it('a pour that is no longer wanted adds nothing', async () => {
    const n = st().past.length;
    const r = await pourGlitter({ path: [[20, 80], [35, 80]], own: { ink: 'purple', amount: 1, size: 'chunky', wanted: () => false, add: () => {}, added: () => {} } });
    expect(r).toBe('cancelled');
    expect(st().past.length).toBe(n);
  });
});

describe('little sibling: its pieces', () => {
  it('leave nothing on your desk, while a piece of yours still leaves its offcuts', () => {
    const before = createProject();
    const its = sun(before, () => 0.5).layer;
    const after = { ...before, layers: [its] };
    expect(recordDesk(before, after).project.desk).toBeUndefined();
    const yours = createShapeLayer(before, 'star');
    expect(recordDesk(before, { ...before, layers: [yours] }).project.desk?.events.map((e) => e.k)).toContain('cut');
  });

  it('a copy you make of one is yours: taking its things off leaves the copy', () => {
    st().updateProject((d) => void d.layers.push(sun(d as never, () => 0.5).layer as never), { label: 'add' });
    const its = st().project.layers[0];
    for (const mode of ['imperfect', 'exact'] as const) {
      const copy = cloneLayer(st().project, its, 4, mode);
      expect(copy.sibling).toBeUndefined();
      st().updateProject((d) => void d.layers.push(structuredClone(copy) as never), { label: 'Duplicate' });
    }
    expect(takeOffSibling()).toBe(1);
    expect(st().project.layers).toHaveLength(2);
    expect(st().project.layers.some((l) => l.id === its.id)).toBe(false);
  });

  it('stay marked through saving and opening; a mark that is not version 1 is dropped', () => {
    const p = createProject();
    const a = sun(p, () => 0.5).layer;
    const b = { ...sun(p, () => 0.2).layer, sibling: 7 as never };
    p.layers.push(a, b);
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.layers.map((l) => l.sibling)).toEqual([1, undefined]);
  });

  it('are cut like Daycare whatever the card is set to', () => {
    const p = createProject();
    p.pieceDefaults = { ...p.pieceDefaults, skill: 1 } as never;
    const { layer } = sun(p, () => 0.5);
    const look = resolveLook(p, layer, getStyle(p.styleId));
    expect(look.cut.skill).toBe(0);
    expect(look.paper.type).toBe('construction');
    expect(layer.sibling).toBe(1);
  });

  it('are put only where there is room: not on your things, none at all over a picture used as the paper', () => {
    const p = createProject();
    const photoBox = { x0: 0, y0: 0, x1: p.canvas.widthPx * 0.5, y1: p.canvas.heightPx };
    const piece = createShapeLayer(p, 'circle');
    p.layers.push(piece);
    const taken = takenBoxes(p, () => photoBox)!;
    const at = findSpot({ w: p.canvas.widthPx, h: p.canvas.heightPx }, taken, 100, 100, [0, 0], 10)!;
    expect(at[0] - 50).toBeGreaterThan(photoBox.x1);
    expect(findSpot({ w: p.canvas.widthPx, h: p.canvas.heightPx }, [{ x0: 0, y0: 0, x1: p.canvas.widthPx, y1: p.canvas.heightPx }], 100, 100, [0, 0], 10)).toBeNull();
    expect(takenBoxes(p, () => null)).toBeNull();
    p.background = { ...p.background, imageAssetId: 'x' };
    expect(takenBoxes(p, () => photoBox)).toBeNull();
  });
});
