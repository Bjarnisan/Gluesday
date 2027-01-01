import { describe, expect, it } from 'vitest';
import { CRAFT_DEFAULTS, CRAFT_KINDS } from '../../craftbox/model';
import { CREASE_MIME } from '../../crumple/record';
import { createGlitterLayer } from '../../glitter/model';
import { encodeFileHistory, readFileHistory } from '../../project/history/file';
import { cardAssets, makeRaw, ordinaryEdits, Sim, smallCard, zipWithHistory } from '../../project/history/__tests__/helpers';
import { encodeRecordHistory, restoreRecordHistory } from '../../project/history/record';
import { normalizeProject, unpackProject } from '../../project/zip';
import { TISSUES } from '../candle';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../factory';
import { BACKGROUND_COLOURS, isColour, LAYER_COLOURS, readBackgroundColours, readLayerColours } from '../fileColours';
import { STYLES } from '../styles';
import type { AssetMeta, Project } from '../types';
import { textsOf } from './modelTexts';

type Any = Record<string, unknown>;
const MODEL = 'model/types.ts';

// --- what the model says ------------------------------------------------------------------------------------------------

/** Colours that a reader of their own takes in (not in the tables of fileColours.ts). Seen from a layer. */
const OTHER_LAYER_COLOURS = ['.window.tissue', '.look.paper.sheet.ground', '.look.paper.sheet.flecks[].c'];
/** The same, seen from the project. `*` = each page. */
const OTHER_PROJECT_COLOURS = [
  '.background.paper.sheet.ground', '.background.paper.sheet.flecks[].c', '.opening.parked.*.face.color',
  '.sheets.list[].ground', '.sheets.list[].flecks[].c', '.finish.capture.render.backdropColour',
  '.desk.events[].c', '.desk.events[].ink[].c', '.desk.events[].paper.c', '.desk.events[].paper.c[]', '.desk.events[].was.paper.c', '.desk.events[].was.paper.c[]',
];
const LAYER_FIELDS = [...Object.keys(LAYER_COLOURS).map((k) => `.${k}`), ...OTHER_LAYER_COLOURS];
const PROJECT_FIELDS = [...Object.keys(BACKGROUND_COLOURS).map((k) => `.background.${k}`), ...OTHER_PROJECT_COLOURS];

/** Texts that are no colours: names, words, ids, packed data. A new text field belongs here or in a table of fileColours.ts. */
const LAYER_TEXTS = new Set([
  '.id', '.name', '.text', '.word', '.fontId', '.sourceAssetId', '.maskAssetId', '.depositId', '.fill.assetId', '.paintSubject.of', '.paintSubject.mask',
  '.look.paper.sheetId', '.look.paper.sheet.id', '.sheet', '.burn.data', '.spill.data', '.follow.glue[]', '.holds.ids[]', '.moves.id', '.moves.part', '.snow.id',
  '.written.strokes[].on[].id', '.fromDesk.text',
  '.inks[]', '.actions[].ink', '.actions[].mix.ink', // names of glitters (glitter/inks), not their colours
  '.spots.of', '.spots.list[].ink', '.spots.things[].ink', '.spots.things[].p.ink2', '.spots.things[].p.d', '.spots.list[].p.ink2', '.spots.list[].p.d', // glitter on bright spots: a layer id, names of glitters, packed levels
]);
const PROJECT_TEXTS = new Set([
  '.id', '.name', '.styleId', '.canvas.presetId', '.referenceAssetIds[]', '.background.imageAssetId', '.background.paper.sheetId', '.background.paper.sheet.id',
  '.assets{}.id', '.assets{}.name', '.assets{}.mime', '.assets{}.parentId', '.assets{}.prompt', '.assets{}.source.author', '.assets{}.source.category',
  '.assets{}.source.description', '.assets{}.source.file', '.assets{}.source.license', '.assets{}.source.pageUrl', '.assets{}.source.url',
  '.lighting.rig.presetId', '.lighting.rig.fills[].id', '.groups.list[].id', '.groups.list[].name', '.groups.parent{}', '.peels[].layerId', '.dryFitMoves[].layerId',
  '.burn.data', '.spill.data', '.sheets.list[].id', '.crease.sheets[]', '.crease.letters{}.text',
  '.advent.date', '.advent.behind{}.assetId', '.advent.behind{}.layerId', '.advent.behind{}.text', '.puppet.layerId', '.puppet.words', '.puppet.mine.assetId',
  '.finish.capture.film.stamp.date', '.finish.capture.film.stamp.time', '.finish.capture.vhs.stamp.date', '.finish.capture.vhs.stamp.time',
  '.desk.events[].id', '.desk.events[].of', '.desk.events[].pile.k', '.desk.events[].paper.pic.a', '.desk.events[].was.paper.pic.a', '.desk.events[].taken[]',
  // (what a thrown-away photo keeps of its glitter: the same record as a glue layer's '.spots')
  '.desk.events[].spots.rec.of', '.desk.events[].spots.rec.list[].ink', '.desk.events[].spots.rec.things[].ink', '.desk.events[].spots.rec.things[].p.ink2', '.desk.events[].spots.rec.things[].p.d', '.desk.events[].spots.rec.list[].p.ink2', '.desk.events[].spots.rec.list[].p.d',
  '.opening.parked.*.face.imageAssetId', '.opening.parked.*.burn.data', '.opening.parked.*.spill.data', '.opening.parked.*.peels[].layerId',
  '.opening.parked.*.groups.list[].id', '.opening.parked.*.groups.list[].name', '.opening.parked.*.groups.parent{}',
]);
/** Everywhere the project keeps whole layers. */
const LAYER_PLACES = ['.layers[]', '.opening.parked.*.layers[]', '.crease.fell[].layer', '.sewnBack[]', '.desk.events[].src'];
const anyPage = (p: string) => p.replace(/^\.opening\.parked\.(front|back|inside-left|inside-right)/, '.opening.parked.*');

