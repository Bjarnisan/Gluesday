/** How cord and wool come to rest (craftbox/rest.ts, CraftLayer.cordSim), and that yarn without the mark is as it was. */
import { describe, expect, it } from 'vitest';
import { createProject, createTapeLayer } from '../../model/factory';
import { CORD_RESTS } from '../../model/newMarks';
import type { CraftLayer, Vec2 } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { craftSpec, createCraftLayer } from '../model';
import { comeToRest, type Rest } from '../rest';
import { buildSprite, yarnLines } from '../sprites';

type P = [number, number];
const STEP = 0.5;
/** The line in points every half millimetre. */
function even(p: readonly P[]): P[] {
  const o: P[] = [p[0]];
  let left = STEP;
  for (let i = 1; i < p.length; i++) {
    let [ax, ay] = p[i - 1];
    const [bx, by] = p[i];
    for (let l = Math.hypot(bx - ax, by - ay); l >= left; l = Math.hypot(bx - ax, by - ay)) { ax += ((bx - ax) * left) / l; ay += ((by - ay) * left) / l; o.push([ax, ay]); left = STEP; }
    left -= Math.hypot(bx - ax, by - ay);
  }
  return o;
}
const loop = even(Array.from({ length: 400 }, (_, k): P => { const a = 2 * Math.PI * (1.55 * (k / 399) - 0.05); return [32 * (k / 399) + 8 * Math.sin(a) + 8, 16 - 7.6 * Math.cos(a)]; })), zig = even([[0, 0], [8, 9], [15, -1], [18, 9], [21, 0], [30, 4]]), line = even([[0, 0], [60, 0]]);
const rest = (l: P[], r = 1.2, soft = false, held?: P[][]): Rest => comeToRest(l, STEP, r, soft, l.map(() => 0), held);
/** The tightest bend, in half widths. */
const tightest = (q: Rest, r: number): number => {
  let least = Infinity;
  for (let i = 3; i < q.pts.length - 3; i++) {
    const [a, b, c] = [q.pts[i - 3], q.pts[i], q.pts[i + 3]], far = (u: P, v: P): number => Math.hypot(u[0] - v[0], u[1] - v[1]), area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area > 1e-9) least = Math.min(least, (far(a, b) * far(b, c) * far(a, c)) / (4 * area));
  }
  return least / r;
};

