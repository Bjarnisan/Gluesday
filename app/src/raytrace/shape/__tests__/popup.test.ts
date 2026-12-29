import { describe, expect, it } from 'vitest';
import { card, piece } from '../../../mech/__tests__/helpers';
import { PAGE_IDS, pageProject } from '../../../model/pages';
import type { Project } from '../../../model/types';
import { assemble, type Riser } from '../../../popup/photo';
import type { Solution } from '../../../popup/solver';
import type { Unit } from '../../../popup/units';
import type { Scene3D } from '../../../three/scene3d';
import type { V3 } from '../../../ui/pages/card3d/book';
import { bendOf, placeRiser, type Corner } from '../popup';

/** A card of 100 x 150 mm opened so far, its fold along y = 0, the floor towards +y (y down). */
const corner = (open: number): Corner => ({ across: [1, 0, 0], up: [0, Math.cos(open), Math.sin(open)], front: [0, 1, 0], floor: (x, a) => [x, a, 0], wall: (x, up) => [x, up * Math.cos(open), up * Math.sin(open)] });
const THICK = 0.3, T = 0.25;
const scene = { cardThicknessMm: T, sheets: [{ kind: 'paper', mesh: { position: Float32Array.from([0, 0, T, 1, 1, T + THICK]) } }] } as unknown as Scene3D;
const go = (r: Riser, open: number, x: number, y: number, z: number): { p: V3; n: V3 } => { const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; placeRiser(r, corner(open), scene).place(x, y, z, 0, 0, 1, p, n); return { p, n }; };

