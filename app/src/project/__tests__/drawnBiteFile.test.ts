/** The mark of a drawn stroke that takes hold of its sheets (StoredStroke.bite): kept in a file, absent in older ones, and given by "newest look". */
import { describe, expect, it } from 'vitest';
import { packStroke, type StoredStroke } from '../../build/drawing';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../newestLook';
import { normalizeProject } from '../zip';

const TOOLS = ['crayon', 'felt', 'pencil', 'ballpoint', 'poster'] as const;
const now = TOOLS.map((t) => packStroke(t, '#444444', 1, [[0, 0], [5, 0]], 0.7, 1)), before = now.map(({ bite: _, ...s }) => s as StoredStroke);
const card = (strokes: unknown[]): Project => { const p = createProject({ name: 'T' }), l = createTextLayer(p, ' '); l.written = { v: 1, tool: 'crayon', strokes: strokes as StoredStroke[] }; p.layers = [l]; return p; };
const bites = (p: Project): unknown[] => (p.layers[0] as TextLayer).written!.strokes!.map((s) => s.bite);
const reopened = (p: Project): Project => normalizeProject(JSON.parse(JSON.stringify(p)));

describe('the mark in a file', () => {
  it('is there when the card is opened again', () => expect(bites(reopened(card(now)))).toEqual([1, 1, 1, 1, undefined]));
  it('is not given to older strokes, and a value this version does not know is dropped', () => {
    expect(bites(reopened(card(before)))).toEqual(Array(5).fill(undefined));
    expect(bites(reopened(card(before.map((s) => ({ ...s, bite: 7 })))))).toEqual(Array(5).fill(undefined));
  });
  it('comes with "newest look", which says so; paint needs none', () => {
    const made = toNewestLook(card(before));
    expect(bites(made)).toEqual([1, 1, 1, 1, undefined]);
    expect(olderLook(card(before)).items.map((i) => i.id)).toContain('pens');
    expect(olderLook(made).items.map((i) => i.id)).not.toContain('pens');
    expect(olderLook(card([now[4]])).items.map((i) => i.id)).not.toContain('pens');
  });
});
