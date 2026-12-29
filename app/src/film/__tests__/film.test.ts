import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { foldCard, PAGE_MARKS, pageContent } from '../../model/pages';
import type { LayerKind, Project } from '../../model/types';
import { writeMp4 } from '../mp4';
import { END_POSES, FPS, filmScript, filmSeconds, inLetters, INTRO_POSES, LAND, motionOf, onPage, poseCost, rowPlan, type Motion } from '../plan';
import { writeWebm } from '../webm';

const layer = (id: string, x = 500, more: object = {}) => ({ id, kind: 'shape', name: id, visible: true, transform: { x, y: 0, rotation: 0, scale: 1 }, ...more });
const card = (layers: ReturnType<typeof layer>[], more: object = {}) => ({ id: 'p', canvas: { widthPx: 1000, heightPx: 1400 }, layers, ...more }) as unknown as Project;
const ev = (id: string, k: string, of: string, more: object = {}) => ({ id, sd: 1, k, of, ...more });
const kinds = (s: ReturnType<typeof filmScript>) => s.beats.map((b) => `${b.kind} ${b.ids.join('+')}`);

describe('film script', () => {
  const a = layer('a'), photo = layer('photo'), b = layer('b', 100), b2 = layer('b'), hidden = layer('h', 0, { visible: false });
  const desk = { v: 1, events: [ev('s1', 'cut', 'a'), ev('s2', 'cut', 'photo', { was: {} }), ev('s3', 'discard', 'photo'), ev('s4', 'cut', 'b'), ev('s5', 'cut', 'b', { was: {} })] };
  const history = [card([]), card([a]), card([a, photo]), card([a]), card([a, b]), card([a, b2]), card([a, b2, hidden], { desk, peels: [{}] })];

  it('leaves deleted and hidden pieces, their scraps and marks out unless mistakes are on', () => {
    const s = filmScript(history);
    expect(kinds(s)).toEqual(['add a', 'add b', 'move b']);
    const full = s.state(new Set(['a', 'b', 'h']), new Set(), new Set());
    expect(full.layers.map((l) => l.id)).toEqual(['a', 'b']);
    expect(full.peels).toBeUndefined();
    expect(full.desk?.events.map((e) => e.id)).toEqual(['s1', 's4']);
    expect(s.items.map((i) => i.key)).toEqual(['a', 'b']);
  });
  it('shows a deleted piece coming and going with mistakes on, and can leave it out again', () => {
    const s = filmScript(history, { mistakes: true });
    expect(kinds(s)).toEqual(['add a', 'add photo', 'remove photo', 'add b', 'move b']);
    expect(s.items.find((i) => i.mistake)?.label).toBe('photo (deleted)');
    expect(s.state(new Set(['a', 'photo']), new Set(), new Set()).layers.map((l) => l.id)).toEqual(['a', 'photo']);
    expect(kinds(filmScript(history, { mistakes: true, leftOut: new Set(['photo']) }))).toEqual(['add a', 'add b', 'move b']);
  });
  it('leaves out a piece hidden through its group, on the card or deleted', () => {
    const groups = { v: 1, list: [{ id: 'g', name: 'G', visible: false, locked: false }], parent: { x: 'g', y: 'g' } };
    const x = layer('x'), y = layer('y');
    // y was deleted while its group was hidden; x is still on the card, its own eye open
    const s = filmScript([card([]), card([a, x, y], { groups }), card([a, x], { groups })], { mistakes: true });
    expect(s.items.map((i) => i.key)).toEqual(['a']);
    expect(s.startWith).toEqual([]);
    expect(s.state(new Set(['a', 'x']), new Set(), new Set()).layers.map((l) => l.id)).toEqual(['a']);
  });
  it('puts a piece that is left out on the card from the start', () => {
    const s = filmScript(history, { leftOut: new Set(['a']) });
    expect(s.startWith).toEqual(['a']);
    expect(kinds(s)).toEqual(['add b', 'move b']);
  });
  it('squeezes a long history into the time asked for', () => {
    const many = Array.from({ length: 60 }, (_, i) => layer(`l${i}`));
    const s = filmScript([card([]), ...many.map((_, i) => card(many.slice(0, i + 1)))]);
    const poses = s.beats.reduce((n, x) => n + poseCost(x, s.layer(x.ids[0])), INTRO_POSES + END_POSES);
    expect(poses).toBeLessThanOrEqual(41 * FPS);
    expect(s.beats.flatMap((x) => x.ids).sort()).toEqual(many.map((l) => l.id).sort());
  });
  it('gets longer with the card, from all in full up to 40 s', () => {
    const made = (n: number) => {
      const many = Array.from({ length: n }, (_, i) => layer(`l${i}`, 500, { sticker: {} }));
      return filmScript([card([]), ...many.map((_, i) => card(many.slice(0, i + 1)))]);
    };
    const full = (s: ReturnType<typeof filmScript>) => s.beats.every((b) => b.style === 'full');
    expect(filmSeconds(made(4))).toBeLessThan(20);
    const busy = made(25); // 25 stickers: more than 20 s, and all of it fits in full
    expect(filmSeconds(busy)).toBeGreaterThan(20);
    expect(full(busy)).toBe(true);
    expect(filmSeconds(made(80))).toBeGreaterThan(35);
    expect(filmSeconds(made(80))).toBeLessThanOrEqual(40);
  });
  it('rubs out changed handwriting and writes it again', () => {
    const hand = (text: string) => ({ ...layer('t'), kind: 'text', text, written: { tool: 'felt' } }) as unknown as ReturnType<typeof layer>;
    const history = [card([]), card([hand('to Sam')]), card([hand('to Kim')])];
    expect(kinds(filmScript(history))).toEqual(['add t']);
    expect(kinds(filmScript(history, { mistakes: true }))).toEqual(['add t', 'retext t']);
  });
});