describe('what stands on a pop-up card', () => {
  const strut: Riser = { kind: 'strip', ids: ['s'], x: 40, mid: [50, 75], long: 46, from: { a: 0, up: 52 }, ways: ['up', 'front', 'down'], runs: [8, 30, 8], gives: 1, to: { a: 30 } };
  const foot: Riser = { kind: 'strip', ids: ['t'], x: 40, mid: [50, 75], long: 13, from: { a: 30, up: 4 }, ways: ['down', 'back'], runs: [4, 9], gives: 0, to: 'floor' };

  for (const open of [Math.PI / 2, 1.1, 0.7]) {
    it(`a strip goes from the wall to the piece it holds, opened ${open.toFixed(2)}`, () => {
      const c = corner(open), n: V3 = [0, Math.sin(open), -Math.cos(open)], off = (p: V3): number => p[1] * n[1] + p[2] * n[2];
      // (its coloured side is glued to the wall, and at the other end to the back of the piece)
      const a = go(strut, open, 50 - 22, 75, T + THICK), b = go(strut, open, 50 + 22, 75, T + THICK), top = go(strut, open, 50, 75, T + THICK);
      expect(off(a.p)).toBeCloseTo(0.04, 3);
      expect(a.n[1] * n[1] + a.n[2] * n[2]).toBeCloseTo(-1, 5);
      expect(off(b.p)).toBeCloseTo(off([0, 30, 0]) - 0.04, 3);
      expect(b.n[1] * n[1] + b.n[2] * n[2]).toBeCloseTo(1, 5);
      expect(top.n[2]).toBeCloseTo(1, 5);
      expect(top.p[0]).toBeCloseTo(40, 5);
      // at the height the solver wants it, up the wall
      expect(top.p[2]).toBeCloseTo(60 * Math.sin(open), 0);
      expect(c.wall(0, 60)[2]).toBeCloseTo(60 * Math.sin(open), 6);
    });
    it(`a foot is folded back and lies on the floor, opened ${open.toFixed(2)}`, () => {
      const { p, n } = go(foot, open, 50 + 6, 75, T + THICK), under = go(foot, open, 50 + 6, 75, T);
      expect(p[2]).toBeCloseTo(0.04, 3);
      expect(under.p[2]).toBeCloseTo(0.04 + THICK, 3);
      expect(n[2]).toBeCloseTo(-1, 5);
      expect(p[1]).toBeLessThan(29);
      expect(p[1]).toBeGreaterThan(19);
    });
  }
  it('a strip is not mirrored and nowhere stretched', () => {
    let was = go(strut, 1.3, 27.05, 75, T + THICK).p;
    for (let x = 27.15; x < 73; x += 0.1) {
      const now = go(strut, 1.3, x, 75, T + THICK), l = Math.hypot(now.p[0] - was[0], now.p[1] - was[1], now.p[2] - was[2]);
      expect(Math.abs(l - 0.1)).toBeLessThan(0.002);
      was = now.p;
    }
    const a = go(strut, 1.3, 50, 75, 0.5), b = go(strut, 1.3, 51, 75, 0.5), c = go(strut, 1.3, 50, 76, 0.5), d = go(strut, 1.3, 50, 75, 1.5), v = [b, c, d].map((q) => [0, 1, 2].map((i) => q.p[i] - a.p[i]));
    expect(v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])).toBeCloseTo(1, 4);
  });
  it('a piece stands upright on its foot and looks to the front', () => {
    const r: Riser = { kind: 'piece', ids: ['p'], a: 30, x: 40, foot: [60, 90], w: 20, h: 35 };
    expect(go(r, Math.PI / 2, 60, 90, T).p.map((v) => +v.toFixed(6))).toEqual([40, 30, 0]);
    const { p, n } = go(r, Math.PI / 2, 65, 60, T);
    expect(p[0]).toBeCloseTo(45, 6);
    expect(p[2]).toBeCloseTo(30, 6);
    expect(n[1]).toBeCloseTo(1, 6);
  });
  it('a piece is held at its foot and by its strip, and bends a little above, more in clumsy hands', () => {
    const top = (skill: number): number => { let most = 0; for (let i = 0; i < 60; i++) most += Math.abs(bendOf(`c ${i}`, 30, 50, 20, skill)(0, 50)[2]) / 60; return (most * 180) / Math.PI; };
    expect(top(1)).toBeGreaterThan(0.8);
    expect(top(1)).toBeLessThan(2);
    expect(top(0)).toBeGreaterThan(2.5 * top(1));
    for (let i = 0; i < 30; i++) {
      const b = bendOf(`c ${i}`, 30, 50, 20, 0), e = 1e-4;
      for (const up of [0, 10, 20]) expect(Math.abs(b(0, up)[0])).toBeLessThan(1e-9);
      expect(b(9, 40)).toEqual(bendOf(`c ${i}`, 30, 50, 20, 0)(9, 40));
      // its slopes are those of its shape, and it has no kink where it is held
      for (const [x, up] of [[7, 12], [-11, 33], [14, 49]]) {
        expect((b(x + e, up)[0] - b(x - e, up)[0]) / (2 * e)).toBeCloseTo(b(x, up)[1], 5);
        expect((b(x, up + e)[0] - b(x, up - e)[0]) / (2 * e)).toBeCloseTo(b(x, up)[2], 5);
      }
      expect(Math.abs(b(14, 20.01)[2] - b(14, 19.99)[2])).toBeLessThan(1e-3);
    }
  });
  it('a piece and its strip still meet where they are glued', () => {
    const p = card(), r: Riser = { kind: 'piece', ids: ['p'], a: 30, x: 40, foot: [60, 90], w: 30, h: 75 }, c = corner(Math.PI / 2), all = [r, strut, foot];
    const at = placeRiser(r, c, scene, all, p), by = placeRiser(strut, c, scene, all, p), q: V3 = [0, 0, 0], s: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
    for (const up of [53, 56, 59]) {
      at.place(60, 90 - up, T, 0, 0, 1, q, n);
      expect(q[1]).toBeCloseTo(30, 6);
      expect(Math.hypot(...n)).toBeCloseTo(1, 6);
    }
    by.place(50 + 22, 75, T + THICK, 0, 0, 1, s, n);
    expect(s[1]).toBeCloseTo(30 - 0.04, 3);
    // the way between bows, by less than a millimetre
    by.place(50, 75, T + THICK, 0, 0, 1, s, n);
    const flat = go(strut, Math.PI / 2, 50, 75, T + THICK).p;
    expect(Math.abs(s[2] - flat[2])).toBeGreaterThan(0);
    expect(Math.abs(s[2] - flat[2])).toBeLessThan(1);
  });
  it('is built from the card: the wall keeps what lies flat, the floor gets the words that would be hidden', () => {
    let p = card();
    p = { ...p, layers: [piece(p, 'sky', 60, 20, 10, 10), piece(p, 'tree', 50, 100, 30, 40), piece(p, 'words', 50, 130, 20, 8)] };
    const [sky, tree, words] = p.layers.map((l) => l.id);
    const units: Unit[] = [{ id: tree, members: [tree], box: { x0: 35, y0: 80, x1: 65, y1: 120 }, piece: { id: tree, cx: 50, w: 30, h: 40, rects: [], bottom: 120, z: 1, over: [] } }];
    const s: Solution = { W: 100, D: 150, flat: [], moved: [], layers: [{ piece: units[0].piece, a: 40, struts: [{ x0: 45, x1: 55, b: 25, back: null, pBack: 0 }], post: null, tabs: [[-10, 10]] }] };
    const made = assemble(p, p, units, s, new Map([[words, 15]]), new Map([[`${tree} 0`, [200, 10, 10]]])), page = Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(made.card, q).layers]));
    // (it is made of new paper: creases put on the card by hand are not on it, like every other mark)
    const marked: Project = { ...p, pinches: { v: 1, list: [{ kind: 'pucker', x: 20, y: 20, much: 0.5, skill: 0.5, n: 1 }] } }, from = assemble(marked, marked, units, s, new Map([[words, 15]]), new Map([[`${tree} 0`, [200, 10, 10]]]));
    expect([from.card, ...from.projects].some((q) => q.pinches)).toBe(false);
    expect(page['inside-left'].map((l) => l.id)).toEqual([sky]);
    expect(page['inside-right'].map((l) => l.id)).toEqual([words]);
    expect(page.front).toEqual([]);
    expect(made.risers.map((r) => r.kind)).toEqual(['piece', 'strip', 'strip']);
    for (const [i, r] of made.risers.entries()) for (const id of r.ids) expect(made.projects[made.of[i]].layers.map((l) => l.id)).toContain(id);
  });
});