describe('a cord that comes to rest', () => {
  it('lies along a line that asks nothing of it, round and flat on the card', () => {
    const q = rest(line);
    q.pts.forEach(([x, y], i) => { expect(x).toBeCloseTo(i * STEP, 2); expect(y).toBeCloseTo(0, 4); });
    expect(Math.max(...q.lift)).toBe(0); expect(Math.max(...q.wide)).toBeLessThan(1.001);
  });
  it('makes no kink: a sharp corner is a round about as tight as it is thick, for soft wool a little tighter', () => {
    const c = tightest(rest(zig), 1.2), w = tightest(rest(zig, 1.77, true), 1.77);
    expect(tightest({ pts: zig } as Rest, 1.2)).toBeLessThan(0.7);
    expect(c).toBeGreaterThan(1.4); expect(w).toBeGreaterThan(1.1); expect(w).toBeLessThan(c);
    // (and it is broader and lower there than where it runs straight)
    const q = rest(zig); expect(Math.max(...q.wide)).toBeGreaterThan(1.1); expect(q.wide[2]).toBeLessThan(1.02);
    q.wide.forEach((v, i) => expect(v * q.low[i]).toBeCloseTo(1, 6));
  });
  it('stays by where the hand laid it', () => {
    for (const l of [loop, zig]) for (const [x, y] of rest(l).pts) expect(Math.min(...l.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeLessThan(1.6 * 1.2 + 0.3);
  });
  it('goes over itself where it crosses, in a bow: the later part over the earlier, which stays down', () => {
    const q = rest(loop), top = q.lift.indexOf(Math.max(...q.lift)), at = q.pts[top];
    expect(q.lift[top]).toBeGreaterThan(1.6); expect(q.lift[top]).toBeLessThan(2.4);
    const below = q.pts.findIndex((p, i) => i < top - 20 && Math.hypot(p[0] - at[0], p[1] - at[1]) < 0.6);
    expect(below).toBeGreaterThan(0); expect(q.lift[below]).toBe(0);
    for (let i = 1; i < q.lift.length; i++) expect(Math.abs(q.lift[i] - q.lift[i - 1])).toBeLessThan(0.75);
    expect(q.lift[0]).toBe(0); expect(q.lift[q.lift.length - 1]).toBe(0);
  });
  it('is pressed broad and low under tape, and nowhere else', () => {
    const q = rest(line, 1.2, false, [[[20, -6], [40, -6], [40, 6], [20, 6]]]);
    expect(q.wide[60]).toBeGreaterThan(1.18); expect(q.low[60]).toBeLessThan(0.85); expect(q.wide[10]).toBeLessThan(1.001); expect(q.wide[110]).toBeLessThan(1.001);
  });
  it('does not pile up in a scribble', () => {
    const s = even(Array.from({ length: 30 }, (_, k): P => [k * 1.2, k % 2 ? 25 : 0]));
    expect(Math.max(...rest(s).lift)).toBeLessThan(5);
  });
  it('rests the same way each time, and in well under 0.3 s across a card', () => {
    expect(rest(loop)).toEqual(rest(loop));
    const long = even(Array.from({ length: 200 }, (_, k): P => [k, 20 + 12 * Math.sin(k / 9)])), t = performance.now();
    rest(long);
    expect(performance.now() - t).toBeLessThan(300);
  });
});

describe('the mark', () => {
  const px = 8, lay = (yarn: 'cord' | 'wool', more: Partial<CraftLayer> = {}): CraftLayer => ({ ...createCraftLayer('yarn', 0, 0, { yarn, seed: 7,  path: loop.filter((_, i) => i % 4 === 0).map(([x, y]): Vec2 => [x * px, y * px]) }), look: { cut: { skill: 0.8 } }, ...more }) as CraftLayer;
  it('is given to nothing while the switch is off, and only its own value is read from a file, for cord and wool', () => {
    expect(CORD_RESTS).toBe(false); expect('cordSim' in createCraftLayer('yarn', 0, 0, { yarn: 'cord' })).toBe(false);
    const p = createProject();
    p.layers.push(lay('cord', { cordSim: 1 }), lay('cord', { cordSim: 2 as unknown as 1 }), lay('cord'), { ...createCraftLayer('button', 5, 5), cordSim: 1 });
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((l) => (l.kind === 'craft' ? l.cordSim : 'x'))).toEqual([1, undefined, undefined, undefined]);
  });
  it.each(['cord', 'wool'] as const)('%s without it asks for what it asked for, and lies along its line in all views', (yarn) => {
    const p = createProject(), l = lay(yarn), spec = craftSpec(p, l, 1);
    expect('rests' in spec || 'held' in spec).toBe(false);
    const [q] = yarnLines(spec, px);
    expect(q.rest).toBeUndefined();
    const [r] = yarnLines(craftSpec(p, { ...l, cordSim: 1 }, 1), px);
    expect(r.rest!.wide.length).toBe(r.pts.length); expect(r.lift.length).toBe(r.pts.length);
    expect(Math.max(...r.lift)).toBeGreaterThan(Math.max(...q.lift) + 1);
  });
  it('a strip of tape over it is in what it is built from, one beside it or under it is not', () => {
    const p = createProject({ dpi: 200 }), mm = 200 / 25.4, l = { ...lay('cord', { cordSim: 1 }), path: line.filter((_, i) => i % 10 === 0).map(([x, y]): Vec2 => [x * mm, y * mm]) }, over = createTapeLayer(p, 30 * mm, 0), beside = createTapeLayer(p, 30 * mm, 60 * mm);
    p.layers = [over, l, beside];
    expect(craftSpec(p, l, 1).held).toBeUndefined();
    p.layers = [l, over, beside];
    expect(craftSpec(p, l, 1).held).toHaveLength(1);
    const [q] = yarnLines(craftSpec(p, l, 1), mm);
    expect(q.rest!.wide[60]).toBeGreaterThan(1.15); expect(q.rest!.wide[4]).toBeLessThan(1.02);
  });
  it('the coarse first look and the full build lie the same way', () => {
    const p = createProject(), l = lay('cord', { cordSim: 1 }), [a] = yarnLines(craftSpec(p, l, 1), px), [b] = yarnLines(craftSpec(p, l, 0.25), px * 0.25);
    expect(b.pts.length).toBe(a.pts.length);
    a.pts.forEach(([x, y], i) => { expect(b.pts[i][0]).toBeCloseTo(x, 1); expect(b.pts[i][1]).toBeCloseTo(y, 1); });
    expect(buildSprite(craftSpec(p, l, 0.5), px * 0.5).w).toBeGreaterThan(0);
  });
});
