/**
 * The copy of a card that is given to somebody: what goes along and what stays behind.
 * The owner's own saved card is not this file's subject (it keeps everything).
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createImageLayer, createProject, createTextLayer } from '../../model/factory';
import type { AssetMeta, Project } from '../../model/types';
import { giveChoices, giveDoc, giveLine, giveSummary, packGiveCopy, safeSound } from '../giveCopy';
import { wavBytes, wavSamples } from '../../puppet/clips';
import { hiddenPixels, keepSpans, paintHidden, trimCandidates, trimMargin } from '../giveTrim';
import { normalizeProject, tooBigToOpen, unpackProject } from '../zip';

const meta = (id: string, kind: AssetMeta['kind'], name: string, extra: Partial<AssetMeta> = {}): AssetMeta => ({ id, kind, name, mime: kind === 'mask' ? 'image/png' : 'image/jpeg', width: 400, height: 300, createdAt: 1_700_000_000_000, ...extra });

/** A card with one cut-out photo on it, and everything around it that a card collects while it is made. */
function busyCard(): Project {
  const p = createProject({ name: 'For Grandma' });
  p.assets = {
    a_used: meta('a_used', 'source', 'IMG_2034 at home'),
    a_mask: meta('a_mask', 'mask', 'IMG_2034 at home cut-out', { parentId: 'a_used' }),
    a_removed: meta('a_removed', 'source', 'the photo we took off again'),
    a_made: meta('a_made', 'generated', 'a made picture.png', { prompt: 'what was asked for' }),
    a_ref: meta('a_ref', 'reference', 'idea from a web page', { source: { pageUrl: 'https://example.com/page', author: 'somebody', file: 'idea.jpg' } }),
    a_fell: meta('a_fell', 'source', 'photo on a piece that fell off'),
  };
  p.referenceAssetIds = ['a_ref'];
  const photo = createImageLayer(p, { sourceAssetId: 'a_used', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 400, h: 300 }, name: 'IMG_2034 at home' });
  const words = createTextLayer(p, 'Happy birthday');
  p.layers = [photo, words];
  const fallen = createImageLayer(p, { sourceAssetId: 'a_fell', maskAssetId: null, crop: { x: 0, y: 0, w: 400, h: 300 }, name: 'fell off' });
  p.crease = { v: 1, sheets: [], relief: 1, at: {}, fell: [{ layer: fallen, index: 0 }] } as unknown as Project['crease'];
  p.desk = { v: 1, events: [{ id: 's1', sd: 1, k: 'discard', of: 'gone', src: { ...fallen, name: 'a thrown-away piece with words' } }] } as unknown as Project['desk'];
  p.dryFitMoves = [{ layerId: photo.id, footprint: { x: 1, y: 2, rotation: 0, w: 3, h: 4 } }];
  p.quick = { v: 1, words: 'what the quick card was made from' } as Project['quick'];
  // a part that a later version of the program adds: it is on no list
  (p as unknown as Record<string, unknown>).laterAddition = { text: 'something new that holds removed things' };
  return p;
}

