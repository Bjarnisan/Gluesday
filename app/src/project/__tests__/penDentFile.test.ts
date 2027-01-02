/** The mark of a pen that presses its sheet (WrittenText.dent, StoredStroke.dent): kept in a file, absent in older ones, and given by "newest look". */
import { describe, expect, it } from 'vitest';
import type { StoredStroke } from '../../build/drawing';
import { newWriting } from '../../fonts/handwriting/hands';
import { defaultAdvent, normalizeAdvent } from '../../model/advent';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../newestLook';
import { normalizeProject } from '../zip';

const stroke = (t: StoredStroke['t'], dent?: unknown): StoredStroke => ({ t, c: '#444444', w: 9, p: [0, 0, 50, 0], k: 70, s: 1, e: 4, ...(dent === undefined ? {} : { dent }) }) as StoredStroke;
const card = (written: unknown): Project => { const p = createProject({ name: 'T' }), l = createTextLayer(p, 'mum'); l.written = written as TextLayer['written']; p.layers = [l]; return p; };
const writ = (p: Project): NonNullable<TextLayer['written']> => (p.layers[0] as TextLayer).written!;
const reopened = (p: Project): Project => normalizeProject(JSON.parse(JSON.stringify(p)));
const old = { v: 1, tool: 'ballpoint', e: 4, flow: 2, bite: 1, hand: 'plain' };

describe('the groove of a pen in a file', () => {
  it('writing made now has it, and it is there when the card is opened again', () => {
    const p = card({ v: 1, tool: 'ballpoint', ...newWriting(createProject({ name: 'T' })) });
    expect(writ(p).dent).toBe(2);
    expect(writ(reopened(p)).dent).toBe(2);
    expect(writ(reopened(card({ ...old, dent: 1 }))).dent).toBe(1);
    expect(writ(reopened(card({ v: 1, tool: 'pencil', strokes: [stroke('pencil', 1)] }))).strokes![0].dent).toBe(1);
  });
  it('older writing and drawing has none, and a value this version does not know is dropped', () => {
    expect('dent' in writ(reopened(card(old)))).toBe(false);
    expect('dent' in writ(reopened(card({ ...old, dent: 7 })))).toBe(false);
    expect('dent' in writ(reopened(card({ v: 1, tool: 'pencil', strokes: [stroke('pencil')] }))).strokes![0]).toBe(false);
    expect('dent' in writ(reopened(card({ v: 1, tool: 'pencil', strokes: [stroke('pencil', 'x')] }))).strokes![0]).toBe(false);
  });
  it('"newest look" gives it to writing and to pencil strokes, and says so', () => {
    const now = toNewestLook(card(old)), drawn = toNewestLook(card({ v: 1, tool: 'pencil', strokes: [stroke('pencil'), stroke('felt')] }));
    expect(writ(now).dent).toBe(2);
    expect(writ(toNewestLook(card({ ...old, dent: 1 }))).dent).toBe(2);
    expect(olderLook(card(old)).items.map((i) => i.id)).toContain('pens');
    expect(olderLook(now).items.map((i) => i.id)).not.toContain('pens');
    expect(writ(drawn).strokes!.map((s) => s.dent)).toEqual([2, undefined]);
  });
  it('the slips of an advent calendar keep it too', () => {
    const a = defaultAdvent({ id: 'x', layers: [] });
    expect(a.written!.dent).toBe(2);
    expect(normalizeAdvent(JSON.parse(JSON.stringify(a)), {})!.written!.dent).toBe(2);
  });
});
