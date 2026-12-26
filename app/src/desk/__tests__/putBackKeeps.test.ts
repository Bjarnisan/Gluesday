/**
 * For keeps, a thrown-away piece put back (DOC-177, desk/mend.ts): a ripped one is short of what stayed on the card, a torn
 * one is laid together with a seam, a peeled one has a soft crease, each as straight as the hand can. Dry fit and Stuck
 * down are as before.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { keptPieces } from '../../build/keptPiece';
import type { BuiltPiece } from '../../build/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { normalizeFromDesk } from '../../model/fromDesk';
import { resolveLook } from '../../model/look';
import { getPaperType } from '../../model/papers';
import type { Project, ShapeLayer } from '../../model/types';
import { tearOf } from '../../fx/tear';
import { packProject, unpackProject } from '../../project/zip';
import { withPeels } from '../../state/peel';
import { useStore } from '../../state/store';
import { putBackScrap } from '../putBack';
import { recordDesk } from '../record';
import { deskScene } from '../scene';

type Kind = 'rip' | 'half' | 'whole';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A card (For keeps) with one glued piece that has just been thrown away, torn as `kind` says. */
function thrown(kind: Kind, from = 0): { before: Project; after: Project; piece: ShapeLayer } {
  for (let i = from; i < from + 600; i++) {
    const p = createProject();
    p.id = 'card';
    p.editMode = 'keeps';
    const l = createShapeLayer(p, 'rect');
    l.id = `piece${i}`;
    l.seed = i;
    l.look = { ...l.look, cut: { ...l.look.cut, skill: 0.5 }, paper: { ...l.look.paper, type: 'construction' } };
    p.layers = [l];
    const t = tearOf(p, l, p.updatedAt);
    if (kind === 'rip' ? t?.kind !== 'small' : kind === 'half' ? t?.kind !== 'half' : t) continue;
    const after = recordDesk(p, withPeels(p, { ...p, layers: [] })).project;
    const n = deskScene(after).scraps.filter((s) => s.kind === (kind === 'half' ? 'half' : 'piece')).length;
    if (n !== (kind === 'half' ? 2 : 1)) continue;
    return { before: p, after, piece: l };
  }
  throw new Error(`no ${kind}`);
}

/** Everything of the thrown piece put back by a hand of this skill. */
function back(after: Project, skill: number, mode: Project['editMode'] = 'keeps', how?: 'ball'): Project {
  let d = clone(after);
  d.editMode = mode;
  for (const e of d.desk!.events)
    if (e.k === 'discard') {
      e.src!.look.cut = { ...e.src!.look.cut, skill };
      if (how) e.how = how;
      else if (e.how === 'ball') e.how = 'aside';
    }
  const total = deskScene(d).scraps.filter((s) => s.kind === 'half').length || 1;
  for (;;) {
    d = clone(d); // (a new object each time, as immer makes: the desk scene is kept by the object)
    const s = deskScene(d).scraps.find((x) => x.kind === 'half' || x.kind === 'piece' || x.kind === 'ball');
    if (!s) return d;
    putBackScrap(d, { scrap: s, total, now: 1000 });
  }
}

const mm = (d: Project): number => 25.4 / d.canvas.dpi;
/** How far the parts are from where an exact mend would have them, mm. */
const miss = (d: Project, piece: ShapeLayer): number =>
  d.layers.reduce((a, l) => a + Math.hypot(l.transform.x - piece.transform.x, l.transform.y - piece.transform.y) * mm(d), 0) / d.layers.length;

