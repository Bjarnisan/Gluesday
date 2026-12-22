import { beforeEach, describe, expect, it } from 'vitest';
import { cardChange } from '../../fx/change';
import { normalizeProject, referencedAssetIds } from '../../project/zip';
import { useStore } from '../../state/store';
import { showPage, sendSelection, fold, makeSingle } from '../../ui/pages/pageOps';
import { createProject, createShapeLayer } from '../factory';
import { allLayers, flattenCard, foldCard, openPage, pageContent, pageProject, switchPage } from '../pages';
import type { Project } from '../types';

const star = (p: Project, name: string) => Object.assign(createShapeLayer(p, 'star'), { name });

function card(): Project {
  const p = createProject({});
  p.layers = [star(p, 'on the front')];
  return p;
}

describe('a card that opens', () => {
  it('costs nothing until used: a looked-at page is not stored', () => {
    const p = foldCard(card(), 'side');
    const back = switchPage(switchPage(p, 'back'), 'front');
    expect(Object.keys(back.opening!.parked)).toEqual([]);
    expect(back.layers).toEqual(p.layers);
    expect(back.background).toEqual(p.background);
  });

  it('keeps each page apart and hands one out as a single card', () => {
    let p = switchPage(foldCard(card(), 'side'), 'inside-right');
    expect(p.layers).toEqual([]);
    p = { ...p, layers: [star(p, 'inside')], background: { ...p.background, color: '#112233' } };
    p = switchPage(p, 'front');
    expect(p.layers.map((l) => l.name)).toEqual(['on the front']);
    expect(p.background.color).not.toBe('#112233');
    const one = pageProject(p, 'inside-right');
    expect(one.opening).toBeUndefined();
    expect(one.layers.map((l) => l.name)).toEqual(['inside']);
    expect(one.background.color).toBe('#112233');
    expect(allLayers(p).map((l) => l.name)).toEqual(['on the front', 'inside']);
    expect(flattenCard(p).layers.map((l) => l.name)).toEqual(['on the front']);
  });

  it('a single card is unchanged by all of it', () => {
    const p = card();
    expect(switchPage(p, 'back')).toBe(p);
    expect(pageProject(p, 'front')).toBe(p);
    expect('opening' in normalizeProject(JSON.parse(JSON.stringify(p)))).toBe(false);
  });

  it('survives saving and loading, pictures on parked pages included', () => {
    let p = switchPage(foldCard(card(), 'top'), 'back');
    p.assets.pic = { id: 'pic', kind: 'source', name: 'pic', mime: 'image/png', width: 10, height: 10, createdAt: 1 };
    p = { ...p, layers: [star(p, 'behind')], background: { ...p.background, color: '#445566', imageAssetId: 'pic', imageZoom: 1.5 } };
    p = switchPage(p, 'front');
    const q = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(q.opening?.fold).toBe('top');
    expect(openPage(q)).toBe('front');
    const back = pageContent(q, 'back');
    expect(back.layers.map((l) => l.name)).toEqual(['behind']);
    expect(back.face).toMatchObject({ color: '#445566', imageAssetId: 'pic', imageZoom: 1.5 });
    expect(referencedAssetIds(q).has('pic')).toBe(true);
    // a second round changes nothing
    expect(normalizeProject(JSON.parse(JSON.stringify(q))).opening).toEqual(q.opening);
  });

  it('a newer version of the fold is refused, not half read', () => {
    const p = JSON.parse(JSON.stringify(foldCard(card(), 'side')));
    p.opening.v = 2;
    expect(() => normalizeProject(p)).toThrow(/newer version/);
  });
});

describe('pages in the store', () => {
  const st = () => useStore.getState();
  beforeEach(() => st().setProject(card()));

  it('turning a page is no edit', () => {
    fold('side');
    const steps = st().past.length;
    showPage('back');
    expect(st().past.length).toBe(steps);
    expect(st().project.layers).toEqual([]);
  });

  it('undo across pages puts the card back and shows the page of the change', () => {
    fold('side');
    showPage('inside-left');
    st().addLayer(star(st().project, 'inside'));
    showPage('front');
    st().addLayer(star(st().project, 'second on the front'));
    st().undo();
    expect(openPage(st().project)).toBe('front');
    expect(pageContent(st().project, 'inside-left').layers).toHaveLength(1);
    st().undo();
    expect(openPage(st().project)).toBe('inside-left');
    expect(st().project.layers).toEqual([]);
    st().redo();
    st().redo();
    expect(allLayers(st().project)).toHaveLength(3);
  });

  it('moves and copies a piece in one undo step each, keeping its place', () => {
    fold('side');
    const piece = st().project.layers[0];
    st().select([piece.id]);
    const before = st();
    sendSelection('back', false);
    expect(st().project.layers).toEqual([]);
    const moved = pageContent(st().project, 'back').layers[0];
    expect(moved.id).toBe(piece.id);
    expect(moved.transform).toEqual(piece.transform);
    // nothing to animate away
    expect(cardChange(before, st())).toBeNull();
    st().undo();
    expect(st().project.layers.map((l) => l.id)).toEqual([piece.id]);
    st().select([piece.id]);
    const [copy] = sendSelection('inside-right', true);
    expect(copy).not.toBe(piece.id);
    expect(st().project.layers.map((l) => l.id)).toEqual([piece.id]);
    const there = pageContent(st().project, 'inside-right').layers[0];
    expect([there.id, there.name, there.transform]).toEqual([copy, piece.name, piece.transform]);
  });

  it('redo shows the page of the change, also when the page was turned before undoing', () => {
    fold('side');
    showPage('back');
    st().addLayer(star(st().project, 'behind'));
    showPage('inside-left');
    st().undo();
    expect([openPage(st().project), st().project.layers.length]).toEqual(['back', 0]);
    st().redo();
    expect([openPage(st().project), st().project.layers.length]).toEqual(['back', 1]);
  });

  it('a whole group goes across as a group with its name', () => {
    st().addLayer(star(st().project, 'b'));
    const ids = st().project.layers.map((l) => l.id);
    st().updateProject((d) => void (d.groups = { v: 1, list: [{ id: 'g_1', name: 'Sleigh', visible: true, locked: false }], parent: Object.fromEntries(ids.map((i) => [i, 'g_1'])) }));
    fold('side');
    st().select(ids);
    sendSelection('back', false);
    expect(st().project.groups).toBeUndefined();
    expect(pageContent(st().project, 'back').groups?.list.map((g) => g.name)).toEqual(['Sleigh']);
  });

  it('a single card again: the front stays', async () => {
    fold('side');
    await makeSingle();
    expect(st().project.opening).toBeUndefined();
    expect(st().project.layers).toHaveLength(1);
  });
});
