import { beforeEach, describe, expect, it } from 'vitest';
import { cardChange } from '../../fx/change';
import { normalizeProject, referencedAssetIds } from '../../project/zip';
import { useStore } from '../../state/store';
import { showPage, sendSelection, fold, makeSingle } from '../../ui/pages/pageOps';
import { createProject, createShapeLayer, createTextLayer } from '../factory';
import { installStyleFollow, whenLetteringSettled } from '../../project/styleFollow';
import { applyProjectStyle } from '../../project/styleSwitch';
import { getStyle } from '../styles';
import { fibreShade, foldShape, valleyShade } from '../../ui/pages/foldLine';
import { allLayers, flattenCard, foldCard, openPage, PAGE_IDS, PAGE_MARKS, pageContent, pageProject, switchPage, unmarked, withoutParts, type PageMark } from '../pages';
import { emptySpill, encodeSpill } from '../spill';
import { blankCard } from '../../export/bare';
import type { Project, TextLayer } from '../types';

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

  // (a new mark does not compile until it has an example here)
  const MARKS: { [K in PageMark]: NonNullable<Project[K]> } = {
    peels: [{ x: 50, y: 60, rotation: 0, w: 40, h: 30, kind: 'residue', strength: 0.6, seed: 5, glue: 'glue-stick', layerId: 'l_1', skill: 0.5 }],
    burn: { v: 1, x0: 0, y0: 0, cell: 4, w: 4, h: 4, data: btoa(String.fromCharCode(48, 90)), edge: 1 },
    spill: encodeSpill({ ...emptySpill(5, 5, 3, 2, 2), bytes: new Uint8Array(28).fill(40) }),
    pokes: { v: 1, list: [{ x: 20, y: 30, d: 2, t: 'pin', s: 0.5, n: 7 }] },
    pinches: { v: 1, list: [{ kind: 'crease', x: 10, y: 10, x2: 90, y2: 80, much: 0.5, skill: 0.5, n: 3 }] },
  };

  it.each(PAGE_MARKS)('keeps %s with the page it was done to: turned, saved, opened, alone', (mark) => {
    for (const page of PAGE_IDS) {
      const there = switchPage(foldCard(card(), 'side'), page), away = switchPage({ ...there, layers: [], [mark]: MARKS[mark] }, page === 'back' ? 'inside-left' : 'back');
      expect(away[mark], page).toBeUndefined();
      const q = normalizeProject(JSON.parse(JSON.stringify(away)));
      expect(q[mark], page).toBeUndefined();
      expect(pageContent(q, page)[mark], page).toEqual(MARKS[mark]);
      expect(pageProject(q, page)[mark], page).toEqual(MARKS[mark]);
      expect(switchPage(q, page)[mark], page).toEqual(MARKS[mark]);
    }
  });

  it('a sheet of its own has none of what was done to the card, and its groups only where its pieces are kept', () => {
    const p: Project = { ...card(), ...MARKS, groups: { v: 1, list: [], parent: {} } as unknown as Project['groups'] };
    expect(PAGE_MARKS.filter((k) => k in unmarked(p) || k in withoutParts(p) || k in blankCard(p))).toEqual([]);
    expect([unmarked(p).groups, withoutParts(p).groups, blankCard(p).groups]).toEqual([p.groups, undefined, undefined]);
  });

  it('a newer version of the fold is refused, not half read', () => {
    const p = JSON.parse(JSON.stringify(foldCard(card(), 'side')));
    p.opening.v = 2;
    expect(() => normalizeProject(p)).toThrow(/newer version/);
  });
});

