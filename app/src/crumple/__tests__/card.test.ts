/** The creases as a part of the card: the edit, undo, the file, the pages, the desk. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startDesk, stopDesk } from '../../desk/session';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { foldCard, pageContent, switchPage, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import { normalizeProject, packProject, referencedAssetIds, unpackProject } from '../../project/zip';
import { creaseRuns } from '../../render/creaseDraw';
import { RENDER_PROGRAMS } from '../../render/Renderer';
import { letGo } from '../../state/letGo';
import { useStore } from '../../state/store';
import { crumpleItems, looseIds, putLooseBack, smoothMore } from '../actions';
import { applyCrumple, creaseMeta, hasLoose, outcomeOf } from '../apply';
import { bakeSheet, paleMm } from '../bake';
import { decodeSheet, encodeSheet, type CreaseSheet } from '../format';
import { creaseHeights } from '../heights';
import type { Fate } from '../loosen';
import { canSmooth, CREASE_MIME, creaseView, normalizeCrease, RELIEF_FLOOR, smoothed, type CardCrease } from '../record';
import { makeSheet } from '../sim';

const st = () => useStore.getState();
const falls: Fate = { is: 'falls', lost: 1 };
const stays: Fate = { is: 'stays', lost: 0 };
const crumple = (fates: [string, Fate][], id = 'cr_1') => {
  const map = new Map(fates);
  letGo(outcomeOf(map).letters, () => st().updateProject((d) => applyCrumple(d as Project, creaseMeta(id, 1), map), { label: 'Crumple the card' }));
};
const sheet = (): CreaseSheet => {
  const s = makeSheet(40, 60, 4, 1);
  const n = s.bend.length / 4;
  return { ...s, z: Float32Array.from({ length: s.mat.length / 2 }, (_, i) => (s.mat[i * 2] + 20) / 10), peak: Float32Array.from({ length: n }, (_, i) => (i % 9 ? 0.1 : 2.4)), rest: Float32Array.from({ length: n }, (_, i) => (i % 9 ? 0 : 0.5)), core: { w: 8, h: 12, data: new Uint8Array(96).fill(1) } };
};

let star = '', heart = '', words = '';
beforeEach(() => {
  stopDesk();
  st().setProject(createProject());
  startDesk({ picked: () => st().selection });
  for (const l of [createShapeLayer(st().project, 'star', '#c03030'), createShapeLayer(st().project, 'heart', '#3030c0'), createTextLayer(st().project, 'HO HO')]) st().addLayer(l);
  [star, heart, words] = st().project.layers.map((l) => l.id);
});
afterEach(() => stopDesk());

describe('crumpling a card', () => {
  it('is one undo step, and undo gives back the very same card', () => {
    const before = st().project, steps = st().past.length;
    crumple([[star, falls], [heart, { is: 'hangs', lost: 0.8, px: 10, py: 10, turn: 0.2, dx: 0.5, dy: 0.5 }], [`${words}#0`, stays], [`${words}#1`, falls]]);
    expect(st().past.length).toBe(steps + 1);
    const c = st().project.crease!;
    // (the mark of creases that throw shadows; a card saved before has none and keeps its look)
    expect(c.lit).toBe(1);
    expect(normalizeCrease({ v: 1, sheets: ['cr_1'] }, () => true, () => null)!.lit).toBeUndefined();
    expect(normalizeCrease(JSON.parse(JSON.stringify(c)), () => true, () => null)!.lit).toBe(1);
    expect(st().project.layers.map((l) => l.id)).toEqual([heart, words]);
    expect(st().project.layers[0].transform.rotation).toBeCloseTo(before.layers[1].transform.rotation + 0.2);
    expect(c.at[heart]).toEqual(before.layers[1].transform); // (its creases go with it)
    expect(c.letters![words].at['1']).toMatchObject({ gone: true });
    expect(st().project.assets.cr_1.kind).toBe('crease');
    st().undo();
    expect(st().project.layers).toEqual(before.layers);
    expect(st().project.crease).toBeUndefined();
    expect(st().project.desk).toEqual(before.desk);
  });
  it('what came off lies on the desk whole, one by one, and goes back with one step', () => {
    const before = st().project;
    crumple([[star, falls], [heart, stays], [`${words}#0`, falls], [`${words}#1`, stays]]);
    const off = st().project.desk!.events.filter((e) => e.k === 'discard');
    expect(off.map((e) => 'of' in e && e.of)).toEqual([star, `${words}#0`]);
    expect(off.every((e) => e.k === 'discard' && e.how === 'aside')).toBe(true);
    expect(st().project.peels ?? []).toHaveLength(0);
    expect(hasLoose(st().project)).toBe(true);
    putLooseBack();
    expect(st().project.layers.map((l) => l.id)).toEqual(before.layers.map((l) => l.id));
    expect(st().project.desk?.events.filter((e) => e.k === 'discard') ?? []).toHaveLength(0);
    expect(hasLoose(st().project)).toBe(false);
    expect(st().project.crease!.sheets).toEqual(['cr_1']); // (the creases stay)
  });
  it('all letters of a word off: the whole word is off; crumpled again and again only the newest sheets are kept', () => {
    crumple([[`${words}#0`, falls], [`${words}#1`, falls]]);
    expect(st().project.layers.some((l) => l.id === words)).toBe(false);
    for (const n of [2, 3, 4]) crumple([], `cr_${n}`);
    expect(st().project.crease!.sheets).toEqual(['cr_2', 'cr_3', 'cr_4']);
    expect(st().project.assets.cr_1).toBeUndefined();
    expect(st().project.crease!.fell).toHaveLength(1);
  });
  it('can be smoothed a little at a time, never quite away', () => {
    crumple([]);
    for (let i = 0; i < 20; i++) smoothMore();
    expect(st().project.crease!.relief).toBe(RELIEF_FLOOR);
    expect(canSmooth(st().project.crease)).toBe(false);
    expect(smoothed(st().project.crease!)).toBeNull();
  });
  it('the menu: one entry on a flat card, more only when there is something to do', () => {
    expect(crumpleItems(st().project).map((i) => i.id)).toEqual(['crumple']);
    crumple([[star, falls]]);
    expect(crumpleItems(st().project).map((i) => i.id)).toEqual(['crumple', 'crumple-smooth', 'crumple-back']);
  });
  it('knows which pieces are only laid on', () => {
    expect(looseIds({ ...st().project, editMode: 'dry-fit' })).toEqual([star, heart, words]);
    st().updateProject((d) => void (d.editMode = 'stuck'), { label: 'x' });
    st().updateLayer(star, (l) => void (l.look.glue = { ...l.look.glue, type: 'none' }), { label: 'x' });
    st().updateLayer(heart, (l) => void (l.look.glue = { ...l.look.glue, type: 'pva' }), { label: 'x' });
    expect(looseIds(st().project)).toContain(star);
    expect(looseIds(st().project)).not.toContain(heart);
    // (a window is a hole, and a secret is behind the card: neither can fall off its front)
    st().updateLayer(star, (l) => void (l.behind = true), { label: 'x' });
    expect(looseIds(st().project)).not.toContain(star);
  });
});

describe('on a card that opens', () => {
  const turn = (page: PageId) => useStore.setState({ project: switchPage(st().project, page) });
  const onFront = () => pageContent(st().project, 'front').layers.map((l) => l.id);
  beforeEach(() => useStore.setState({ project: foldCard(st().project, 'side') }));
  it('what fell off the front goes back on the front, not on the page that is open, in one step', () => {
    crumple([[star, falls]]);
    turn('inside-right');
    const steps = st().past.length;
    putLooseBack();
    expect(st().past.length).toBe(steps + 1);
    expect(st().project.layers).toEqual([]);
    expect(onFront()).toEqual([star, heart, words]);
    expect(hasLoose(st().project)).toBe(false);
    expect(st().ui.status).toBe('The loose pieces are back on the front, glued again.');
  });
  it('also when another page was crumpled since', () => {
    crumple([[star, falls]]);
    turn('inside-right');
    crumple([], 'cr_2');
    putLooseBack();
    expect(st().project.layers).toEqual([]);
    expect(onFront()).toEqual([star, heart, words]);
  });
  it('a page that had nothing left on it is there again with its piece', () => {
    turn('inside-right');
    const bell = createShapeLayer(st().project, 'star', '#30c030');
    st().addLayer(bell);
    crumple([[bell.id, falls]]);
    turn('front');
    expect(st().project.opening!.parked['inside-right']).toBeUndefined();
    putLooseBack();
    expect(pageContent(st().project, 'inside-right').layers.map((l) => l.id)).toEqual([bell.id]);
    expect(st().project.layers.map((l) => l.id)).toEqual([star, heart, words]);
  });
  it('pieces from two pages go back to both, and both are named', () => {
    crumple([[star, falls]]);
    turn('inside-left');
    const bell = createShapeLayer(st().project, 'star', '#30c030');
    st().addLayer(bell);
    crumple([[bell.id, falls]], 'cr_2');
    turn('inside-right');
    putLooseBack();
    expect(onFront()).toEqual([star, heart, words]);
    expect(pageContent(st().project, 'inside-left').layers.map((l) => l.id)).toEqual([bell.id]);
    expect(st().ui.status).toBe('The loose pieces are back on the front and the inside left, glued again.');
  });
  it('on the page that is open: the message as before', () => {
    crumple([[star, falls]]);
    putLooseBack();
    expect(st().ui.status).toBe('Back in place, and glued again.');
  });
});

describe('in the file', () => {
  it('is saved and opened with the sheet, the letters and what fell off', () => {
    crumple([[star, falls], [`${words}#0`, falls], [`${words}#1`, stays]]);
    const p = st().project;
    expect(referencedAssetIds(p).has('cr_1')).toBe(true);
    const bytes = encodeSheet(sheet());
    const up = unpackProject(packProject(p, [{ id: 'cr_1', mime: CREASE_MIME, bytes }]));
    expect(up.warnings).toEqual([]);
    expect(up.project.crease).toEqual(JSON.parse(JSON.stringify(p.crease)));
    expect(up.assets.get('cr_1')!.bytes).toEqual(bytes);
  });
  it('a fallen piece keeps its page; an unknown page is the front', () => {
    const layer = st().project.layers[0];
    const read = (page: unknown) => normalizeCrease({ v: 1, sheets: ['cr_1'], fell: [{ layer, index: 0, page }] }, () => true, (l) => l as typeof layer)!.fell![0].page;
    expect(read('inside-left')).toBe('inside-left');
    for (const bad of ['attic', 5, null, {}]) expect(read(bad)).toBe('front');
    expect(read(undefined)).toBeUndefined(); // (an older file: the page that was crumpled)
  });
  it('a file without the sheet, or with nonsense, opens as a flat card; a card without creases has no key', () => {
    crumple([]);
    const raw = JSON.parse(JSON.stringify(st().project));
    delete raw.assets.cr_1;
    expect(normalizeProject(raw).crease).toBeUndefined();
    for (const bad of [5, 'x', [], { v: 99, sheets: ['cr_1'] }, { v: 1, sheets: 'cr_1' }]) expect(normalizeProject({ ...JSON.parse(JSON.stringify(st().project)), crease: bad }).crease).toBeUndefined();
    expect('crease' in normalizeProject(JSON.parse(JSON.stringify(createProject())))).toBe(false);
  });
  it('the sheet survives the way there and back, and a damaged one is refused', () => {
    const s = sheet(), t = decodeSheet(encodeSheet(s));
    expect(t.tris).toEqual(s.tris);
    expect(t.bend).toEqual(s.bend);
    s.z.forEach((z, i) => expect(Math.abs(t.z[i] - z)).toBeLessThan(0.002));
    s.peak.forEach((v, i) => expect(Math.abs(t.peak[i] - v)).toBeLessThan(0.02));
    expect(t.core).toEqual(s.core);
    const mixed = { ...s, core: { ...s.core, data: Uint8Array.from({ length: 96 }, (_, i) => i % 3) } }, two = encodeSheet(mixed);
    expect(decodeSheet(two).core).toEqual(mixed.core);
    expect(() => decodeSheet(two.slice(0, -3))).toThrow();
    const bytes = encodeSheet(s);
    expect(() => decodeSheet(bytes.slice(0, -3))).toThrow();
    expect(() => decodeSheet(new Uint8Array(100))).toThrow();
  });
  it('bakes to a slope, a height and cracks only where the paper can crack', () => {
    const s = sheet();
    const m = bakeSheet(s, 3);
    expect([m.width, m.height]).toEqual([120, 180]);
    const mid = (90 * 120 + 60) * 4;
    expect(m.data[mid + 2]).toBeGreaterThan(1);
    expect(m.data[mid + 2]).toBeLessThan(3);
    const cracks = (x: typeof m) => { let n = 0; for (let i = 3; i < x.data.length; i += 4) if (x.data[i] < 0) n++; return n; };
    expect(cracks(m)).toBeGreaterThan(0);
    expect(cracks(bakeSheet({ ...s, core: { ...s.core, data: new Uint8Array(96) } }, 3))).toBe(0);
    // paper of one colour all through has a pale line in the very same places, and no crack
    const own = bakeSheet({ ...s, core: { ...s.core, data: new Uint8Array(96).fill(2) } }, 3);
    expect(cracks(own)).toBe(0);
    for (let i = 3; i < m.data.length; i += 4) expect(paleMm(own.data[i])).toBeCloseTo(m.data[i], 4);
  });
});

describe('where the creases are drawn', () => {
  const t = (x: number) => ({ x, y: 0, rotation: 0, scale: 1, flipX: false });
  const at = { a: t(1), b: t(2), c: t(3) };
  it('once over the card and what lay on it; what came later lies on top', () => {
    expect(creaseRuns({}, [])).toEqual([{ after: -1, from: -1 }]);
    expect(creaseRuns(at, [{ id: 'a', transform: t(1) }, { id: 'b', transform: t(2) }, { id: 'new', transform: t(9) }])).toEqual([{ after: 1, from: -1 }]);
  });
  it('a piece that was moved, or lies above a new one, takes its creases along', () => {
    const runs = creaseRuns(at, [{ id: 'a', transform: t(1) }, { id: 'new', transform: t(9) }, { id: 'c', transform: t(3) }, { id: 'b', transform: t(7) }]);
    expect(runs).toEqual([{ after: 0, from: -1 }, { after: 2, from: 2 }, { after: 3, from: 3, moved: { was: t(2), is: t(7) } }]);
  });
  it('the other side of the paper has them turned over, the leaf on top the same ones', () => {
    const c = { page: 'front' } as CardCrease;
    expect(creaseView(c, 'front')).toEqual({ fx: false, fy: false, up: 1 });
    expect(creaseView(c, 'inside-right')).toEqual({ fx: false, fy: false, up: 1 });
    expect(creaseView(c, 'inside-left')).toEqual({ fx: true, fy: false, up: -1 });
    expect(creaseView(c, 'inside-left', 'top')).toEqual({ fx: false, fy: true, up: -1 });
  });
  it('an ordinary card: no program of the creases is prepared, and the 3D card gets no heights', () => {
    expect(RENDER_PROGRAMS.some(([name]) => name.includes('crease'))).toBe(false);
    expect(creaseHeights(createProject())).toBeNull();
  });
});