describe('rows of letters', () => {
  it('lays a word of nine in 1 to 1.5 s and a long text in at most 2.5 s', () => {
    const took = (n: number) => (rowPlan(n).lead + rowPlan(n).frames) / FPS;
    expect(took(9)).toBeGreaterThanOrEqual(1);
    expect(took(9)).toBeLessThanOrEqual(1.5);
    for (const n of [1, 2, 24, 60, 300]) expect(took(n)).toBeLessThanOrEqual(2.5);
  });
  it('takes every letter once, faster and faster, and leaves time for the last to lie', () => {
    const r = rowPlan(9);
    const gaps = r.starts.slice(1).map((s, i) => s - r.starts[i]);
    expect(r.starts).toHaveLength(9);
    expect(gaps[0]).toBeGreaterThan(gaps[gaps.length - 1]);
    gaps.forEach((g, i) => i && expect(g).toBeLessThanOrEqual(gaps[i - 1]));
    expect(r.frames).toBe(r.starts[8] + LAND + 1);
  });
  const word = (text: string, more: object = {}) => ({ ...layer('t'), kind: 'text', text, ...more }) as unknown as ReturnType<typeof layer>;
  it('costs lettering by its letters and leaves hand written words alone', () => {
    expect(poseCost({ kind: 'add', style: 'full', ids: ['t'] }, word('MERRY XMAS') as never)).toBe(18);
    expect(inLetters(word('hi', { written: {} }) as never)).toBe(false);
  });
  it('shows changed words only with mistakes on, and not for typing', () => {
    const history = [card([]), card([word('MER')]), card([word('MERRY')]), card([word('MERRY')]), card([word('MARRY')])];
    expect(kinds(filmScript(history))).toEqual(['add t']);
    const s = filmScript(history, { mistakes: true });
    expect(kinds(s)).toEqual(['add t', 'retext t']);
    const textAt = (stale: string[]) => (s.state(new Set(['t']), new Set(), new Set(), new Set(stale)).layers[0] as { text?: string }).text;
    expect([textAt(['t']), textAt([])]).toEqual(['MERRY', 'MARRY']);
    expect(filmScript(history.slice(0, 3), { mistakes: true }).rewrites).toEqual([]);
  });
});