describe('a copy to give to somebody: the card', () => {
  it('carries the card as it is and the pictures it uses', () => {
    const p = busyCard();
    const { doc, assetIds } = giveDoc(p);
    expect(assetIds.sort()).toEqual(['a_mask', 'a_used']);
    expect(doc.layers).toHaveLength(2);
    expect(doc.layers[0]).toMatchObject({ kind: 'image', sourceAssetId: 'a_used', maskAssetId: 'a_mask', crop: p.layers[0].kind === 'image' ? p.layers[0].crop : null, transform: p.layers[0].transform, seed: p.layers[0].seed });
    expect(doc.layers[1]).toEqual(p.layers[1]);
    // what the look is drawn from stays the same
    for (const k of ['id', 'name', 'styleId', 'canvas', 'background', 'lighting', 'finish'] as const) expect(doc[k]).toEqual(p[k]);
  });

  it('leaves behind unused pictures, the mood board, the desk, fallen pieces, moves and the quick card’s notes', () => {
    const { doc } = giveDoc(busyCard());
    const text = JSON.stringify(doc);
    for (const gone of ['a_removed', 'a_made', 'a_ref', 'a_fell', 'took off again', 'what was asked for', 'example.com', 'somebody', 'thrown-away', 'fell off', 'quick card was made from', 'dryFitMoves', 'laterAddition', 'something new']) expect(text.includes(gone), gone).toBe(false);
    expect(doc.referenceAssetIds).toEqual([]);
    expect(doc.desk).toBeUndefined();
    expect(doc.quick).toBeUndefined();
    expect(doc.crease).toEqual({ v: 1, sheets: [], relief: 1, at: {} });
  });

  it('does not carry the names of the picture files, on pictures or on pieces named after them', () => {
    const { doc } = giveDoc(busyCard());
    expect(JSON.stringify(doc).includes('IMG_2034')).toBe(false);
    expect(doc.assets.a_used).toEqual({ id: 'a_used', kind: 'source', mime: 'image/jpeg', width: 400, height: 300, name: 'Photo 1', createdAt: 1 });
    expect(doc.assets.a_mask).toEqual({ id: 'a_mask', kind: 'mask', mime: 'image/png', width: 400, height: 300, parentId: 'a_used', name: 'Cut-out 1', createdAt: 1 });
    expect(doc.layers[0].name).toBe('Photo 1');
    expect(doc.layers[1].name).toBe(busyCard().layers[1].name);
  });

  it('does not change the card it is made from', () => {
    const p = busyCard();
    const before = JSON.stringify(p);
    giveDoc(p);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('opens again as the same card', () => {
    const p = busyCard();
    const { doc } = giveDoc(p);
    const warnings: string[] = [];
    const back = normalizeProject(JSON.parse(JSON.stringify(doc)), warnings);
    expect(back.id).toBe(p.id);
    expect(back.layers.map((l) => [l.id, l.kind, l.transform])).toEqual(p.layers.map((l) => [l.id, l.kind, l.transform]));
    expect(back.canvas).toEqual(p.canvas);
  });

  it('glitter on bright spots goes along, but not what was found in the photo, on no page', () => {
    const p = busyCard();
    const spots = { v: 1, of: p.layers[0].id, list: [{ x: 390, y: 12, r: 4, ink: 'gold', p: { x: 386, y: 8, s: 1, w: 8, h: 8, d: 'howthelightlay' } }], strong: 1, many: 0.5, much: 0.5 };
    const glue = { ...createTextLayer(p, 'x'), id: 'glue1', kind: 'glue', name: 'Glue on bright spots', strokes: [], spots } as unknown as Project['layers'][number];
    p.layers.push(glue);
    const parked = { ...structuredClone(glue), id: 'glue2' };
    p.opening = { parked: { 'inside-left': { face: { color: '#ffffff', imageAssetId: null }, layers: [parked] } } } as unknown as Project['opening'];
    const { doc } = giveDoc(p);
    expect(JSON.stringify(doc)).not.toMatch(/howthelightlay|"spots"/);
    expect(doc.layers.map((l) => l.id)).toContain('glue1');
    expect(doc.opening?.parked?.['inside-left']?.layers.map((l) => l.id)).toEqual(['glue2']);
    expect(JSON.stringify(p)).toContain('howthelightlay');
  });

  it('a picture used behind an advent door, as a background or as a filling counts as used', () => {
    const p = busyCard();
    p.background.imageAssetId = 'a_removed';
    p.advent = { v: 1, date: null, doors: 7, seed: 1, behind: { '3': { kind: 'photo', assetId: 'a_made' } }, at: {} } as unknown as Project['advent'];
    expect(giveDoc(p).assetIds.sort()).toEqual(['a_made', 'a_mask', 'a_removed', 'a_used']);
  });
});

describe('a copy to give to somebody: the file', () => {
  it('holds the card, its pictures and the preview, and nothing else', () => {
    const p = busyCard();
    const { doc } = giveDoc(p);
    const bytes = packGiveCopy(
      doc,
      [
        { id: 'a_used', mime: 'image/jpeg', bytes: Uint8Array.from([1, 2, 3]) },
        { id: 'a_mask', mime: 'image/png', bytes: Uint8Array.from([4, 5]) },
        { id: 'a_removed', mime: 'image/jpeg', bytes: Uint8Array.from([6]) }, // handed in by mistake: the card does not list it
      ],
      Uint8Array.from([9]),
    );
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual(['assets/a_mask.png', 'assets/a_used.jpg', 'assets/thumbnail.png', 'project.json']);
    expect(JSON.parse(strFromU8(files['project.json']))).toEqual(JSON.parse(JSON.stringify(doc)));
  });

  it('a large and very even card is given so that it opens again', () => {
    const p = createProject({ name: 'x' });
    const star = createTextLayer(p, 'A');
    p.layers = Array.from({ length: 9000 }, (_, i) => ({ ...star, id: `s${i}` }));
    // blank pictures, 40 MB together
    const blank = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, mime: 'image/png', bytes: new Uint8Array(8 * 1024 ** 2) }));
    p.assets = Object.fromEntries(blank.map((b) => [b.id, meta(b.id, 'source', b.id, { mime: 'image/png' })]));
    p.layers.push(...blank.map((b) => createImageLayer(p, { sourceAssetId: b.id, maskAssetId: null, crop: { x: 0, y: 0, w: 4, h: 3 }, name: 'blank' })));
    const { doc } = giveDoc(p);
    const file = packGiveCopy(doc, blank);
    expect(tooBigToOpen(file, doc)).toBeNull();
    const back = unpackProject(file);
    expect(back.project.layers).toHaveLength(9005);
    expect(back.assets.size).toBe(5);
  });

  it('a picture whose id would be a path is not written', () => {
    const p = busyCard();
    const { doc } = giveDoc(p);
    doc.assets['../x'] = { ...doc.assets.a_used, id: '../x' };
    const files = unzipSync(packGiveCopy(doc, [{ id: '../x', mime: 'image/png', bytes: Uint8Array.from([1]) }, { id: 'a_used', mime: 'image/jpeg', bytes: Uint8Array.from([2]) }]));
    expect(Object.keys(files).sort()).toEqual(['assets/a_used.jpg', 'project.json']);
  });

  it('says in one line what is in it and what is not', () => {
    const s = giveSummary(busyCard(), 12);
    expect(s).toMatchObject({ pictures: 1, unused: 3, references: 1, steps: 12, scraps: 2, unseen: { hidden: 0, outside: 0, torn: 0, sounds: 0, soundsUsed: 0 } });
    const line = giveLine(s);
    expect(line.inside).toBe('In the file: the card as it is now and the 1 picture on it.');
    expect(line.left).toBe('Left out: your 12 undo steps, 3 pictures that are not on the card, the mood board (1 picture), the scraps on your desk and the names of your photo files.');
    expect(giveLine(giveSummary(createProject({ name: 'x' }), 0))).toEqual({ inside: 'In the file: the card as it is now.', left: 'Left out: the names of your photo files.' });
  });
});

