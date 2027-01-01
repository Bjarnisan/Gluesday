/** The choices of the quick card on top of composeCard: what a change touches, what it leaves alone, what a file may hold. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_CARD_MARKS, NEW_PIECE_MARKS } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import { hasOlderLook } from '../../project/newestLook';
import { inTheLookOf } from '../../project/sameLook';
import { updateCard } from '../../project/updateCard';
import { normalizeProject } from '../../project/zip';
import { useStore } from '../../state/store';
import { anotherColour, anotherOne, anotherShape, change, changeOccasion, greetingLang, partOf, placePart, setAskFirst, startCard, takeOff, wordsFor } from '../actions';
import { pointInRings } from '../../geometry/polygon';
import { CARD_SHAPE_KINDS, drawnShape } from '../../model/cardShapes';
import { startView } from '../entry';
import { fitOn, wordsOn } from '../onShape';
import { measureLettering } from '../composeCard';
import { inputOf, isAsMade, photoOnPaper, photosOf, quickOf } from '../meta';
import { trustedBox } from '../photo';
import { LEVEL_NAMES } from '../text';
import { QUICK_THEMES } from '../themes';
import type { LevelId } from '../../model/compositionRecipes';

vi.mock('../note', () => ({ ensureNote: () => Promise.resolve() })); // it draws, and there is no canvas here

const card = (): Project => useStore.getState().project;
const q = () => quickOf(card())!;
const by = (p: Project): Map<string, Layer> => new Map(p.layers.map((l) => [l.id, l]));
const LEVELS = Object.keys(LEVEL_NAMES) as LevelId[];

beforeEach(() => {
  setAskFirst(() => Promise.reject(new Error('asked')));
  startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
});

describe('the first start', () => {
  it('asks once, then opens what was used last', () => {
    expect(startView('', null, false)).toBe('ask');
    expect(startView('', 'quick', false)).toBe('quick');
    expect(startView('', 'full', false)).toBe('full');
    expect(startView('', 'nonsense', false)).toBe('ask');
  });
  it('leaves links into the full app and its tests alone', () => {
    expect(startView('?dialog=export', null, false)).toBe('full');
    expect(startView('', null, true)).toBe('full');
    expect(startView('?view=ask', 'full', true)).toBe('ask');
  });
  it('greets in Norwegian on a Norwegian computer', () => {
    expect(greetingLang(['nb-NO', 'en'])).toBe('nb');
    expect(greetingLang(['nn'])).toBe('nb');
    expect(greetingLang(['no'])).toBe('nb');
    expect(greetingLang(['en-GB', 'nb'])).toBe('en');
    expect(greetingLang([])).toBe('en');
  });
});

describe('a card with a shape', () => {
  const heart = { v: 1, kind: 'heart' } as const;
  it('keeps its shape in every choice, with the words inside it', async () => {
    const { widthPx: W, heightPx: H, dpi } = card().canvas;
    useStore.getState().updateProject((d) => void (d.background.shape = { ...heart }), { label: 'Shape' });
    // it was laid out for a rectangle, so laying it out again is asked about first
    expect(isAsMade(card())).toBe(false);
    setAskFirst(() => Promise.resolve(true));
    for (const go of [() => anotherOne(), () => changeOccasion('christmas'), () => change({ skill: 'daycare' }, 'Level')]) {
      expect(await go()).toBe(true);
      expect(card().background.shape).toEqual(heart);
      expect(isAsMade(card())).toBe(true);
      const { rings } = drawnShape(heart, W, H, dpi / 25.4);
      for (const l of card().layers.filter((x) => x.kind === 'text')) expect(pointInRings(l.transform.x, l.transform.y, rings), l.name).toBe(true);
    }
  });
  it('no word of the youngest runs over the edge', () => {
    const { canvas } = card(), mm = canvas.dpi / 25.4;
    for (const kind of CARD_SHAPE_KINDS) {
      const shape = { v: 1, kind } as const, { rings } = drawnShape(shape, canvas.widthPx / mm, canvas.heightPx / mm, 1);
      startCard({ theme: 'birthday', skill: 'daycare', lang: 'en', edge: { shape } });
      const words = card().layers.filter((l) => l.kind === 'text');
      expect(words.length).toBeGreaterThan(0);
      for (const l of words) {
        const { w, h } = measureLettering(card(), l), c = Math.cos(l.transform.rotation), s = Math.sin(l.transform.rotation);
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const a = (u * w) / 2, b = (v * h) / 2;
          expect(pointInRings((l.transform.x + a * c - b * s) / mm, (l.transform.y + a * s + b * c) / mm, rings), `${kind} ${l.name}`).toBe(true);
        }
      }
    }
  });
  it('words that have room stay where they are', () => {
    const { canvas } = card(), mm = canvas.dpi / 25.4, x = canvas.widthPx / mm / 2, y = canvas.heightPx / mm / 2;
    expect(wordsOn({ v: 1, kind: 'oval' }, canvas, { x, y, w: 40, h: 10, turn: 0.1 }, x)).toEqual({ x, y, size: 1 });
  });
  it('finds room in every shape, and leaves a layout alone that has room already', () => {
    for (const kind of CARD_SHAPE_KINDS) {
      const { size } = fitOn({ v: 1, kind }, card().canvas);
      // (the least is a star: a layout that stands upright has only its middle)
      expect(size, kind).toBeGreaterThan(0.36);
      if (kind === 'stamp') expect(size).toBe(1);
    }
  });
});

describe('choices', () => {
  it('every card says what can be picked, and is as it was made', () => {
    for (const t of QUICK_THEMES) for (const skill of LEVELS) {
      startCard({ theme: t.occasion.id, skill });
      const ids = q().parts.flatMap((p) => p.ids);
      expect(new Set(ids).size, `${t.occasion.id} ${skill}`).toBe(ids.length);
      expect(q().parts.some((p) => p.role === 'words0')).toBe(true);
      expect(isAsMade(card()), `${t.occasion.id} ${skill}`).toBe(true);
    }
  });

  it('a change to one thing leaves every other piece where it is', async () => {
    const before = by(card()), part = partOf(card(), 'small0')!;
    await anotherShape('small0');
    expect(partOf(card(), 'small0')!.shape).not.toBe(part.shape);
    const colour = partOf(card(), 'small0')!.colour;
    await anotherColour('small0');
    expect(partOf(card(), 'small0')!.colour).not.toBe(colour);
    const others = card().layers.filter((l) => !partOf(card(), 'small0')!.ids.includes(l.id));
    expect(others.length).toBeGreaterThan(3);
    for (const l of others) expect(l, l.name).toEqual(before.get(l.id));
    useStore.getState().undo();
    useStore.getState().undo();
    expect(partOf(card(), 'small0')!.shape).toBe(part.shape);
  });

  it('what was moved, pulled and taken off stays when the words change', async () => {
    placePart('hero', [40, 120], 1);
    placePart('hero', [42, 118], 0.8);
    takeOff('small0');
    expect(isAsMade(card())).toBe(true);
    const first = card().layers.find((l) => l.id === partOf(card(), 'hero')!.ids[0])!;
    await change({ words: 'Happy birthday Ella' }, 'Words');
    const again = card().layers.find((l) => l.id === first.id)!;
    expect(again.transform.x).toBeCloseTo((42 * 300) / 25.4, 3);
    expect(again.transform.y).toBeCloseTo((118 * 300) / 25.4, 3);
    if (first.kind === 'shape' && again.kind === 'shape') expect(Math.abs(first.width - again.width)).toBeLessThanOrEqual(1);
    expect(partOf(card(), 'small0')).toBeUndefined();
    expect(JSON.stringify(card().layers.filter((l) => l.kind === 'text').map((l) => l.text))).toMatch(/ELLA/);
  });

  it('another one keeps words, skill and what was taken off, but not the old places', async () => {
    await change({ words: 'Hurra' }, 'Words');
    placePart('hero', [20, 20], 1);
    takeOff('small1');
    await anotherOne();
    expect(q().words).toBe('Hurra');
    expect(q().take).toBe(1);
    expect(q().edits?.hero).toBeUndefined();
    expect(q().edits?.small1).toEqual({ off: true });
  });

  it('a card with a printed note can be moved, saved and laid out again', async () => {
    const words = 'Happy birthday Ella!\n' + 'We hope you have a lovely day with cake and all your friends. '.repeat(3);
    await change({ words }, 'Words');
    expect(partOf(card(), 'note')?.ids.length).toBeGreaterThan(0);
    placePart('note', [60, 140], 0.9);
    expect(isAsMade(card())).toBe(true);
    expect(isAsMade(normalizeProject(JSON.parse(JSON.stringify(card()))))).toBe(true);
    await anotherOne();
    expect(q().words).toBe(words);
    expect(partOf(card(), 'note')).toBeDefined();
  });

  it('says how a small photo looks on paper, at the size it has now', () => {
    const asset = { id: 'a1', kind: 'source' as const, name: 'cat', mime: 'image/jpeg', createdAt: 0 };
    const at = (width: number, height: number): string => { startCard({ theme: 'birthday', skill: 'weekend', photos: [{ asset: { ...asset, width, height } }] }); return photoOnPaper(card()); };
    expect(at(1600, 2000)).toBe('fine');
    expect(at(120, 160)).toBe('blurred');
    placePart('photo', [60, 80], 0.3);
    expect(photoOnPaper(card())).toBe('fine');
    startCard({ theme: 'birthday', skill: 'weekend' });
    expect(photoOnPaper(card())).toBe('fine');
  });

  it('asks before it lays out a card again that was changed in the full app', async () => {
    useStore.getState().updateProject((d) => void (d.layers[1].transform.x += 80), { label: 'Move' });
    expect(isAsMade(card())).toBe(false);
    await expect(anotherOne()).rejects.toThrow('asked');
    setAskFirst(() => Promise.resolve(false));
    const old = card();
    expect(await anotherOne()).toBe(false);
    expect(card()).toBe(old);
    setAskFirst(() => Promise.resolve(true));
    expect(await anotherOne()).toBe(true);
    // moving a thing does not lay the card out again: no question
    setAskFirst(() => Promise.reject(new Error('asked')));
    placePart('hero', [30, 30], 1);
  });

  it('another occasion changes the greeting inside the words, not the name', async () => {
    expect(wordsFor('Happy birthday Ella', 'birthday', 'get-well', 'en')).toBe('Get well soon Ella');
    expect(wordsFor('Kos deg!', 'birthday', 'get-well', 'nb')).toBe('Kos deg!');
    await change({ words: 'happy birthday Ella' }, 'Words');
    await changeOccasion('get-well');
    expect(q().theme).toBe('get-well');
    expect(q().words).toBe('Get well soon Ella');
  });

  it('a double click on a choice is one undo step', async () => {
    let before = useStore.getState().past.length;
    await Promise.all([anotherOne(), anotherOne()]);
    expect(useStore.getState().past.length - before).toBe(1);
    before = useStore.getState().past.length;
    await Promise.all([changeOccasion('christmas'), changeOccasion('christmas')]);
    expect(useStore.getState().past.length - before).toBe(1);
    expect(q().theme).toBe('christmas');
  });

  it('leaves no scraps, peel marks or groups of pieces that are gone', async () => {
    for (let i = 0; i < 4; i++) await anotherOne();
    takeOff('small0');
    expect(card().desk).toBeUndefined();
    expect(card().peels).toBeUndefined();
    const ids = new Set(card().layers.map((l) => l.id));
    for (const id of Object.keys(card().groups?.parent ?? {})) expect(ids.has(id) || card().groups!.list.some((g) => g.id === id)).toBe(true);
  });
});

describe('several photos', () => {
  const asset = (id: string, width: number, height: number) => ({ asset: { id, kind: 'source' as const, name: id, mime: 'image/jpeg', createdAt: 0, width, height } });
  it('each can be moved, taken off and saved; a poor one is told about', async () => {
    for (const skill of LEVELS) for (const n of [2, 3]) {
      startCard({ theme: 'thank-you', skill, photos: [asset('a', 1600, 2000), asset('b', 1600, 1200), asset('c', 1200, 1600)].slice(0, n) });
      expect(isAsMade(card()), `${skill} ${n}`).toBe(true);
      expect(photoOnPaper(card())).toBe('fine');
      placePart('photo1', [50, 90], 0.8);
      expect(isAsMade(card())).toBe(true);
      expect(isAsMade(normalizeProject(JSON.parse(JSON.stringify(card()))))).toBe(true);
      await change({ words: 'Hei' }, 'Words');
      expect(card().layers.find((l) => l.id === partOf(card(), 'photo1')!.ids.at(-1))!.kind).toBe('image');
    }
    startCard({ theme: 'thank-you', skill: 'weekend', photos: [asset('a', 1600, 2000), asset('b', 60, 80)] });
    expect(photoOnPaper(card())).toBe('blurred');
    await change({ photos: photosOf(card()).slice(0, 1) }, 'No photo');
    expect(partOf(card(), 'photo1')).toBeUndefined();
    expect(photoOnPaper(card())).toBe('fine');
  });
});

describe('in a file', () => {
  it('survives saving and opening', async () => {
    await change({ words: 'Til Åse', letters: 1, ink: 2, set: 1 }, 'x');
    placePart('hero', [40, 120], 1.2);
    const back = normalizeProject(JSON.parse(JSON.stringify(card())));
    expect(quickOf(back)).toEqual(q());
    expect(isAsMade(back)).toBe(true);
  });

  it('trusts nothing it reads', () => {
    expect(quickOf({ quick: { v: 2, theme: 'birthday', skill: 'weekend' } })).toBeNull();
    expect(quickOf({ quick: { v: 1, theme: 'nope', skill: 'weekend' } })).toBeNull();
    expect(quickOf({ quick: { v: 1, theme: 'birthday', skill: 'constructor' } })).toBeNull();
    const odd = quickOf({ quick: { v: 1, theme: 'birthday', skill: 'god', take: -4, set: 1e9, edits: { hero: { shape: 'x', size: NaN, at: ['a', 1] }, __proto__: { off: true }, zz: { off: true } }, parts: [null, { role: 'hero', label: 'H', ids: [1, 'a'] }], photos: [{ asset: 7 }, null, 'x', { asset: 'a4' }] } })!;
    expect(odd.take).toBe(0);
    expect(odd.edits).toBeUndefined();
    expect(odd.parts).toEqual([{ role: 'hero', label: 'H', ids: ['a'] }]);
    expect(odd.photos).toBeUndefined();
    const many = quickOf({ quick: { v: 1, theme: 'birthday', skill: 'god', parts: [], photos: Array.from({ length: 50 }, (_, i) => ({ asset: `a${i}` })), edits: { photo2: { size: 2 }, photo9: { size: 2 } } } })!;
    expect(many.photos).toHaveLength(3);
    expect(Object.keys(many.edits!)).toEqual(['photo2']);
    expect(inputOf({ ...card(), quick: { v: 9 } })).toBeNull();
  });
});

describe('a cut-out is trusted only when it is one whole thing', () => {
  const W = 100, H = 100;
  const mask = (...boxes: [number, number, number, number][]) => {
    const data = new Uint8Array(W * H);
    for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[y * W + x] = 255;
    return { width: W, height: H, data };
  };
  it('takes a thing that stands on the bottom edge', () => expect(trustedBox(mask([20, 20, 70, 100]))).toEqual({ x: 20, y: 20, w: 50, h: 80 }));
  it('drops specks beside it', () => expect(trustedBox(mask([20, 20, 70, 100], [90, 5, 93, 8]))).toEqual({ x: 20, y: 20, w: 50, h: 80 }));
  it('refuses the rest', () => {
    expect(trustedBox(mask())).toBeNull();
    expect(trustedBox(mask([20, 0, 70, 90]))).toBeNull(); // cut off at the top
    expect(trustedBox(mask([0, 40, 100, 100]))).toBeNull(); // touches both sides
    expect(trustedBox(mask([40, 40, 60, 60]))).toBeNull(); // too small
    expect(trustedBox(mask([10, 10, 45, 90], [55, 10, 90, 80]))).toBeNull(); // two things
  });
});

describe('an old card that is made anew by a choice', () => {
  const picture = (id: string) => ({ asset: { id, kind: 'source' as const, name: id, mime: 'image/jpeg', createdAt: 0, width: 1600, height: 1200 } });
  const CHANGES: [string, () => Promise<boolean>][] = [
    ['other words', () => change({ words: 'Happy birthday dear old friend' }, 'Words')],
    ['words so long that a printed note comes', () => change({ words: 'Happy birthday\nWe hope that you have a very fine day with cake and candles and all of your friends, and that the sun shines on you from the morning to the evening.' }, 'Words')],
    ['another maker', () => change({ skill: 'daycare' }, 'Level')],
    ['a photo', () => change({ photos: [picture('one')] }, 'Photo')],
    ['another photo', () => change({ photos: [picture('two'), picture('three')] }, 'Photos')],
    ['no photo', () => change({ photos: [] }, 'No photo')],
    ['another shape', () => anotherShape('hero')],
    ['another colour', () => anotherColour('hero')],
    ['another card colour', () => change({ set: 2 }, 'Card colour')],
    ['other letters', () => change({ letters: 1 }, 'Letters')],
    ['another one', () => anotherOne()],
    ['another occasion', () => changeOccasion('christmas')],
  ];
  const cardMarks = (p: Project) => Object.fromEntries(Object.keys(NEW_CARD_MARKS).map((k) => [k, p[k as keyof Project]]));
  const pieceMarks = (p: Project) => p.layers.map((l) => { const m = l as unknown as Record<string, unknown>; return l.kind === 'text' ? [m.handV, m.drawV, m.clipV] : [m.handV, m.drawV]; });
  /** The open card as a version of long ago saved it, `drawV` as it was then. */
  const age = (drawV: number | undefined): void => {
    const p = structuredClone(card()) as unknown as Record<string, unknown> & { layers: Record<string, unknown>[] };
    for (const k of Object.keys(NEW_CARD_MARKS)) delete p[k];
    if (drawV) Object.assign(p, { burnedAs: 1, foldedAs: 1, dustedAs: 1 });
    for (const l of p.layers) { delete l.clipV; delete l.handV; if (drawV) l.drawV = drawV; else delete l.drawV; }
    useStore.getState().setProject(p as unknown as Project);
  };

  it.each([[undefined], [4]])('keeps its look at every one of them (pieces drawn as %s), until it is updated', async (drawV) => {
    age(drawV);
    const was = cardMarks(card()), piece = [undefined, drawV];
    expect(hasOlderLook(card())).toBe(true);
    const seen = new Set<string>();
    for (const [name, go] of CHANGES) {
      const before = card();
      expect(await go(), name).toBe(true);
      expect(card(), name).not.toBe(before);
      expect(cardMarks(card()), name).toEqual(was);
      for (const m of pieceMarks(card())) expect(m.slice(0, 2), name).toEqual(piece);
      for (const l of card().layers) { seen.add(l.kind); if (l.kind === 'text') expect(l.clipV, name).toBeUndefined(); }
      // (it is still the card this view made: the next choice is not asked about)
      expect(isAsMade(card()), name).toBe(true);
    }
    expect([...seen].sort()).toEqual(['image', 'shape', 'text']);
    updateCard();
    expect(hasOlderLook(card())).toBe(false);
    expect(await change({ skill: 'master' }, 'Level')).toBe(true);
    expect(hasOlderLook(card())).toBe(false);
  });

  it('a new card has all of today\'s marks, before and after each of them', async () => {
    for (const [name, go] of [['new', () => Promise.resolve(true)] as (typeof CHANGES)[number], ...CHANGES]) {
      expect(await go(), name).toBe(true);
      expect(cardMarks(card()), name).toEqual(NEW_CARD_MARKS);
      for (const m of pieceMarks(card())) expect(m, name).toEqual(m.length > 2 ? [NEW_PIECE_MARKS.handV, NEW_PIECE_MARKS.drawV, NEW_PIECE_MARKS.clipV] : [NEW_PIECE_MARKS.handV, NEW_PIECE_MARKS.drawV]);
      expect(hasOlderLook(card()), name).toBe(false);
    }
    // really starting a new card on an old one
    age(4);
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    expect(cardMarks(card())).toEqual(NEW_CARD_MARKS);
  });

  it('a card without a piece, or one with pieces of two times, goes by what is there', async () => {
    const p = card(), bare: Project = { ...p, layers: [], leggedAs: undefined };
    for (const l of inTheLookOf(p, bare).layers) expect([l.handV, (l as { drawV?: number }).drawV]).toEqual([undefined, undefined]);
    expect(inTheLookOf(p, { ...p, layers: [] })).toEqual(p);
    // one piece brought from elsewhere was drawn earlier: it stays so, the others stay as they are, and what is new goes with the oldest
    const [a, ...rest] = p.layers.filter((l) => l.kind === 'shape'), mixed: Project = { ...p, layers: [{ ...a, drawV: 3 } as Layer, ...rest] };
    const out = inTheLookOf({ ...p, layers: [a, rest[0], { ...rest[0], id: 'other' }] }, mixed).layers as { drawV?: number }[];
    expect(out.map((l) => l.drawV)).toEqual([3, NEW_PIECE_MARKS.drawV, 3]);
  });
});