describe('every kind of layer', () => {
  // (a new kind of layer fails to compile here until it is given a sample; tests/film/everyKind.mjs checks the pixels)
  const kindsOf: Record<LayerKind, [Motion, object][]> = {
    image: [['cut', {}], ['sticker', { sticker: {} }]],
    shape: [['cut', {}], ['sticker', { sticker: {} }]],
    text: [['letters', { text: 'HI' }], ['write', { text: 'hi', written: { tool: 'felt' } }], ['strokes', { text: '', written: { tool: 'crayon', strokes: [{ s: 1, p: [0, 0] }] } }]],
    tape: [['tape', {}]],
    glue: [['glue', {}]],
    glitter: [['glitter', {}]],
    craft: [['craft', { craft: 'button' }], ['craft', { craft: 'eyes' }], ['craft', { craft: 'cotton' }], ['line', { craft: 'yarn', path: [[0, 0], [9, 9]] }]],
  };
  const samples = Object.entries(kindsOf).flatMap(([kind, list]) => list.map(([motion, more], i) => ({ motion, l: { ...layer(`${kind}${i}`), kind, ...more } as unknown as ReturnType<typeof layer> })));
  it('has its own motion, gets time in the film and is on the card at the end', () => {
    const history = [card([]), ...samples.map((_, i) => card(samples.slice(0, i + 1).map((x) => x.l)))];
    const s = filmScript(history);
    const told = new Set(s.beats.filter((b) => b.kind === 'add').flatMap((b) => b.ids));
    const end = new Set(s.state(told, new Set(), new Set()).layers.map((l) => l.id));
    for (const x of samples) {
      expect(motionOf(x.l as never), x.l.id).toBe(x.motion);
      expect(told.has(x.l.id), x.l.id).toBe(true);
      expect(end.has(x.l.id), x.l.id).toBe(true);
      expect(poseCost({ kind: 'add', style: 'full', ids: [x.l.id] }, x.l as never)).toBeGreaterThan(0);
    }
    expect(motionOf({ kind: 'something new' } as never)).toBe('whole');
  });
  it('draws each batch of strokes when it was drawn', () => {
    const drawing = (n: number) => ({ ...layer('d'), kind: 'text', text: '', written: { tool: 'felt', strokes: Array.from({ length: n }, (_, i) => ({ s: i, p: [i, 0] })) } }) as unknown as ReturnType<typeof layer>;
    const a = layer('a');
    const s = filmScript([card([]), card([drawing(1)]), card([drawing(2)]), card([drawing(2), a]), card([drawing(3), a])]);
    expect(s.beats.map((b) => [b.kind, b.ids[0], b.from, b.upto])).toEqual([['add', 'd', 0, 2], ['add', 'a', undefined, undefined], ['draw', 'd', 2, 3]]);
    const strokes = (n: number) => (s.state(new Set(['d']), new Set(), new Set(), new Set(), new Map([['d', n]])).layers[0] as { written?: { strokes: unknown[] } } | undefined)?.written?.strokes.length;
    expect([strokes(0), strokes(2), strokes(3)]).toEqual([undefined, 2, 3]);
  });
  it('films every page of a card and ends on the front', () => {
    const face = { color: '#fff', imageAssetId: null };
    const base = { background: { ...face, paper: { type: 'cardstock', tint: null } } };
    const folded = (open: string, layers: unknown[], parked: object) => ({ ...card(layers as never), ...base, opening: { v: 1, fold: 'side', open, parked } }) as unknown as Project;
    const front = layer('f'), left = layer('in');
    const history = [
      { ...card([front]), ...base } as unknown as Project,
      folded('inside-left', [], { front: { face, layers: [front] } }),
      folded('inside-left', [left], { front: { face, layers: [front] } }),
    ];
    const s = filmScript(history);
    expect(s.pages!.map((p) => p.page)).toEqual(['inside-left', 'front']);
    expect(s.items.map((i) => i.key)).toEqual(['in', 'f']);
    expect(s.state(new Set(['f']), new Set(), new Set()).layers.map((l) => l.id)).toEqual(['f']);
  });
});

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

describe('video writers', () => {
  it('writes an EBML header and one cluster per key frame', () => {
    const chunk = (t: number, key: boolean) => ({ data: new Uint8Array([1, 2, 3]), timeMs: t, key });
    const out = writeWebm([chunk(0, true), chunk(100, false), chunk(200, true)], { width: 16, height: 16, codec: 'V_VP9', durationMs: 300 });
    expect([...out.slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect(hex(out).split('1f43b675').length - 1).toBe(2);
  });
  it('writes an MP4 whose chunk offset points at the first sample', () => {
    const data = new Uint8Array([9, 8, 7, 6]);
    const out = writeMp4([{ data, frame: 0, key: true }, { data, frame: 1, key: false }], { width: 16, height: 16, fps: 10, avcC: new Uint8Array([1, 0x4d, 0, 0x28]) });
    const view = new DataView(out.buffer);
    const at = hex(out).indexOf('7374636f') / 2; // 'stco'
    const dataAt = view.getUint32(at + 12);
    expect([...out.slice(dataAt, dataAt + 4)]).toEqual([9, 8, 7, 6]);
    expect(hex(out).indexOf('6d6f6f76')).toBeLessThan(hex(out).indexOf('6d646174')); // index before data
  });
});

describe('a page from before the card could open', () => {
  it('is clean paper: not the photo, the fire or the holes of the front', () => {
    const p = createProject({}), marks = Object.fromEntries(PAGE_MARKS.map((k) => [k, { v: 1 }]));
    const front = { ...p, ...marks, background: { ...p.background, imageAssetId: 'a_photo', imageZoom: 2 } } as unknown as Project;
    const inside = onPage(front, 'inside-right');
    for (const k of PAGE_MARKS) expect(inside[k], k).toBeUndefined();
    expect(inside.background.imageAssetId).toBeNull();
    expect(inside.background.imageZoom).toBeUndefined();
    expect(inside.background.color).toBe(pageContent(foldCard(front, 'side'), 'inside-right').face.color);
    expect(onPage(front, 'front')).toBe(front);
  });
});
