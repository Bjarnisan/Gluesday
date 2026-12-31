import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { foldCard, pageProject, switchPage, type PageId } from '../../model/pages';
import { SKILL_LADDER } from '../../model/skill';
import type { Project, Vec2 } from '../../model/types';
import { emptyGrid, encodeBurn, hasHoles, mirrorBurn } from '../../model/burn';
import { without } from '../../three/scene3d/build';
import { signedArea } from '../../geometry/polygon';
import { withHoles } from '../drawn';
import { makeHoles, mendHoles, missMm, pokeThrough, rowPoints, type Sheet } from '../make';

const LEVELS = SKILL_LADDER.map((s) => s.value);
const K = 300 / 25.4;
const dig = (path: Vec2[], skill: number, seed = 1, tool: 'awl' | 'punch' | 'pin' = 'awl', mm = 2) => makeHoles(path, { tool, mm, gapMm: 2, skill, seed, dpi: 300 });
const card = (p: Project): Vec2[][] => [[[0, 0], [p.canvas.widthPx, 0], [p.canvas.widthPx, p.canvas.heightPx], [0, p.canvas.heightPx]]];

function cardWithPiece(): { p: Project; sheets: Sheet[] } {
  const p = createProject();
  const l = createShapeLayer(p, 'rect', '#aa0000');
  // (turned a quarter, half as large, in the middle of (600, 700))
  l.transform = { ...l.transform, x: 600, y: 700, rotation: Math.PI / 2, scale: 0.5 };
  p.layers = [l];
  const at = (x: number, y: number): [number, number] => [(y - 700) / 0.5, -(x - 600) / 0.5];
  return { p, sheets: [{ id: l.id, rings: [[[500, 600], [700, 600], [700, 800], [500, 800]]], at }] };
}

describe('where holes land', () => {
  it('a click is one hole on the spot at God-like, and off it by less with every level', () => {
    const [q] = dig([[500, 400]], 1);
    expect(q).toMatchObject({ x: 500, y: 400, d: 2, t: 'awl', s: 1 });
    const off = LEVELS.map((s) => {
      let sum = 0;
      for (let n = 0; n < 200; n++) {
        const [h] = dig([[500, 400]], s, n);
        const d = Math.hypot(h.x - 500, h.y - 400) / K;
        expect(d).toBeLessThanOrEqual(missMm(s) + 1e-3);
        sum += d;
      }
      return sum / 200;
    });
    for (let i = 1; i < off.length; i++) expect(off[i]).toBeLessThan(off[i - 1]);
    expect(off[0]).toBeGreaterThan(0.4);
  });

  it('only an unsure hand tries twice', () => {
    const extra = LEVELS.map((s) => Array.from({ length: 300 }, (_, n) => dig([[500, 400]], s, n).length - 1).reduce((a, b) => a + b, 0) / 300);
    expect(extra[0]).toBeGreaterThan(0.15);
    expect(extra[1]).toBeLessThan(extra[0]);
    expect(extra[3]).toBe(0);
    expect(extra[4]).toBe(0);
  });

  it('a drag is a row: even and dead straight at God-like, uneven and off the line at Daycare', () => {
    // a hand that trembles a little along 60 mm
    const path = Array.from({ length: 80 }, (_, i): Vec2 => [200 + (i / 79) * 60 * K, 500 + 4 * Math.sin(i)]);
    const row = dig(path, 1);
    expect(row).toHaveLength(16);
    const gaps = row.slice(1).map((q, i) => Math.hypot(q.x - row[i].x, q.y - row[i].y) / K);
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0], 2);
    expect(gaps[0]).toBeCloseTo(4, 0);
    const line = (q: { x: number; y: number }): number => Math.abs(q.y - (row[0].y + ((row[15].y - row[0].y) * (q.x - row[0].x)) / (row[15].x - row[0].x)));
    expect(Math.max(...row.map(line))).toBeLessThan(0.02);
    const wild = dig(path, 0, 3), g2 = wild.slice(1).map((q, i) => Math.hypot(q.x - wild[i].x, q.y - wild[i].y) / K);
    expect(Math.max(...g2) - Math.min(...g2)).toBeGreaterThan(1);
    expect(Math.max(...wild.map(line)) / K).toBeGreaterThan(0.5);
  });

  it('a round line stays round, and a tiny drag is one hole', () => {
    const circle = Array.from({ length: 100 }, (_, i): Vec2 => [20 * Math.cos((i / 99) * 6.2), 20 * Math.sin((i / 99) * 6.2)]);
    for (const [x, y] of rowPoints(circle, 4)) expect(Math.hypot(x, y)).toBeGreaterThan(19.5);
    expect(rowPoints([[1, 1], [1.5, 1]], 4)).toEqual([[1, 1]]);
  });
});