describe('the project model', () => {
  const project = textsOf(MODEL, 'Project', ['Layer']);
  const layer = textsOf(MODEL, 'Layer', ['Layer']);

  it('every text field is a colour that is checked, or known to be no colour', () => {
    expect(layer.texts.size).toBeGreaterThan(30);
    expect(project.texts.size).toBeGreaterThan(80);
    expect([...layer.texts].filter((t) => !LAYER_FIELDS.includes(t) && !LAYER_TEXTS.has(t)), 'new text fields of a layer').toEqual([]);
    expect([...project.texts].map(anyPage).filter((t) => !PROJECT_FIELDS.includes(t) && !PROJECT_TEXTS.has(t)), 'new text fields of the project').toEqual([]);
    expect([...layer.open, ...project.open], 'fields of an unknown type').toEqual([]);
  });

  it('every place that keeps whole layers is one the tests below fill', () => {
    const places = [...(project.places.get('Layer') ?? [])].map(anyPage);
    expect(places).toContain('.layers[]');
    expect(places.filter((p) => !LAYER_PLACES.includes(p))).toEqual([]);
    expect([...layer.places.keys()], 'a layer inside a layer').toEqual([]);
  });

  it('no table names a field that is gone', () => {
    const gone = (list: string[], has: Set<string>) => list.filter((f) => !has.has(f));
    expect(gone(LAYER_FIELDS, layer.texts)).toEqual([]);
    // (the memory of the paper under a printed picture is typed where it is used, ui/ai/assetActions.ts)
    expect(gone(PROJECT_FIELDS.filter((f) => !f.includes('paperBeforePicture')), new Set([...project.texts].map(anyPage)))).toEqual([]);
  });
});

// --- a card with a colour in every one of those fields --------------------------------------------------------------------

const RED = '#c8102e';
const strokes = () => ({ strokes: [{ tool: 'felt', color: '#1f3f99', widthMm: 1, points: [[0, 0], [5, 5]] }] });
const sheet = () => ({ id: 'sh_1', seed: 4, skill: 0.5, ground: '#e9dfc8', flecks: [{ c: '#2e8b57', share: 1 }], x: 0, y: 0 });

/** One layer of every kind that has a colour; together they fill all LAYER_FIELDS. */
function colouredLayers(p: Project, tag: string): Any[] {
  const name = (l: object, id: string): Any => ({ ...(structuredClone(l) as Any), id: `l_${tag}_${id}` });
  const text = name(createTextLayer(p, 'Merry'), 'text');
  Object.assign(text, { palette: [RED, '#2f7a45', '#f5f5f5'], letterColors: [null, '#f3c34a', null], backingColor: '#fbf6e8' });
  const drawn = name(createTextLayer(p, ''), 'drawn');
  drawn.written = { v: 1, tool: 'felt', strokes: [{ t: 'felt', c: '#111111', w: 10, p: [0, 0, 5, 5], k: 50, s: 1 }] };
  const shape = name(createShapeLayer(p, 'star', '#b3202a'), 'shape');
  shape.window = { v: 1, tissue: TISSUES[0] };
  shape.look = { paper: { type: 'construction', tint: '#dfe8d8', marks: strokes(), sheet: sheet() }, glue: { type: 'stitched', thread: '#884422' } };
  const tape = name(createTapeLayer(p, 40, 40), 'tape');
  tape.color = '#e8b23a';
  const button = { ...name(createShapeLayer(p, 'circle'), 'button'), kind: 'craft', craft: 'button', v: 1, sizeMm: 12, color: '#3355aa', sewn: '#ffffff' } as Any;
  delete button.fill;
  return [text, drawn, shape, tape, button];
}

