/** The sheet of paper at rest (sheet/sheet.ts, RND-179): bent as real sheets are, touching the table, the same every time. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { PAPER_TYPES } from '../../model/papers';
import type { PaperTypeId, Project } from '../../model/types';
import { cardSheet, cardSheetSpec } from '../card';
import { bakeSheetMap, bendOf, RIM_POINTS, rimOf, sheetAtRest } from '../sheet';

const card = (id: string, paper: PaperTypeId = 'cardstock', more: (p: Project) => void = () => {}): Project => {
  const p = createProject({ styleId: 'cutglue' });
  p.id = id;
  p.background = { ...p.background, paper: { ...p.background.paper, type: paper } };
  more(p);
  return p;
};
const at = (p: Project) => sheetAtRest(cardSheetSpec(p)!);
const ids = Array.from({ length: 60 }, (_, i) => `s${i}`);
const grid = (s: ReturnType<typeof at>, n = 16): [number, number][] => Array.from({ length: (n + 1) ** 2 }, (_, k) => [(s.w * (k % (n + 1))) / n, (s.h * Math.floor(k / (n + 1))) / n]);

describe('a sheet at rest', () => {
  it('is the same every time and another one for another card', () => {
    const a = at(card('a')), b = at(card('a')), c = at(card('c'));
    const z = (s: typeof a) => grid(s).map(([x, y]) => s.height(x, y));
    expect(z(a)).toEqual(z(b));
    expect(z(a)).not.toEqual(z(c));
  });

  it('stands on the table: nowhere under it, down on both sides of its middle', () => {
    for (const id of ids) {
      const s = at(card(id)), low = grid(s, 20).filter(([x, y]) => s.height(x, y) < 0.05);
      expect(low.length, id).toBeGreaterThanOrEqual(2); // (two opposite corners can carry it: it rocks)
      const xs = low.map(([x]) => x), ys = low.map(([, y]) => y);
      expect(Math.min(...xs), id).toBeLessThanOrEqual(s.w / 2);
      expect(Math.max(...xs), id).toBeGreaterThanOrEqual(s.w / 2);
      expect(Math.min(...ys), id).toBeLessThanOrEqual(s.h / 2);
      expect(Math.max(...ys), id).toBeGreaterThanOrEqual(s.h / 2);
    }
  });

  it('lifts somewhere along its edge by 1 to 7 mm, and lies close somewhere else', () => {
    for (const id of ids) for (const paper of ['cardstock', 'printer'] as const) {
      const rim = rimOf(at(card(id, paper)));
      expect(rim).toHaveLength(4 * RIM_POINTS);
      expect(Math.max(...rim), `${id} ${paper}`).toBeGreaterThan(1);
      expect(Math.max(...rim), `${id} ${paper}`).toBeLessThan(7);
      expect(Math.min(...rim), `${id} ${paper}`).toBeLessThan(0.8);
    }
  });

  it('is a bend, not a dent: no slope steeper than 1 in 4, and none that jumps from one mm to the next', () => {
    for (const id of ids.slice(0, 20)) {
      const s = at(card(id, 'printer'));
      for (const [x, y] of grid(s)) {
        const a = s.slope(x, y), b = s.slope(x + 1, y);
        expect(Math.hypot(...a)).toBeLessThan(0.25);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.03);
      }
    }
  });

  it('the slope is the slope of the height, and the map holds both', () => {
    const s = at(card('m')), m = bakeSheetMap(s), i = 40, j = 70, o = 4 * (j * m.width + i);
    const x = ((i + 0.5) * s.w) / m.width, y = ((j + 0.5) * s.h) / m.height;
    expect((s.height(x + 0.4, y) - s.height(x - 0.4, y)) / 0.8).toBeCloseTo(s.slope(x, y)[0], 6);
    expect(m.data[o]).toBeCloseTo(s.slope(x, y)[0], 2);
    expect(m.data[o + 1]).toBeCloseTo(s.slope(x, y)[1], 2);
    expect(m.data[o + 2]).toBeCloseTo(s.height(x, y), 4);
  });

  it('white paper stays plain: its clouds differ by a percent at most', () => {
    for (const id of ids.slice(0, 10)) for (const paper of ['cardstock', 'printer'] as const) {
      const s = at(card(id, paper));
      for (const [x, y] of grid(s)) expect(Math.abs(s.tone(x, y))).toBeLessThan(0.01);
    }
  });

  it('every paper has a shape', () => {
    for (const t of PAPER_TYPES) expect(Math.max(...rimOf(at(card('t', t.id)))), t.id).toBeGreaterThan(0.5);
  });

  it('a better hand keeps it flatter, but nobody has paper like glass', () => {
    const top = [0, 0.25, 0.5, 0.75, 1].map((skill) => {
      const tops = ids.slice(0, 20).map((id) => Math.max(...rimOf(at(card(id, 'cardstock', (p) => { p.pieceDefaults = { ...p.pieceDefaults, skill } as Project['pieceDefaults']; })))));
      return tops.reduce((a, b) => a + b, 0) / tops.length;
    });
    for (let i = 1; i < 5; i++) expect(top[i]).toBeLessThan(top[i - 1]);
    expect(top[4]).toBeGreaterThan(0.5);
    expect(bendOf(0.5)).toBe(1);
  });

  it('lies flat when it was never handled, when it is ink for a printer, and when it is crumpled; a scanner lid presses it down', () => {
    expect(cardSheet(card('f', 'cardstock', (p) => { p.finish = { ...p.finish, handling: 0 }; }))).toBeNull();
    expect(cardSheet(card('f', 'cardstock', (p) => { p.finish = { ...p.finish, pressed: true }; }))).toBeNull();
    expect(cardSheet(card('f', 'cardstock', (p) => { p.crease = {} as Project['crease']; }))).toBeNull();
    const open = Math.max(...cardSheet(card('f'))!.rim), lid = Math.max(...cardSheet(card('f'), true)!.rim);
    expect(lid).toBeLessThan(0.5 * open);
  });

  it('the same card is baked once', () => {
    const p = card('once'), a = cardSheet(p)!;
    expect(cardSheet({ ...p })).toBe(a);
    expect(cardSheet(p)!.map()).toBe(a.map());
  });
});