describe('what a hole goes through', () => {
  it('the card and the piece that lies there, in the coordinates of each; nothing else', () => {
    const { p, sheets } = cardWithPiece();
    const { project, made, pieces } = pokeThrough(p, dig([[650, 720]], 1), sheets, card(p));
    expect([made, pieces]).toEqual([1, 1]);
    expect(project.pokes?.list).toHaveLength(1);
    const [q] = project.layers[0].pokes!.list;
    expect([q.x, q.y]).toEqual([40, -100]);
    expect(q.n).toBe(project.pokes!.list[0].n);
    // beside the piece only the card has it, beside the card nothing
    expect(pokeThrough(p, dig([[100, 100]], 1), sheets, card(p)).project.layers[0].pokes).toBeUndefined();
    expect(pokeThrough(p, dig([[-100, 100]], 1), sheets, card(p)).project).toBe(p);
    expect(p.pokes).toBeUndefined();
  });

  it('is taken away in every sheet it went through, and leaves no key behind', () => {
    const { p, sheets } = cardWithPiece();
    const two = pokeThrough(pokeThrough(p, dig([[650, 720]], 1), sheets, card(p)).project, dig([[100, 100]], 1, 9), sheets, card(p)).project;
    const toCard = (x: number, y: number): [number, number] => [600 - y * 0.5, 700 + x * 0.5];
    const one = mendHoles(two, [[655, 722]], 8, [{ id: p.layers[0].id, toCard }]);
    expect(one.gone).toBe(1);
    expect(one.project.pokes?.list).toHaveLength(1);
    expect('pokes' in one.project.layers[0]).toBe(false);
    const none = mendHoles(one.project, [[100, 100]], 8, []);
    expect('pokes' in none.project).toBe(false);
    expect(mendHoles(one.project, [[300, 300]], 8, []).gone).toBe(0);
  });

  it('comes out on the other face of the leaf, mirrored, and goes there too when it is taken away', () => {
    const p = foldCard(createProject(), 'side'), W = p.canvas.widthPx;
    const { project } = pokeThrough(p, dig([[200, 300]], 1), [], card(p));
    const inside = pageProject(project, 'inside-left');
    expect(inside.pokes?.list).toMatchObject([{ x: W - 200, y: 300, b: 1 }]);
    expect(pageProject(project, 'inside-right').pokes).toBeUndefined();
    // turned to the inside and mended there: whole again in front
    const back = mendHoles(switchPage(project, 'inside-left'), [[W - 200, 300]], 5, []).project;
    expect(pageProject(back, 'front').pokes).toBeUndefined();
    expect(pageProject(back, 'inside-left').pokes).toBeUndefined();
  });

  it('made before the card was folded, it is on the page behind from the start, as if it had been made after', () => {
    for (const fold of ['side', 'top'] as const) {
      const p = createProject(), holes = dig([[200, 300]], 1);
      const before = foldCard(pokeThrough(p, holes, [], card(p)).project, fold), after = pokeThrough(foldCard(p, fold), holes, [], card(p)).project;
      expect(before.opening!.parked['inside-left']?.pokes?.list, fold).toEqual(after.opening!.parked['inside-left']!.pokes!.list);
      expect(before.pokes).toEqual(after.pokes);
      expect(before.opening!.parked.back?.pokes ?? before.opening!.parked['inside-right']?.pokes).toBeUndefined();
    }
  });

  it('goes over to the right place when the card is folded the other way, whatever page is open', () => {
    const p = createProject(), holes = dig([[200, 300]], 1), of = (q: Project, page: PageId) => pageProject(q, page).pokes?.list.map((h) => [h.n, h.x, h.y, h.b ?? 0, h.m]);
    const top = pokeThrough(foldCard(p, 'top'), holes, [], card(p)).project, side = pokeThrough(foldCard(p, 'side'), holes, [], card(p)).project;
    for (const open of ['front', 'inside-left', 'back'] as const) {
      const other = foldCard(switchPage(side, open), 'top');
      expect(other.opening).toMatchObject({ fold: 'top', open });
      for (const page of ['front', 'inside-left'] as const) expect(of(other, page), `${open} ${page}`).toEqual(of(top, page));
      expect(foldCard(other, 'top')).toBe(other);
    }
  });

  it('a hole burnt through goes along too; a card without any is folded as ever', () => {
    const p = createProject(), g = emptyGrid(0, 0, 12, 40, 40);
    g.gone[40 * 5 + 3] = 255;
    const burn = encodeBurn(g), q = foldCard({ ...p, burn }, 'side');
    expect(q.opening!.parked['inside-left']!.burn).toEqual(mirrorBurn(burn, p.canvas.widthPx, 'x'));
    expect(foldCard(p, 'side').opening).toEqual({ v: 1, fold: 'side', open: 'front', parked: {} });
  });
});

describe('the card for drawing', () => {
  it('a card without holes is handed on untouched; one with holes gets them as openings, always the same object', () => {
    const p = createProject();
    expect(withHoles(p)).toBe(p);
    const q = pokeThrough(p, dig([[200, 300]], 1, 1, 'pin', 0.6), [], card(p)).project, seen = withHoles(q);
    expect(hasHoles(seen.burn)).toBe(true);
    expect(seen.burn?.fire).toBeNull();
    expect(withHoles(q)).toBe(seen);
    expect(withHoles(seen)).toBe(seen);
    expect(q.burn).toBeUndefined();
    // (another card with the same holes: the same map, so nothing is made anew when only a piece moves)
    expect(withHoles({ ...q, name: 'x' }).burn).toBe(seen.burn);
  });

  it('two holes over each other are one opening', () => {
    const ring = (x: number): Vec2[] => Array.from({ length: 40 }, (_, i): Vec2 => [x + Math.cos((i / 40) * 2 * Math.PI), 5 + Math.sin((i / 40) * 2 * Math.PI)]);
    const left = without([ring(4), ring(5)], [[[0, 0], [10, 0], [10, 10], [0, 10]]]);
    const area = left.reduce((n, r) => n + signedArea(r), 0);
    // (two circles of radius 1, a step of 1 apart, cover 5.05)
    expect(Math.abs(area)).toBeCloseTo(100 - 5.05, 0);
    expect(left).toHaveLength(2);
  });
});