describe('a copy to give to somebody: what cannot be seen on the card', () => {
  const crop = { x: 0, y: 0, w: 400, h: 300 };
  /** A card with a photo, and one of each kind of thing that is on it without being seen. */
  function fullCard(): Project {
    const p = createProject({ name: 'x' });
    p.assets = {
      a: meta('a', 'source', 'IMG_1'),
      h: meta('h', 'source', 'IMG_2'),
      g: meta('g', 'source', 'IMG_3'),
      o: meta('o', 'source', 'IMG_4'),
      t: meta('t', 'source', 'IMG_5'),
      snd: meta('snd', 'audio', 'pet-barks.wav', { mime: 'audio/wav' }),
    };
    const photo = (id: string, name: string) => createImageLayer(p, { sourceAssetId: id, maskAssetId: null, crop, name });
    const seen = photo('a', 'seen');
    const hid = photo('h', 'hidden by its own eye');
    hid.visible = false;
    const words = createTextLayer(p, 'WORDS NOBODY SEES');
    words.visible = false;
    const inGroup = photo('g', 'hidden with its group');
    const off = photo('o', 'far off the card');
    off.transform.x = -5000;
    const torn = photo('t', 'a torn half');
    torn.fromDesk = { v: 1, keep: [[0, 0, 10, 0, 10, 10]] };
    const door = photo('a', 'a door taken off for a moment');
    door.visible = false;
    door.moves = { v: 1, id: 'm1', kind: 'flap', part: 'door', off: true };
    p.layers = [seen, hid, words, inGroup, off, torn, door];
    p.groups = { v: 1, list: [{ id: 'grp', name: 'a group that is switched off', visible: false, locked: false }], parent: { [inGroup.id]: 'grp' } };
    p.peels = [{ layerId: hid.id, x: 0, y: 0, rotation: 0, w: 1, h: 1 } as NonNullable<Project['peels']>[number]];
    return p;
  }

  it('hidden pieces, photos off the card and torn pieces stay behind, with their pictures', () => {
    const p = fullCard();
    const { doc, assetIds, unseen } = giveDoc(p);
    expect(unseen).toMatchObject({ hidden: 3, outside: 1, torn: 1 });
    expect(doc.layers.map((l) => l.name)).toEqual(['seen', 'a door taken off for a moment']);
    expect(assetIds).toEqual(['a']);
    const text = JSON.stringify(doc);
    for (const gone of ['WORDS NOBODY SEES', 'switched off', 'hidden', 'far off', 'torn half']) expect(text.includes(gone), gone).toBe(false);
    expect(doc.groups).toBeUndefined();
    expect(doc.peels).toEqual([]);
    // and the card opens
    const back = normalizeProject(JSON.parse(text));
    expect(back.layers).toHaveLength(2);
  });

  it('the same on a page that is not open', () => {
    const p = fullCard();
    const page = { face: { color: [1, 1, 1], imageAssetId: null }, layers: p.layers, groups: p.groups, peels: p.peels };
    p.opening = { v: 1, fold: 'side', open: 'front', parked: { back: page } } as unknown as Project['opening'];
    p.layers = [];
    delete p.groups;
    delete p.peels;
    const { doc, assetIds, unseen } = giveDoc(p);
    expect(unseen).toMatchObject({ hidden: 3, outside: 1, torn: 1 });
    expect(doc.opening!.parked.back!.layers.map((l) => l.name)).toEqual(['seen', 'a door taken off for a moment']);
    expect(assetIds).toEqual(['a']);
  });

  it('each kind goes along when the person says so, and only that kind', () => {
    const p = fullCard();
    expect(giveDoc(p, { hidden: true }).assetIds.sort()).toEqual(['a', 'g', 'h']);
    expect(giveDoc(p, { hidden: true }).doc.groups!.list[0].name).toBe('a group that is switched off');
    expect(giveDoc(p, { outside: true }).assetIds.sort()).toEqual(['a', 'o']);
    expect(giveDoc(p, { torn: true }).assetIds.sort()).toEqual(['a', 't']);
    expect(giveDoc(p, { hidden: true, outside: true, torn: true }).doc.layers).toHaveLength(7);
  });

  it('the dialog names each kind, with a tick box that is off, and says what stays out', () => {
    const p = fullCard();
    const s = giveSummary(p, 0);
    expect(giveChoices(s)).toEqual([
      { key: 'hidden', label: 'Take 3 hidden pieces along' },
      { key: 'outside', label: 'Take 1 photo that lies off the card along' },
      { key: 'torn', label: 'Take 1 torn piece along, with the part that was torn off' },
    ]);
    expect(giveLine(s)).toEqual({
      inside: 'In the file: the card as it is now and the 1 picture on it.',
      left: 'Left out: 3 hidden pieces, 1 photo that lies off the card, 1 torn piece, 4 pictures that are not on the card and the names of your photo files.',
    });
    const ticked = giveSummary(p, 0, { hidden: true });
    expect(giveLine(ticked).inside).toBe('In the file: the card as it is now and the 3 pictures on it.');
    expect(giveLine(ticked).left).toBe('Left out: 1 photo that lies off the card, 1 torn piece, 2 pictures that are not on the card and the names of your photo files.');
    expect(giveChoices(giveSummary(createProject({ name: 'x' }), 0))).toEqual([]);
  });

  it('a photo that only reaches over the edge of the card is on it', () => {
    const p = fullCard();
    const l = p.layers[4];
    l.transform.x = -20;
    expect(giveDoc(p).unseen.outside).toBe(0);
  });
});