describe('the fold of the open spread', () => {
  const at = (skill: number) => foldShape({ ...card(), id: 'p_fold', pieceDefaults: { skill } });

  it('young hands fold off centre and askew, the best hands square', () => {
    const off = (skill: number) => Math.abs(at(skill).at(0));
    const askew = (skill: number) => Math.abs(at(skill).at(80) - at(skill).at(-80));
    expect(off(0)).toBeGreaterThan(5);
    expect(askew(0)).toBeGreaterThan(8);
    expect(off(0.75)).toBeLessThan(0.6);
    expect(askew(0.75)).toBeLessThan(1.2);
    expect(Math.abs(at(1).at(70))).toBe(0);
  });

  it('is a straight line at every level: a wavy one reads as a tear', () => {
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      const shape = at(skill);
      const slope = (shape.at(80) - shape.at(-80)) / 160;
      const rest = Array.from({ length: 161 }, (_, i) => shape.at(i - 80) - slope * (i - 80));
      expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.6);
    }
  });

  it('clumsy hands press unevenly and sometimes leave a failed second crease', () => {
    const softest = (skill: number) => Math.max(...Array.from({ length: 181 }, (_, i) => at(skill).soft(i - 90)));
    expect(softest(0)).toBeGreaterThan(2.5);
    expect(softest(0.25)).toBeGreaterThan(1.8);
    expect(softest(0.75)).toBe(1);
    const tries = Array.from({ length: 20 }, (_, i) => foldShape({ ...card(), id: `p_${i}`, pieceDefaults: { skill: 0 } }).second);
    expect(tries.filter(Boolean).length).toBeGreaterThan(8);
    for (const two of tries) if (two) expect(Math.abs(Math.atan(two.slope))).toBeLessThan(0.11);
    expect(at(0.25).second).toBeNull();
  });

  it('a bone folder makes the fold sharp and even; nobody below has one', () => {
    expect([0, 0.25, 0.5].map((s) => at(s).width)).toEqual([1, 1, 1]);
    for (const s of [0.7, 0.75, 1]) {
      expect(at(s).width).toBeLessThan(1);
      expect(at(s).soft(at(s).seed % 50)).toBe(1);
    }
    // narrower: less shade is left a few mm away
    expect(Math.abs(valleyShade(6, 1, at(0.75).width))).toBeLessThan(Math.abs(valleyShade(6, 1, 1)));
  });

  it('is a soft valley: the side facing the lamp lighter, the other darker, fading out within a few mm', () => {
    // (lamp +1: the lamp stands on the d > 0 side, so the d < 0 panel faces it)
    expect(valleyShade(-3, 1)).toBeGreaterThan(0);
    expect(valleyShade(3, 1)).toBeLessThan(-0.04);
    expect(Math.abs(valleyShade(20, 1))).toBeLessThan(0.002);
  });

  it('the worn line is broken and uneven, not one stripe', () => {
    const shape = at(0.5);
    const along = Array.from({ length: 1500 }, (_, i) => fibreShade(0, i * 0.1, shape));
    const bare = along.filter((v) => v === 0).length / along.length;
    expect(bare).toBeGreaterThan(0.1);
    expect(bare).toBeLessThan(0.8);
    expect(new Set(along).size).toBeGreaterThan(200);
    expect(Math.max(...along.map(Math.abs))).toBeLessThan(0.15);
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

  it('a style is the card\'s: every page takes it, in one undo step', () => {
    fold('side');
    showPage('back');
    st().addLayer(star(st().project, 'behind'));
    showPage('front');
    const before = st().project;
    const other = ['rustic', 'silhouette', 'victorian', 'matisse'].find((id) => getStyle(id).id !== before.styleId && getStyle(id).background.color !== before.background.color)!;
    const steps = st().past.length;
    applyProjectStyle(other);
    expect(st().past.length).toBe(steps + 1);
    for (const page of ['inside-left', 'inside-right', 'back'] as const) expect(pageContent(st().project, page).face.color).toBe(st().project.background.color);
    expect(pageContent(st().project, 'back').layers).toHaveLength(1);
    st().undo();
    expect(st().project.opening).toEqual(before.opening);
  });

  it('lettering on a parked page follows a style switch, and one undo takes it back', async () => {
    installStyleFollow();
    fold('side');
    showPage('inside-left');
    const text = createTextLayer(st().project, 'GOD JUL');
    st().addLayer(text);
    showPage('front');
    const old = getStyle(st().project.styleId);
    applyProjectStyle('zine');
    await whenLetteringSettled();
    const now = pageContent(st().project, 'inside-left').layers[0] as TextLayer;
    expect(getStyle('zine').fontId).not.toBe(old.fontId);
    expect(now.fontId).toBe(getStyle('zine').fontId);
    st().undo();
    expect((pageContent(st().project, 'inside-left').layers[0] as TextLayer).fontId).toBe(old.fontId);
  });

  it('a single card again: the front stays', async () => {
    fold('side');
    await makeSingle();
    expect(st().project.opening).toBeUndefined();
    expect(st().project.layers).toHaveLength(1);
  });
});
