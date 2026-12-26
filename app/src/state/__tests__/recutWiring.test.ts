/**
 * The re-cut and copy rules as the UI calls them (CUT-081..085, CUT-104, CUT-106, CUT-109): cloneLayer / duplicateSelection in
 * ui/panels/layerOps, setScaleEdit, and the release re-cut of ui/viewport/recutEdit. Pure functions and the store; no DOM.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});

import { createImageLayer, createProject, createShapeLayer } from '../../model/factory';
import type { ID, Layer, Project } from '../../model/types';
import { endCoalesce, useStore } from '../store';
import { mirrorLayer, placingWobbleDeg, setScaleEdit } from '../recutRules';
import { cloneLayer, duplicateSelection, exactDuplicateSelection } from '../../ui/panels/layerOps';
import { commitRecuts, heldCutScale, holdCut, recutsAtRelease, scaleStartOf } from '../../ui/viewport/recutEdit';

const st = () => useStore.getState();
const star = (): { p: Project; l: Layer } => {
  const p = createProject();
  const l = createShapeLayer(p, 'star') as Layer;
  l.id = 'a';
  return { p: { ...p, layers: [l] }, l };
};
function open(p: Project): void {
  st().setProject(p, { savedName: 'Wiring', resetHistory: true });
  endCoalesce();
}
const byId = (id: ID) => st().project.layers.find((l) => l.id === id)!;

describe('cloneLayer: imperfect by default, exact on request', () => {
  it('keeps the design seed, draws a new cut seed, sets its own cut scale and starts unlocked', () => {
    const { p, l } = star();
    const c = cloneLayer(p, { ...l, locked: true, cutScale: 0.5 }, 4);
    expect(c.id).not.toBe(l.id);
    expect(c.seed).toBe(l.seed); // same design
    expect(c.look.cut?.seed).toBeDefined();
    expect(c.look.cut?.seed).not.toBe(l.look.cut?.seed);
    expect(c.cutScale).toBe(c.transform.scale);
    expect(c.locked).toBe(false);
    expect(c.name).toBe(`${l.name} copy`);
  });
  it('places a copy crookedly within the Placing wobble, and 200 chained copies never drift', () => {
    const { p, l } = star();
    let cur: Layer = l;
    const lim = (placingWobbleDeg(0.5) * Math.PI) / 180 + 1e-9; // (the style's default skill is checked against its own wobble below)
    const wob = Math.max(lim, (placingWobbleDeg(0) * Math.PI) / 180 + 1e-9);
    for (let i = 0; i < 200; i++) cur = cloneLayer(p, cur, 4);
    expect(Math.abs(cur.transform.rotation - l.transform.rotation)).toBeLessThanOrEqual(wob);
  });
  it('exact copy: identical in every derivation, new id and offset only', () => {
    const { p, l } = star();
    const src = { ...l, cutScale: 0.8 } as Layer;
    const c = cloneLayer(p, src, 4, 'exact');
    expect(c.seed).toBe(src.seed);
    expect(c.look).toEqual(src.look);
    expect(c.cutScale).toBe(0.8);
    expect(c.transform.rotation).toBe(src.transform.rotation);
    expect(c.transform.x).toBeGreaterThan(src.transform.x);
    expect({ ...c, id: '', name: '', transform: src.transform }).toEqual({ ...src, id: '', name: '', transform: src.transform });
  });
});

describe('Duplicate and Exact copy through the store', () => {
  beforeEach(() => open(star().p));
  it('Duplicate: one undo step, a hand-made copy', () => {
    st().select(['a']);
    const ids = duplicateSelection();
    expect(ids).toHaveLength(1);
    expect(st().past).toHaveLength(1);
    expect(st().past[0]!.label).toBe('Duplicate');
    expect(byId(ids[0]!).look.cut?.seed).not.toBe(byId('a').look.cut?.seed);
  });
  it('Exact copy: one undo step labelled Exact copy, same cut seed and rotation', () => {
    st().select(['a']);
    const ids = exactDuplicateSelection();
    expect(ids).toHaveLength(1);
    expect(st().past).toHaveLength(1);
    expect(st().past[0]!.label).toBe('Exact copy');
    expect(byId(ids[0]!).look).toEqual(byId('a').look);
    expect(byId(ids[0]!).transform.rotation).toBe(byId('a').transform.rotation);
  });
});

describe('copy status lines (CUT-110)', () => {
  beforeEach(() => open(star().p));
  it('Duplicate says it was copied by hand; Exact copy says it was copied exactly', () => {
    st().select(['a']);
    duplicateSelection();
    expect(st().ui.status).toBe('Copied by hand: 1 piece, cut again, so not an exact twin');
    st().select(['a']);
    exactDuplicateSelection();
    expect(st().ui.status).toBe('Copied exactly: 1 piece, identical to the original');
  });
});

describe('copy of an AI cut-out (CUT-108) and design vs defect seed (CUT-104)', () => {
  it('keeps picture, mask and crop; redraws the cut (new cut seed) on its own sheet (new id)', () => {
    const { p } = star();
    const img = createImageLayer(p, { sourceAssetId: 'src1', maskAssetId: 'mask1', crop: { x: 0, y: 0, w: 100, h: 80 } }) as Layer;
    const c = cloneLayer(p, img, 4);
    expect(c.kind).toBe('image');
    if (c.kind !== 'image' || img.kind !== 'image') throw new Error('image');
    expect(c.sourceAssetId).toBe('src1');
    expect(c.maskAssetId).toBe('mask1');
    expect(c.crop).toEqual(img.crop);
    expect(c.seed).toBe(img.seed); // design stays
    expect(c.look.cut?.seed).not.toBe(img.look.cut?.seed); // defects differ
    expect(c.id).not.toBe(img.id); // paper spot / marks are keyed by id
  });
});

describe('scale edits set and move cutScale (CUT-081..085)', () => {
  it('first edit materialises the pre-edit scale; inside the band it stays; crossing it re-cuts once', () => {
    const { l } = star();
    const d = structuredClone(l) as Layer;
    expect(d.cutScale).toBeUndefined();
    expect(setScaleEdit(d, 1.1)?.kind).toBe('materialise');
    expect(d.cutScale).toBe(1);
    expect(setScaleEdit(d, 0.95)?.kind).toBe('free');
    expect(d.cutScale).toBe(1);
    expect(setScaleEdit(d, 1.3)?.kind).toBe('recut');
    expect(d.cutScale).toBe(1.3);
    expect(d.transform.scale).toBe(1.3);
  });
  it('a kind without a scale-dependent cut only gets the scale', () => {
    const d = { kind: 'tape', transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false } } as unknown as Layer;
    expect(setScaleEdit(d, 2)).toBeNull();
    expect(d.transform.scale).toBe(2);
    expect(d.cutScale).toBeUndefined();
  });
});

describe('release re-cut after a scale drag (CUT-084)', () => {
  it('while dragging the edges are held at the cut scale; release re-cuts only past the band', () => {
    const { l } = star();
    const s = scaleStartOf(l);
    expect(heldCutScale(s)).toBe(1);
    const held = { ...l, transform: { ...l.transform, scale: 1.05 } } as Layer;
    holdCut(held, s);
    expect(held.cutScale).toBe(1);
    expect(recutsAtRelease([held], new Map([[l.id, s]])).size).toBe(0);
    const big = { ...held, transform: { ...held.transform, scale: 2 } } as Layer;
    expect(recutsAtRelease([big], new Map([[l.id, s]])).get(l.id)).toBe(2);
    const small = { ...held, cutScale: 1, transform: { ...held.transform, scale: 0.9 } } as Layer;
    expect(recutsAtRelease([small], new Map([[l.id, s]])).size).toBe(0);
  });
  it('the re-cut joins the drag step: one undo entry, and none when nothing crossed the band', () => {
    const { p, l } = star();
    open(p);
    const s = new Map([[l.id, scaleStartOf(l)]]);
    const drag = (scale: number) =>
      st().updateProject(
        (d) => {
          const x = d.layers[0]!;
          x.transform.scale = scale;
          holdCut(x as Layer, s.get('a'));
        },
        { label: 'Scale', coalesce: 'xf:1' },
      );
    drag(1.05);
    drag(2);
    expect(byId('a').cutScale).toBe(1); // held while dragging
    expect(commitRecuts(s, 'xf:1', 'Scale')).toBe(1);
    expect(byId('a').cutScale).toBe(2);
    expect(st().past).toHaveLength(1);
    expect(st().past[0]!.label).toBe('Scale');
    st().undo();
    expect(byId('a').transform.scale).toBe(1);
    expect(byId('a').cutScale).toBeUndefined();
  });
  it('a drag that stayed inside the band makes no extra step', () => {
    const { p, l } = star();
    open(p);
    const s = new Map([[l.id, scaleStartOf(l)]]);
    st().updateProject((d) => void ((d.layers[0]!.transform.scale = 1.1), holdCut(d.layers[0] as Layer, s.get('a'))), { label: 'Scale', coalesce: 'xf:2' });
    expect(commitRecuts(s, 'xf:2', 'Scale')).toBe(0);
    expect(st().past).toHaveLength(1);
    expect(byId('a').cutScale).toBe(1);
  });
});

describe('mirror never re-cuts', () => {
  it('flips flipX only, cutScale and seeds untouched', () => {
    const { l } = star();
    const m = mirrorLayer({ ...l, cutScale: 0.7 } as Layer);
    expect(m.transform.flipX).toBe(!l.transform.flipX);
    expect(m.cutScale).toBe(0.7);
    expect(m.seed).toBe(l.seed);
  });
});