describe('a copy to give to somebody: a card with a shape', () => {
  const crop = { x: 0, y: 0, w: 400, h: 300 };
  /** A heart, with one small photo in its middle and one in the upper left corner of the sheet. */
  function heartCard(): Project {
    const p = createProject({ name: 'x' });
    p.assets = { mid: meta('mid', 'source', 'IMG_1'), corner: meta('corner', 'source', 'IMG_2') };
    p.background.shape = { v: 1, kind: 'heart' };
    const small = (id: string, x: number, y: number) => {
      const l = createImageLayer(p, { sourceAssetId: id, maskAssetId: null, crop, name: id });
      const mm = p.canvas.dpi / 25.4;
      l.transform = { ...l.transform, x, y, rotation: 0, scale: (8 * mm) / (crop.w * l.sourceScale) };
      delete l.transform.aspect;
      return l;
    };
    const mm = p.canvas.dpi / 25.4;
    p.layers = [small('mid', p.canvas.widthPx / 2, p.canvas.heightPx / 2), small('corner', 6 * mm, 5 * mm)];
    return p;
  }

  it('a photo on the sheet but outside the shape is not on the card', () => {
    const p = heartCard();
    const { doc, assetIds, unseen } = giveDoc(p);
    expect(unseen.outside).toBe(1);
    expect(assetIds).toEqual(['mid']);
    expect(doc.layers.map((l) => l.name)).toEqual(['mid']);
    expect(giveChoices(giveSummary(p, 0))).toEqual([{ key: 'outside', label: 'Take 1 photo that lies off the card along' }]);
    // the same photo on a card that is a rectangle is on it
    delete p.background.shape;
    expect(giveDoc(p).unseen.outside).toBe(0);
  });

  it('a photo that sticks out over the edge is seen, and goes along', () => {
    const byPiece = heartCard();
    byPiece.layers[1].overEdge = 'out';
    expect(giveDoc(byPiece).unseen.outside).toBe(0);
    expect(giveDoc(byPiece).assetIds.sort()).toEqual(['corner', 'mid']);
    const byCard = heartCard();
    byCard.background.overEdge = 'out';
    expect(giveDoc(byCard).unseen.outside).toBe(0);
    // also half beside the sheet
    byCard.layers[1].transform.x = -10;
    expect(giveDoc(byCard).unseen.outside).toBe(0);
    // a piece that says "cut off at the edge" on such a card is not seen out there
    byCard.layers[1].overEdge = 'cut';
    expect(giveDoc(byCard).unseen.outside).toBe(1);
    // and far away from the card nothing is drawn
    byCard.layers[1].overEdge = 'out';
    byCard.layers[1].transform.x = -5 * byCard.canvas.widthPx;
    expect(giveDoc(byCard).unseen.outside).toBe(1);
  });

  it('the shape goes along as a line of numbers, also one taken from a piece that stays behind', () => {
    const p = heartCard();
    const ring: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    p.background.shape = { v: 1, kind: 'own', ring, aspect: 0.8, box: [0.1, 0.1, 0.8, 0.8] };
    // (what a later version might keep beside the line)
    Object.assign(p.background.shape, { from: p.layers[1].id, fromName: 'IMG_2', picture: 'corner' });
    p.layers[1].visible = false;
    const { doc, assetIds } = giveDoc(p);
    expect(doc.background.shape).toEqual({ v: 1, kind: 'own', ring, aspect: 0.8, box: [0.1, 0.1, 0.8, 0.8] });
    expect(assetIds).toEqual(['mid']);
    const text = JSON.stringify(doc);
    for (const gone of [p.layers[1].id, 'IMG_2', 'corner']) expect(text.includes(gone), gone).toBe(false);
    expect(normalizeProject(JSON.parse(text)).background.shape).toEqual(doc.background.shape);
  });
});