const OUT = [[[0, 0, 100, 0, 100, 100]]];
/** `open`: the page that lies on top, the other three are parked. */
function colouredCard(open: 'front' | 'back'): Any {
  const base = createProject();
  const p = structuredClone(base) as unknown as Any;
  const bg = p.background as { color: string; paper: Any } & Any;
  bg.color = '#f1e4d0';
  Object.assign(bg.paper, { tint: '#f5efe0', marks: strokes(), sheet: sheet() });
  bg.paperBeforePicture = { from: { type: 'construction', tint: '#1b3a5c' }, to: { type: 'cardstock', tint: '#ffffff' } };
  p.layers = colouredLayers(base, 'main');
  p.sewnBack = colouredLayers(base, 'sewn');
  p.sheets = { v: 1, list: [sheet()] };
  const finish = p.finish as Any;
  finish.capture = { ...(finish.capture as Any), render: { ...((finish.capture as Any)?.render as Any), backdropColour: '#d8dde3' } };
  p.assets = { a_crease: { id: 'a_crease', kind: 'crease', name: 'c', mime: CREASE_MIME, width: 0, height: 0, createdAt: 1 } satisfies AssetMeta };
  p.crease = { v: 1, sheets: ['a_crease'], relief: 1, at: {}, fell: colouredLayers(base, 'fell').map((layer, index) => ({ layer, index })) };
  const parked: Any = {};
  for (const page of ['front', 'inside-left', 'inside-right', 'back']) if (page !== open) parked[page] = { face: { color: '#eadfca', imageAssetId: null }, layers: colouredLayers(base, page) };
  p.opening = { v: 1, fold: 'side', open, parked };
  const paper = () => ({ t: 'construction', c: '#aa3322' }), papers = () => ({ t: 'construction', c: ['#aa3322', '#33aa22'] });
  p.desk = {
    v: 1,
    events: [
      { id: 's1', sd: 1, k: 'cut', of: 'x', was: { tool: 'scissors', paper: paper(), out: OUT } },
      { id: 's2', sd: 1, k: 'cut', of: 'x', was: { tool: 'scissors', paper: papers(), out: OUT } },
      ...colouredLayers(base, 'desk').map((src, i) => ({ id: `s${3 + i}`, sd: 1, k: 'discard', of: 'x', how: 'aside', tool: 'scissors', paper: i % 2 ? papers() : paper(), out: OUT, ink: [{ t: 'felt', c: '#112233', w: 10, p: [0, 0, 5, 5] }], src })),
      { id: 's20', sd: 1, k: 'tape', of: 'x', what: 'end', tape: 'washi', c: '#e8b23a', w: 15, l: 30 },
      { id: 's21', sd: 1, k: 'specks', c: '#ffffff', n: 10, dir: 0 },
    ],
  };
  return p;
}

/** Calls `f` for every value at a path (`.a.b[].c`, `*` = each key). */
function each(root: unknown, path: string, f: (holder: Any, key: string) => void): void {
  const steps = path.replace(/\[\]/g, '.*').split('.').filter(Boolean);
  const go = (v: unknown, i: number): void => {
    if (!v || typeof v !== 'object') return;
    const o = v as Any;
    for (const k of steps[i] === '*' ? Object.keys(o) : steps[i] in o ? [steps[i]] : []) i === steps.length - 1 ? f(o, k) : go(o[k], i + 1);
  };
  go(root, 0);
}
const at = (root: unknown, path: string): unknown[] => {
  const out: unknown[] = [];
  each(root, path, (o, k) => out.push(o[k]));
  return out;
};
const DESK_PAPERS = /\.paper\.c$/; // one colour, or a list of them
const colourLeaves = (vs: unknown[]) => vs.flat();

