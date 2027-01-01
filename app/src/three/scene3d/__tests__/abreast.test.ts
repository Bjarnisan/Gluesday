/** Who waits for whom when sheets are laid side by side (abreast.ts): what a sheet lies on, by outlines; its name waits for all its box touches; films. */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../util/random';
import { insideOf } from '../../../geometry/cutAway';
import { pointInRings, type Ring } from '../../../geometry/polygon';
import { Abreast, placeOf, touch, type Put } from '../abreast';
import type { Ask, Beside } from '../photo';

const box = (x0: number, y0: number, x1: number, y1: number): Put['box'] => ({ x0, y0, x1, y1 });
const square = (x0: number, y0: number, x1: number, y1: number): Ring[] => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];

describe('sheets laid side by side', () => {
  /** Lays sheets that each ask a worker once, and writes down what happened. */
  function play(list: (Put & { id: string })[], answer: (open: string[]) => string): string[] {
    const log: string[] = [], asks = new Map<string, Ask<null>>(), beside = { waits: null, rest: () => ({ done: true, got: null }), keep() {} } as Beside;
    const a = new Abreast<string, null>(beside, () => null, (id) => log.push(`take ${id}`));
    const run = (g: Generator<void, void>): void => { for (let n = 0; !g.next().done; ) if (beside.waits && !beside.waits.done) { if (++n > 200) throw new Error('stuck'); const id = answer([...asks].filter(([, q]) => !q.done).map(([k]) => k)); asks.get(id)!.done = true; } };
    for (const { id, ...put } of list) run(a.add(put, null, function* (about) {
      log.push(`begin ${id}`);
      const ask: Ask<null> = { done: false, got: null };
      asks.set(id, ask);
      while (!ask.done) { beside.waits = ask; yield; }
      while (!about.done) { beside.waits = about; yield; }
      log.push(`name ${id}`);
      return id;
    }));
    run(a.all());
    return log;
  }
  const at = (log: string[], what: string): number => { const i = log.indexOf(what); if (i < 0) throw new Error(`never: ${what}`); return i; };

  it('a sheet waits for what it lies on; one whose box only touches is laid meanwhile, and named and taken in order', () => {
    // (an L, and a small square in its empty corner; another on its foot)
    const L: Ring[] = [[[0, 0], [30, 0], [30, 5], [5, 5], [5, 30], [0, 30]]], corner = square(18, 18, 25, 25), foot = square(20, 1, 24, 9);
    const log = play([{ id: 'L', box: box(0, 0, 30, 30), place: placeOf(L) }, { id: 'corner', box: box(18, 18, 25, 25), place: placeOf(corner) }, { id: 'foot', box: box(20, 1, 24, 9), place: placeOf(foot) }], (open) => open[open.length - 1]);
    expect(at(log, 'begin corner')).toBeLessThan(at(log, 'name L'));
    expect(at(log, 'name corner')).toBeGreaterThan(at(log, 'name L'));
    expect(at(log, 'begin foot')).toBeGreaterThan(at(log, 'name L'));
    expect(log.filter((l) => l.startsWith('take'))).toEqual(['take L', 'take corner', 'take foot']);
  });
  it('a film reads what lies there before more is laid on it, and nobody waits until it is made', () => {
    const on = box(0, 0, 20, 20), place = placeOf(square(0, 0, 20, 20));
    const log = play([{ id: 'under', box: on, place }, { id: 'film', box: on, reads: true }, { id: 'over', box: on, place }], (open) => open.find((id) => id !== 'film') ?? 'film');
    expect(at(log, 'begin film')).toBeGreaterThan(at(log, 'name under'));
    expect(at(log, 'name over')).toBeGreaterThan(at(log, 'begin film'));
    expect(at(log, 'name over')).toBeLessThan(at(log, 'name film'));
    expect(log.slice(-2)).toEqual(['take film', 'take over']);
  });
  it('work that lies on nothing is done while the page would only wait, and all() does not wait for it; end() does', () => {
    const log: string[] = [], ask: Ask<null> = { done: false, got: null }, beside = { waits: null, rest: () => ({ done: true, got: null }), keep() {} } as Beside;
    let now = 'page';
    const a = new Abreast<string, string>(beside, (s) => { const was = now; now = s; return was; }, (id) => log.push(`take ${id}`));
    a.apart('card', (function* () { for (let i = 0; i < 5; i++) { log.push(`card ${i} ${now}`); yield; } })());
    for (const _ of a.add({ box: box(0, 0, 9, 9), place: placeOf(square(0, 0, 9, 9)) }, 'sheet', function* () { while (!ask.done) { beside.waits = ask; yield; } return 'sheet'; }));
    const all = a.all();
    for (let i = 0; i < 2; i++) all.next();
    expect(log.length).toBeGreaterThan(0);
    ask.done = true;
    while (!all.next().done);
    expect(log.at(-1)).toBe('take sheet');
    expect(log).not.toContain('card 4 card');
    for (const _ of a.end());
    expect(log.filter((l) => l.startsWith('card'))).toEqual([0, 1, 2, 3, 4].map((i) => `card ${i} card`));
    expect(now).toBe('page');
  });
  it('the place of an outline holds all of it and what is next to it, with its holes free; `over` reaches further', () => {
    const ring: Ring[] = [square(0, 0, 40, 40)[0], square(10, 10, 30, 30)[0]], p = placeOf(ring), dot = (x: number, y: number, over = 0) => placeOf(square(x, y, x + 0.5, y + 0.5), over);
    for (const [x, y] of [[0, 0], [5, 20], [39.4, 39.4], [-1.2, 20], [31, 31], [20, 9]]) expect(touch(p, dot(x, y)), `${x} ${y}`).toBe(true);
    for (const [x, y] of [[20, 20], [-6, 20], [47, 3]]) expect(touch(p, dot(x, y)), `${x} ${y}`).toBe(false);
    expect(touch(p, dot(44, 20, 3))).toBe(true);
    expect(touch(p, placeOf([]))).toBe(false);
  });
});

describe('inside an outline with many sides', () => {
  it('says what pointInRings says, also at corners, on level sides and outside', () => {
    const r = mulberry32(4), blob = (cx: number, cy: number, R: number, n: number): Ring => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, q = R * (0.8 + 0.2 * r()); return [Math.round(8 * (cx + q * Math.cos(a))) / 8, Math.round(8 * (cy + q * Math.sin(a))) / 8] as [number, number]; });
    const rings = [blob(0, 0, 50, 900), blob(10, 5, 12, 300), square(-20, -20, -10, -10)[0]], at = insideOf(rings);
    const points = [...rings.flat(), ...Array.from({ length: 6000 }, () => [130 * (r() - 0.5), 130 * (r() - 0.5)] as [number, number]), ...Array.from({ length: 2000 }, () => [Math.round(900 * (r() - 0.5)) / 8, Math.round(900 * (r() - 0.5)) / 8] as [number, number])];
    for (const [x, y] of points) if (at(x, y) !== pointInRings(x, y, rings)) expect.fail(`at ${x} ${y}`);
    expect(points.filter(([x, y]) => at(x, y)).length).toBeGreaterThan(1500);
  });
});
