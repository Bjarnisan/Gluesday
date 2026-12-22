/** The sheet of paper at rest (sheet/sheet.ts, RND-179): bent as real sheets are, touching the table, the same every time. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { PAPER_TYPES } from '../../model/papers';
import type { PaperTypeId, Project } from '../../model/types';
import { SHADOW_FS } from '../../render/shaders/shadow';
import { HEIGHT_FS, PIECE_FS_LEAN } from '../../render/shaders/piece';
import { PRESENT_FS, PRESENT_VIEW_FS } from '../../render/shaders/finish';
import { SHEET_CORNER, SHEET_FS } from '../../render/shaders/sheet';
import { bendLight, cornerOf, sheetLight } from '../../render/sheetDraw';
import type { RigGpu } from '../../render/contracts';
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

  it('lifts somewhere along its edge by 1 to 7 mm (copy paper by at most 5: things are glued on it), and lies close somewhere else', () => {
    for (const id of ids) for (const paper of ['cardstock', 'printer'] as const) {
      const rim = rimOf(at(card(id, paper)));
      expect(rim).toHaveLength(4 * RIM_POINTS);
      expect(Math.max(...rim), `${id} ${paper}`).toBeGreaterThan(1);
      expect(Math.max(...rim), `${id} ${paper}`).toBeLessThan(paper === 'printer' ? 5 : 7);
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

  it('the outline draws back at the corner that stands highest, by less than a millimetre', () => {
    for (const id of ids) {
      const c = cardSheet(card(id))!, s = c.sheet;
      expect(c.corner.inMm, id).toBeGreaterThanOrEqual(0);
      expect(c.corner.inMm, id).toBeLessThanOrEqual(0.8);
      expect(s.height(c.corner.x, c.corner.y)).toBeCloseTo(Math.max(...[[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]].map(([x, y]) => s.height(x, y))), 6);
    }
  });

  it('a flat sheet has a straight outline: none, full Evenness; and in between it follows the setting', () => {
    const c = cardSheet(card('s3'))!;
    expect(c.corner.inMm).toBeGreaterThan(0);
    expect(cornerOf(null, 1)).toBeNull();
    expect(cornerOf(c, 0)).toBeNull();
    expect(cornerOf(c, 1)).toEqual(c.corner);
    expect(cornerOf(c, 0.3)!.inMm).toBeCloseTo(bendLight(0.3) * c.corner.inMm, 9);
  });

  it('all that is trimmed at the edge of the card follows the one outline', () => {
    for (const fs of [SHADOW_FS, HEIGHT_FS, PIECE_FS_LEAN, PRESENT_FS, PRESENT_VIEW_FS, SHEET_FS]) {
      expect(fs.split(SHEET_CORNER)).toHaveLength(2);
      expect(fs.split('cornerIn(').length).toBeGreaterThan(2);
    }
  });

  it('the same card is baked once', () => {
    const p = card('once'), a = cardSheet(p)!;
    expect(cardSheet({ ...p })).toBe(a);
    expect(cardSheet(p)!.map()).toBe(a.map());
  });
});

describe('the light on the bend', () => {
  // one lamp far away at the upper left, and a room that is the same from all sides
  const rig = (across: number): RigGpu => ({
    n: 1, pos: new Float32Array([-0.5, -0.5, 0.7, 0, ...new Array(12).fill(0)]), col: new Float32Array([0.6, 0.6, 0.6, 1, ...new Array(12).fill(0)]),
    fall: new Float32Array([1, 0, 1 / 0.7, 1, ...new Array(12).fill(0)]), sh: new Float32Array([0.4, 0.4, 0.4, ...new Array(24).fill(0)]), occ: [0, 0, 1 / 9e4, across],
  }) as unknown as RigGpu;
  /** Change from side to side of the card, with what sheetLight leaves of the bend (a bend alone, no lamp of its own when across = 0). */
  const kept = (id: string, uneven: number, across = 0) => sheetLight(at(card(id)), rig(across), uneven);

  it('full Evenness takes all of it away, and it comes back with the setting', () => {
    expect(kept('a', 0)).toEqual({ gain: 0, ramp: [0, 0] });
    let last = 0;
    for (const u of [0.25, 0.5, 0.75, 1]) { const g = kept('a', u).gain; expect(g).toBeGreaterThan(last); last = g; }
    expect([bendLight(0), bendLight(1)]).toEqual([0, 1]);
  });

  it('every slope is shown at most 2.2 times as strong as it is, and the even part it takes out is finite', () => {
    for (const id of ids.slice(0, 20)) for (const across of [0, 0.3]) {
      const l = kept(id, 1, across);
      expect(l.gain).toBeGreaterThanOrEqual(1.25);
      expect(l.gain).toBeLessThanOrEqual(2.2);
      expect(l.ramp.every((v) => Number.isFinite(v) && Math.abs(v) < 0.6), id).toBe(true);
    }
  });
});
