/** The mark of writing that goes with what is done to it (WrittenText.bite 2): kept in a file, and given by "newest look", which says so only where it is seen. */
import { describe, expect, it } from 'vitest';
import { newWriting } from '../../fonts/handwriting/hands';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { emptySpill, encodeSpill } from '../../model/spill';
import { olderLook, toNewestLook } from '../newestLook';
import { normalizeProject } from '../zip';

const now = { v: 1, tool: 'felt', ...newWriting(createProject({ name: 'T' })) } as NonNullable<TextLayer['written']>;
const card = (bite: unknown, more: Partial<TextLayer> = {}): Project => { const p = createProject({ name: 'T' }), l = createTextLayer(p, 'mum'); p.layers = [Object.assign(l, { written: { ...now, bite } }, more)]; return p; };
const biteOf = (p: Project): unknown => (p.layers[0] as TextLayer).written!.bite;
const reopened = (p: Project): Project => normalizeProject(JSON.parse(JSON.stringify(p)));
const DONE: Partial<TextLayer>[] = [
  { pokes: { v: 1, list: [{ x: 0, y: 0, d: 7, t: 'punch', s: 1, n: 5, f: 2 }] } } as never,
  { burn: { ...encodeBurn(emptyGrid(0, 0, 4, 4, 4)), met: 1 } } as never,
  { spill: encodeSpill(emptySpill(0, 0, 5, 4, 4)) },
];
const says = (p: Project): boolean => olderLook(p).items.some((i) => i.id === 'pens');

describe('writing that is gone with the paper', () => {
  it('writing made now has the mark, and a saved card keeps the one it has', () => {
    expect(now.bite).toBe(2);
    expect([2, 1, undefined, 3].map((b) => biteOf(reopened(card(b))))).toEqual([2, 1, undefined, undefined]);
  });
  it('"newest look" gives it, and says so where something was done to the writing', () => {
    for (const d of DONE) {
      expect(says(card(1, d))).toBe(true);
      expect(says(card(2, d))).toBe(false);
      expect(biteOf(toNewestLook(card(1, d)))).toBe(2);
    }
    expect(says(card(1))).toBe(false);
    // (or there is a hole in the card that it may lie over)
    for (const d of DONE.slice(0, 2)) expect(says(Object.assign(card(1), { ...d, burnedAs: card(1).burnedAs }))).toBe(true);
    expect(says(card(undefined))).toBe(true);
    expect(biteOf(toNewestLook(card(1)))).toBe(2);
  });
  it('the slips of an advent calendar get it without a word: nothing is burnt there', () => {
    const p = createProject({ name: 'T' });
    p.advent = { v: 1, date: null, doors: 24, seed: 1, behind: {}, at: {}, written: { ...newWriting(p), bite: 1 } };
    expect(says(p)).toBe(false);
    expect(toNewestLook(p).advent!.written!.bite).toBe(2);
  });
});