describe('a copy to give to somebody: the pet’s own sounds', () => {
  const clips = [
    { from: 0, len: 4, hz: 400 },
    { from: 4, len: 3, hz: 500 },
    { from: 7, len: 5, hz: 600 },
  ];
  function petCard(voice: string, used: number[]): Project {
    const p = createProject({ name: 'x' });
    p.assets = { snd: meta('snd', 'audio', 'pet-barks.wav', { mime: 'audio/wav' }) };
    p.puppet = { voice, mine: { assetId: 'snd', clips, used } } as unknown as Project['puppet'];
    return p;
  }

  it('sounds that are ticked and used go along; the others stay behind', () => {
    const { doc, assetIds, unseen, sound } = giveDoc(petCard('mine', [2, 0]));
    expect(unseen).toMatchObject({ sounds: 1, soundsUsed: 2 });
    expect(assetIds).toEqual(['snd']);
    expect(sound).toEqual({ assetId: 'snd', keep: [{ from: 0, len: 4 }, { from: 7, len: 5 }] });
    expect(doc.puppet!.mine).toEqual({ assetId: 'snd', clips: [{ from: 0, len: 4, hz: 400 }, { from: 4, len: 5, hz: 600 }], used: [0, 1] });
    // the file is cut to them
    const all = Float32Array.from({ length: 12 }, (_, i) => (i + 1) / 16);
    const cut = safeSound(wavBytes(all), sound!.keep)!;
    expect([...wavSamples(cut.buffer as ArrayBuffer)].map((x) => Math.round(x * 16))).toEqual([1, 2, 3, 4, 8, 9, 10, 11, 12]);
  });

  it('a recording the card does not use stays behind whole', () => {
    const { doc, assetIds, unseen } = giveDoc(petCard('dog', [0]));
    expect(unseen).toMatchObject({ sounds: 3, soundsUsed: 0 });
    expect(assetIds).toEqual([]);
    expect(doc.puppet!.mine).toBeUndefined();
    expect(doc.assets).toEqual({});
  });

  it('they go along when the person says so, and the dialog says which do', () => {
    const p = petCard('mine', [1]);
    const all = giveDoc(p, { sounds: true });
    expect(all.sound).toBeUndefined();
    expect(all.doc.puppet!.mine).toEqual(p.puppet!.mine);
    expect(giveChoices(giveSummary(p, 0))).toEqual([{ key: 'sounds', label: 'Take 2 sounds of your pet along that the card does not use' }]);
    expect(giveLine(giveSummary(p, 0))).toEqual({ inside: 'In the file: the card as it is now and 1 sound of your pet.', left: 'Left out: 2 sounds of your pet that the card does not use and the names of your photo files.' });
    expect(giveLine(giveSummary(p, 0, { sounds: true })).inside).toBe('In the file: the card as it is now and 3 sounds of your pet.');
    expect(giveDoc(petCard('dog', [0]), { sounds: true }).assetIds).toEqual(['snd']);
  });

  it('only the sound itself is written: a file with anything else in it does not go along', () => {
    const plain = wavBytes(Float32Array.from([0.25, -0.25, 0.5]));
    expect(safeSound(plain)).toEqual(plain);
    const longer = new Uint8Array(plain.length + 20);
    longer.set(plain);
    longer.set(Uint8Array.from('LIST a note here', (c) => c.charCodeAt(0)), plain.length);
    expect(safeSound(longer)).toEqual(plain);
    const other = plain.slice();
    other[22] = 2; // two channels: not what the program writes
    expect(safeSound(other)).toBeNull();
    expect(safeSound(Uint8Array.from('ID3 some other sound file, with words in it....', (c) => c.charCodeAt(0)))).toBeNull();
    expect(safeSound(plain, [{ from: 2, len: 5 }])).toBeNull();
  });
});