describe('For keeps: a piece put back', () => {
  it('after a rip: short of strips and spots, and the card keeps the paper that stayed', () => {
    const { after, piece } = thrown('rip');
    const d = back(after, 0.5);
    const f = d.layers[0].fromDesk!;
    expect(f.gone!.length).toBeGreaterThan(0);
    expect(f.skin!.length).toBeGreaterThan(0);
    expect(f.torn!.length).toBeGreaterThan(0);
    const left = d.peels!.slice(after.peels?.length ?? 0);
    expect(left).toHaveLength(f.gone!.length);
    expect(left.every((m) => m.kind === 'fibre-tear' && m.outline)).toBe(true);
    // at the edge of where the piece was
    for (const m of left) expect(Math.hypot(m.x - piece.transform.x * mm(d), m.y - piece.transform.y * mm(d))).toBeLessThan(piece.width * mm(d));
    // the right way up, not as it lay on the desk
    expect(Math.abs(d.layers[0].transform.rotation - piece.transform.rotation)).toBeLessThan(0.05);
  });

  it('a clumsier hand loses more and puts it down worse; a sure one leaves no mark', () => {
    const { after, piece } = thrown('rip');
    const lost = (skill: number) => (back(after, skill).layers[0].fromDesk!.gone ?? []).length;
    expect(lost(0)).toBeGreaterThan(lost(0.75));
    const off = (skill: number) => [0, 100, 200, 300, 400].map((n) => thrown('rip', n)).reduce((a, t) => a + miss(back(t.after, skill), t.piece), 0);
    expect(off(0)).toBeGreaterThan(off(0.5));
    expect(off(0.5)).toBeGreaterThan(off(0.75));
    const god = back(after, 1);
    expect(god.layers[0].fromDesk).toMatchObject({ v: 1 });
    expect(god.layers[0].fromDesk!.gone ?? god.layers[0].fromDesk!.skin ?? god.layers[0].fromDesk!.torn).toBeUndefined();
    expect(god.peels?.length).toBe(after.peels?.length);
    expect(miss(god, piece)).toBeLessThan(1e-6);
  });

  it('torn in two: the parts lie together again with a seam, the closer the better the hand', () => {
    const { after, piece } = thrown('half');
    for (const skill of [0, 0.5, 0.75]) {
      const d = back(after, skill);
      expect(d.layers).toHaveLength(2);
      const [a, b] = d.layers;
      expect(b.fromDesk!.keep).not.toEqual(a.fromDesk!.keep);
      expect(a.fromDesk!.torn!.length).toBeGreaterThan(0);
      expect(b.fromDesk!.torn!.length).toBeGreaterThan(0);
      // the halves of one piece: both near its old place
      expect(miss(d, piece)).toBeLessThan(skill === 0 ? 8 : skill === 0.5 ? 2 : 0.5);
      expect(miss(d, piece)).toBeGreaterThan(0.01);
    }
    const god = back(after, 1);
    expect(miss(god, piece)).toBeLessThan(1e-6);
    expect(god.layers.every((l) => !l.fromDesk!.torn && !l.fromDesk!.gone)).toBe(true);
  });

  /** The next scrap dragged to `to` (card mm), or put back from the menu. */
  const drop = (d: Project, total: number, to?: [number, number]) => {
    const n = clone(d);
    const s = deskScene(n).scraps.find((x) => x.kind === 'half' || x.kind === 'piece')!;
    putBackScrap(n, { scrap: s, total, at: to, now: 1 });
    return { d: n, s, l: n.layers[n.layers.length - 1] };
  };
  const apart = (d: Project, a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * mm(d);

  it('let go away from its old place it stays turned as it lay, with its damage', () => {
    const { after, piece } = thrown('rip');
    // (turned on the desk as no mending would leave it)
    const { d, s, l } = drop(after, 1, [20, 25]);
    expect(Math.abs(l.transform.rotation - s.rot)).toBeLessThan(0.05);
    expect(l.fromDesk!.gone).toBeDefined();
    expect(Math.hypot(l.transform.x * mm(d) - 20, l.transform.y * mm(d) - 25)).toBeLessThan(piece.width * mm(d));
    expect(apart(d, l.transform, piece.transform)).toBeGreaterThan(25);
  });

  it('let go on its old place it is laid back to fit, the right way up', () => {
    const { after, piece } = thrown('rip');
    const here: [number, number] = [piece.transform.x * mm(after) + 8, piece.transform.y * mm(after) - 6];
    const { d, l } = drop(after, 1, here);
    expect(Math.abs(l.transform.rotation - piece.transform.rotation)).toBeLessThan(0.05);
    expect(apart(d, l.transform, piece.transform)).toBeLessThan(5);
    // and from the menu: the same place
    expect(drop(after, 1).l.transform).toEqual(l.transform);
  });

  it('a half: beside its other half it is mended to it, elsewhere it stays as it lay', () => {
    const { after, piece } = thrown('half');
    const first = drop(after, 2, [20, 25]);
    expect(Math.abs(first.l.transform.rotation - first.s.rot)).toBeLessThan(0.05);
    const beside = drop(first.d, 2, [20, 30]);
    expect(Math.abs(beside.l.transform.rotation - first.l.transform.rotation)).toBeLessThan(0.08);
    expect(apart(beside.d, beside.l.transform, first.l.transform)).toBeLessThan(4);
    expect(beside.l.fromDesk!.mend).toEqual(first.l.fromDesk!.mend);
    // far from both: as it lay
    const far = drop(first.d, 2, [100, 120]);
    expect(Math.abs(far.l.transform.rotation - far.s.rot)).toBeLessThan(0.05);
    // the menu: its old place, as on any card
    expect(apart(after, drop(first.d, 2).l.transform, piece.transform)).toBeLessThan(5);
  });

  it('after a careful pull: one soft crease from a middling hand, nothing from a sure one', () => {
    const creased = (skill: number) =>
      [0, 50, 100, 150, 200, 250].map((n) => back(thrown('whole', n).after, skill)).filter((d) => d.layers[0].fromDesk!.crease).length;
    expect(creased(0)).toBe(6);
    expect(creased(0.5)).toBeGreaterThan(1);
    expect(creased(0.75)).toBe(0);
    expect(creased(1)).toBe(0);
  });

  it('after a crumple: the folds, the right way up', () => {
    const { after, piece } = thrown('whole');
    const d = back(after, 0.75, 'keeps', 'ball');
    expect(d.layers[0].fromDesk).toMatchObject({ folds: 2 });
    expect(d.layers[0].fromDesk!.creased).toBeDefined();
    expect(Math.abs(d.layers[0].transform.rotation - piece.transform.rotation)).toBeLessThan(0.02);
  });

  it('leaves Dry fit and Stuck down as they were', () => {
    for (const kind of ['rip', 'half', 'whole'] as const) {
      const { after } = thrown(kind);
      for (const mode of ['stuck', 'dry-fit'] as const) {
        const d = back(after, 0.5, mode);
        for (const l of d.layers) expect(Object.keys(l.fromDesk ?? {}).filter((k) => ['gone', 'skin', 'crease', 'mend'].includes(k))).toEqual([]);
        expect(d.peels).toEqual(after.peels);
      }
    }
  });

  it('comes out the same every time', () => {
    for (const kind of ['rip', 'half', 'whole'] as const) {
      const { after } = thrown(kind);
      const strip = (d: Project) => [d.layers.map((l) => [l.transform, l.fromDesk]), d.peels];
      expect(strip(back(after, 0))).toEqual(strip(back(after, 0)));
    }
  });

  it('keeps the damage through saving and opening', () => {
    for (const kind of ['rip', 'half', 'whole'] as const) {
      const d = back(thrown(kind).after, 0);
      const read = unpackProject(packProject(d, [])).project;
      expect(read.layers.map((l) => l.fromDesk)).toEqual(d.layers.map((l) => l.fromDesk));
      expect(read.layers.map((l) => l.transform)).toEqual(d.layers.map((l) => l.transform));
      expect(read.peels).toEqual(d.peels);
    }
    expect(normalizeFromDesk({ v: 1, gone: [[0, 0, Number.NaN, 1, 2, 2]], crease: [1, 2, 3], mend: { k: 1, x: 'a' } })).toBeUndefined();
    // (what a card saved before this had: read as it was)
    const old = { v: 1, keep: [[0, 0, 10, 0, 10, 10]], torn: [[10, 0, 10, 10]], creased: 7, folds: 2 };
    expect(normalizeFromDesk(old)).toEqual(old);
  });

  describe('in the program', () => {
    beforeEach(() => useStore.getState().setProject(createProject()));
    it('is one step: Undo takes piece and marks away, Redo brings the same ones', () => {
      const { after } = thrown('rip');
      useStore.getState().setProject(clone(after));
      const was = useStore.getState().project;
      const s = deskScene(was).scraps.find((x) => x.kind === 'piece')!;
      useStore.getState().updateProject((d) => void putBackScrap(d as Project, { scrap: s, total: 1, now: 5 }), { label: 'Put back on the card' });
      const now = clone(useStore.getState().project);
      expect(now.layers).toHaveLength(1);
      expect(now.layers[0].fromDesk!.gone).toBeDefined();
      useStore.getState().undo();
      expect(useStore.getState().project.layers).toHaveLength(0);
      expect(useStore.getState().project.peels).toEqual(was.peels);
      expect(useStore.getState().project.desk).toEqual(was.desk);
      useStore.getState().redo();
      expect(useStore.getState().project.layers).toEqual(now.layers);
      expect(useStore.getState().project.peels).toEqual(now.peels);
    });
  });

  /** A 40 mm square of paper as the builder hands it over, 8 px per mm. */
  function square(): BuiltPiece {
    const k = 8, w = 40 * k;
    const fields = new Float32Array(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) fields[4 * (y * w + x)] = Math.min(x, y, w - x, w - y) - 4;
    const p = createProject();
    const look = resolveLook(p, createShapeLayer(p, 'rect'));
    return { key: 'main', x: 0, y: 0, width: w, height: w, pad: 4, albedo: { width: w, height: w, data: new Uint8ClampedArray(w * w * 4).fill(160) }, fields, glue: null, rings: [[[4, 4], [w - 4, 4], [w - 4, w - 4], [4, w - 4]]], version: 'v', paper: getPaperType('construction'), look } as unknown as BuiltPiece;
  }
  const built = (map: object) => keptPieces([square()], { map: { v: 1, ...map }, buildScale: 1, pxPerMm: 8, tag: 't' })[0];

  it('is drawn: a bite out of the edge with a torn rim, bare paper where the face stayed, a crease lit and shaded', () => {
    const gone = built({ gone: [[-8, 80, 30, 100, 24, 200, -8, 220]] });
    const at = (p: BuiltPiece, x: number, y: number, ch: number) => p.fields[4 * (y * p.width + x) + ch];
    expect(at(gone, 8, 150, 0)).toBeLessThan(0); // gone
    expect(at(gone, 100, 150, 0)).toBeGreaterThan(0);
    expect(Array.from({ length: 30 }, (_, i) => at(gone, 14 + i, 150, 1)).some((g) => g < -0.5)).toBe(true); // the pale rim beside it
    expect(at(gone, 300, 150, 1)).toBe(0); // (none along the cut side)
    const skin = built({ skin: [[100, 100, 160, 100, 160, 130, 100, 130]] });
    expect(at(skin, 130, 115, 1) + 24).toBeLessThanOrEqual(0); // bare paper
    expect(at(skin, 130, 115, 0)).toBeGreaterThan(0); // (but not through)
    expect(at(skin, 200, 200, 1)).toBe(0);
    const creased = built({ crease: [40, 40, 280, 280, 0.8] });
    const tones = Array.from({ length: 80 }, (_, i) => creased.albedo.data[4 * (160 * 320 + 120 + i)]);
    expect(Math.max(...tones)).toBeGreaterThan(163);
    expect(Math.min(...tones)).toBeLessThan(155);
    expect(creased.creases!.length).toBeGreaterThan(5);
    expect(creased.albedo.data[4 * (20 * 320 + 300)]).toBe(160); // (one crease, the rest as it was)
  });
});