const inModel = new Set([...(textsOf(MODEL, 'Project', ['Layer']).places.get('Layer') ?? [])].map(anyPage));
/** Every colour field, everywhere it can be in a file. */
const FIELDS = [...PROJECT_FIELDS, ...LAYER_PLACES.flatMap((p) => LAYER_FIELDS.map((f) => p + f))];
/** Read from no file: put there by the program while it draws. */
const NEVER_STORED = (f: string) => f.startsWith('.sewnBack') || f.includes('.paper.sheet.') || (f.startsWith('.desk.events[].src') && !inModel.has('.desk.events[].src'));

const NO_COLOURS: unknown[] = [
  'url(//host.example/a)', '#fff;background:url(//host.example/a)', 'image-set("//host.example/a" 1x)', 'red', 'var(--x)', '', ' #ffffff', '#ffffff ', '#ffffff\n', '#ggg000', '#12345', '#12345678',
  5, true, {}, { toString: 'x' }, [], [RED],
];

describe('colours from a file', () => {
  const cards = [colouredCard('front'), colouredCard('back')];

  it('the test card has a colour in every field', () => {
    for (const f of FIELDS) {
      const n = cards.reduce((sum, c) => sum + colourLeaves(at(c, f)).filter((v) => v !== null).length, 0);
      expect(n, f).toBeGreaterThan(0);
    }
  });

  it('good colours come back as they were', () => {
    for (const card of cards) {
      const got = normalizeProject(structuredClone(card));
      for (const f of FIELDS) {
        if (NEVER_STORED(f)) expect(at(got, f), f).toEqual([]);
        else expect(at(got, f), f).toEqual(at(card, f));
      }
    }
  });

  it('null stays null where the model allows it, and nowhere else', () => {
    const may = new Set([...textsOf(MODEL, 'Project', ['Layer']).nullable].map(anyPage));
    const layer = textsOf(MODEL, 'Layer', ['Layer']).nullable;
    for (const p of LAYER_PLACES) for (const f of layer) may.add(p + f);
    for (const f of ['.background.paperBeforePicture.from.tint', '.background.paperBeforePicture.to.tint']) may.add(f);
    expect(FIELDS.filter((f) => may.has(f))).toEqual(expect.arrayContaining(['.background.paper.tint', '.layers[].look.paper.tint', '.layers[].backingColor']));
    for (const f of FIELDS.filter((x) => !NEVER_STORED(x))) {
      for (const card of cards) {
        const file = structuredClone(card);
        each(file, f, (o, k) => (o[k] = null));
        const got = colourLeaves(at(normalizeProject(file), f));
        if (may.has(f)) expect(got, f).toEqual(at(file, f));
        else expect(got.filter((v) => v === null), f).toEqual([]);
      }
    }
  });

  it('the short form is a colour too, and stays as it is', () => {
    const card = structuredClone(cards[0]);
    for (const f of Object.keys(LAYER_COLOURS)) each(card, `.layers[].${f}`, (o, k) => (o[k] = '#abc'));
    const got = normalizeProject(card);
    for (const f of Object.keys(LAYER_COLOURS).filter((k) => k !== 'sewn')) expect(at(got, `.layers[].${f}`).filter((v) => v === '#abc').length, f).toBeGreaterThan(0);
  });

  it.each(FIELDS)('%s: anything else becomes the default', (f) => {
    for (const card of cards) {
      const before = at(normalizeProject(structuredClone(card)), '.layers[].id');
      for (const bad of NO_COLOURS) {
        const file = structuredClone(card);
        each(file, f, (o, k) => (o[k] = structuredClone(bad)));
        const got = normalizeProject(file);
        for (const v of DESK_PAPERS.test(f) ? colourLeaves(at(got, f)) : at(got, f)) expect(v === null || v === undefined || isColour(v), `${JSON.stringify(bad)} -> ${JSON.stringify(v)}`).toBe(true);
        expect(JSON.stringify(got)).not.toContain('host.example');
        expect(at(got, '.layers[].id'), 'no piece is lost').toEqual(before);
      }
    }
  });

  it('a list or a block that is something else becomes the default as well', () => {
    for (const f of ['palette', 'letterColors', 'fill', 'written.strokes', 'look.paper.marks.strokes']) {
      for (const bad of ['url(//host.example/a)', 5, { 0: 'url(//host.example/a)' }]) {
        if (f === 'fill' && typeof bad === 'object') continue; // (a block may have fields nobody reads)
        const file = structuredClone(cards[0]);
        each(file, `.layers[].${f}`, (o, k) => (o[k] = structuredClone(bad)));
        const got = normalizeProject(file);
        expect(JSON.stringify(got), f).not.toContain('host.example');
        expect(got.layers.length).toBe((cards[0].layers as unknown[]).length);
      }
    }
    const text = structuredClone(cards[0]);
    each(text, '.layers[].palette', (o, k) => (o[k] = 'red'));
    expect((normalizeProject(text).layers[0] as unknown as { palette: string[] }).palette.length).toBeGreaterThan(0);
  });

  it('a list keeps its other colours, in their places', () => {
    const file = structuredClone(cards[0]);
    const l = (file.layers as Any[])[0];
    (l.palette as unknown[])[1] = 'red';
    (l.letterColors as unknown[])[1] = 'red';
    const got = normalizeProject(file).layers[0] as unknown as { palette: string[]; letterColors: (string | null)[] };
    expect([got.palette.length, got.palette[0], got.palette[2], isColour(got.palette[1])]).toEqual([3, RED, '#f5f5f5', true]);
    expect(got.letterColors).toEqual([null, null, null]);
  });
});