describe('a copy to give to somebody: only what the lists name', () => {
  it('a text at a place no list names is not written, at any depth', () => {
    const p = busyCard();
    const add = (to: unknown, value: unknown): void => void ((to as Record<string, unknown>).addedLater = value);
    add(p.layers[0], 'A NOTE ON A PIECE');
    add(p.layers[0].look, { deep: ['A NOTE IN A LIST'] });
    add(p.background, 'A NOTE ON THE BACKGROUND');
    add(p.finish, { text: 'A NOTE IN THE FINISH' });
    add(p.canvas, 'A NOTE ON THE SIZE');
    p.layers[1].fromDesk = { v: 1, creased: 3, text: 'THE WORDS A PIECE WAS TORN FROM' };
    const { doc } = giveDoc(p);
    const text = JSON.stringify(doc);
    for (const gone of ['A NOTE', 'THE WORDS A PIECE']) expect(text.includes(gone), gone).toBe(false);
    expect(doc.layers[1].fromDesk).toEqual({ v: 1, creased: 3 });
    // numbers and the program's own fixed words pass
    add(p.layers[0], { n: 3, on: true, kind: 'inside-left' });
    expect((giveDoc(p).doc.layers[0] as unknown as Record<string, unknown>).addedLater).toEqual({ n: 3, on: true, kind: 'inside-left' });
  });

  it('what the lists do name is written as it is', () => {
    const p = createProject({ name: 'A card for Grandma, 2026!' });
    p.layers = [createTextLayer(p, 'Happy birthday,\ndear Grandma'), createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 4, h: 3 }, name: 'A photo' })];
    p.assets = { a: meta('a', 'source', 'x') };
    const { doc } = giveDoc(p);
    expect(doc.layers).toEqual(p.layers);
    for (const k of ['id', 'name', 'styleId', 'canvas', 'background', 'lighting', 'finish', 'pieceDefaults', 'editMode'] as const) expect(doc[k], k).toEqual(p[k]);
  });

  it('a piece named after a photo that is no longer on the card loses that name too, and the copy does not say when the card was made', () => {
    const p = busyCard();
    p.layers[1].name = 'the photo we took off again, as words';
    p.createdAt = 1_700_000_000_000;
    p.updatedAt = 1_700_000_500_000;
    const { doc } = giveDoc(p);
    expect(doc.layers[1].name).toBe('Photo, as words');
    expect('createdAt' in doc || 'updatedAt' in doc).toBe(false);
    expect(JSON.stringify(doc).includes('17000')).toBe(false);
    expect(Number.isFinite(normalizeProject(JSON.parse(JSON.stringify(doc))).createdAt)).toBe(true);
  });
});

