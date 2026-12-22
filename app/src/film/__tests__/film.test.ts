import { describe, expect, it } from 'vitest';
import type { Project } from '../../model/types';
import { writeMp4 } from '../mp4';
import { END_POSES, FPS, filmScript, inLetters, INTRO_POSES, LAND, poseCost, rowPlan } from '../plan';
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
    expect(poses).toBeLessThanOrEqual(21 * FPS);
    expect(s.beats.flatMap((x) => x.ids).sort()).toEqual(many.map((l) => l.id).sort());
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