describe('the other ways in', () => {
  const BAD = 'url(//host.example/a)';
  /** A card in which some earlier and later steps, and the card itself, have a bad colour. */
  function sim(): Sim {
    const s = new Sim(smallCard());
    ordinaryEdits(s, 12);
    s.edit('bad', (d) => {
      (d as unknown as Any).background = { ...d.background, color: BAD };
      const l = createTapeLayer(d as Project, 10, 10) as unknown as Any;
      d.layers.push({ ...l, id: 'l_bad', color: BAD } as never);
    });
    s.edit('worse', (d) => void ((d.layers[d.layers.length - 1] as unknown as Any).look = { paper: { tint: BAD }, glue: { thread: BAD } }));
    s.edit('later', (d) => void (d.name = 'later'));
    s.undo();
    return s;
  }
  const clean = (ps: Project[]) => {
    expect(ps.length).toBeGreaterThan(5);
    for (const p of ps) {
      expect(JSON.stringify(p)).not.toContain('host.example');
      expect(isColour(p.background.color)).toBe(true);
    }
  };

  it('history steps in a file', () => {
    const s = sim();
    const enc = encodeFileHistory(s.project, s.past, s.future, { maxSteps: 150, keepRemovedPictures: false, packedAssetIds: new Set(Object.keys(s.project.assets)), missingAssetIds: new Set(), assetSize: () => 1000, assetMeta: () => null, now: 1, build: 'test' });
    const bytes = zipWithHistory(s.project, cardAssets(s.project), enc);
    const up = unpackProject(bytes);
    const h = readFileHistory(makeRaw(bytes), up.project, { renamedFrom: null, isRegistered: () => true });
    expect([h.past.length, h.future.length]).toEqual([s.past.length, s.future.length]);
    clean([up.project, ...h.past.map((e) => e.project), ...h.future.map((e) => e.project)]);
  });

  it('autosave and recovery', () => {
    const s = sim();
    const enc = encodeRecordHistory(s.project, s.past, s.future, { assetSize: () => 1000 });
    const r = restoreRecordHistory(structuredClone({ project: s.project, history: enc.history }), 0, { isRegistered: () => true });
    expect([r.past.length, r.future.length]).toEqual([s.past.length, s.future.length]);
    clean([r.project, ...r.past.map((e) => e.project), ...r.future.map((e) => e.project)]);
  });
});

describe('what the program writes itself', () => {
  it('is never changed: every style, every kind of piece, every craft box thing', () => {
    expect(STYLES.length).toBeGreaterThan(5);
    for (const s of STYLES) {
      const p = createProject({ styleId: s.id });
      expect(s.palette.every(isColour), s.id).toBe(true);
      expect(readBackgroundColours(p.background, {}), s.id).toBe(p.background);
      for (const l of [createTextLayer(p, 'Hello'), createShapeLayer(p, 'star'), createTapeLayer(p, 1, 1), createGlueLayer(p), createGlitterLayer(p), createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 10, h: 10 } })]) expect(readLayerColours(l, {}), `${s.id} ${l.kind}`).toBe(l);
    }
    for (const k of CRAFT_KINDS) expect(isColour(CRAFT_DEFAULTS[k].color), k).toBe(true);
    expect(TISSUES.every(isColour)).toBe(true);
  });
});