describe('a copy to give to somebody: cut-out photos', () => {
  // a 20 x 10 photo; the cut-out is the block x 8..11, y 3..6
  const w = 20;
  const h = 10;
  const mask = new Uint8Array(w * h);
  for (let y = 3; y <= 6; y++) for (let x = 8; x <= 11; x++) mask[y * w + x] = 255;
  const whole = { x: 0, y: 0, w, h };

  it('keeps the cut-out and a border around it, row by row', () => {
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: w, height: h, data: mask }, margin: 2 }]);
    expect([...s.x0].map((a, y) => (s.x1[y] > a ? [a, s.x1[y]] : null))).toEqual([null, [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], null]);
    expect(hiddenPixels(w, s)).toBe(w * h - 8 * 8);
  });

  it('keeps the whole crop of a piece that is not cut out, and everything two pieces need together', () => {
    const s = keepSpans(w, h, [
      { crop: { x: 0, y: 0, w: 4, h: 2 }, margin: 0 },
      { crop: whole, mask: { width: w, height: h, data: mask }, margin: 0 },
    ]);
    expect([s.x0[0], s.x1[0]]).toEqual([0, 4]);
    expect([s.x0[3], s.x1[3]]).toEqual([8, 12]);
    expect(s.x1[8]).toBeLessThanOrEqual(s.x0[8]);
  });

  it('a cut-out of another size than its photo is not trusted: the whole crop stays', () => {
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: 5, height: 5, data: new Uint8Array(25) }, margin: 0 }]);
    expect(hiddenPixels(w, s)).toBe(0);
  });

  it('paints over what cannot show and leaves the rest exactly as it was', () => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < px.length; i++) px[i] = (i * 7) % 251;
    const before = px.slice();
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: w, height: h, data: mask }, margin: 1 }]);
    paintHidden(px, w, s, 244);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const kept = y >= 2 && y <= 7 && x >= 7 && x <= 12;
        if (kept) expect([...px.subarray(i, i + 4)]).toEqual([...before.subarray(i, i + 4)]);
        else expect([px[i], px[i + 1], px[i + 2], px[i + 3]]).toEqual([244, 244, 244, before[i + 3]]);
      }
  });

  it('a photo that is also used whole is left alone', () => {
    const p = busyCard();
    expect([...trimCandidates(giveDoc(p).doc).keys()]).toEqual(['a_used']);
    p.background.imageAssetId = 'a_used';
    expect([...trimCandidates(giveDoc(p).doc).keys()]).toEqual([]);
  });

  it('the border grows with the margin left around the subject and shrinks with how large the photo is printed', () => {
    const p = busyCard();
    const l = p.layers[0];
    if (l.kind !== 'image') throw new Error('test card');
    const base = trimMargin(p, l);
    expect(base).toBeGreaterThan(8);
    expect(trimMargin(p, { ...l, look: { ...l.look, cut: { ...l.look.cut, marginMm: 10 } } })).toBeGreaterThan(base);
    expect(trimMargin(p, { ...l, sourceScale: l.sourceScale * 2 })).toBeLessThan(base);
  });
});
