/** How cord and wool come to rest (craftbox/rest.ts, CraftLayer.cordSim), and that yarn without the mark is as it was. */
import { describe, expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { createProject, createTapeLayer } from '../../model/factory';
import type { CraftLayer, Vec2 } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { craftSpec, createCraftLayer } from '../model';
import { comeToRest, type Rest } from '../rest';
import { buildSprite, yarnLines } from '../sprites';
import { yarnMeshes } from '../../raytrace/shape/yarn';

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
    expect(c).toBeGreaterThan(1.4); expect(w).toBeGreaterThan(0.95); expect(w).toBeLessThan(c);
    // (and it is broader and lower there than where it runs straight)
    const q = rest(zig); expect(Math.max(...q.wide)).toBeGreaterThan(1.1); expect(q.wide[2]).toBeLessThan(1.02);
    q.wide.forEach((v, i) => expect(v * q.low[i]).toBeCloseTo(1, 6));
  });
  it('lies side by side with itself in a narrow valley, soft wool too: no knob at the turn, and its legs do not grow into each other', () => {
    for (const [r, soft] of [[1.2, false], [1.77, true]] as const) {
      const { pts } = rest(zig, r, soft), low = pts.reduce((b, p, i) => (p[0] > 13 && p[0] < 24 && p[1] > pts[b][1] ? i : b), pts.findIndex((p) => p[0] > 14)), gap = (up: number): number => { const y = pts[low][1] - up, at = (d: number): number => { let i = low; while (pts[i][1] > y) i += d; return pts[i][0]; }; return at(1) - at(-1); };
      for (const up of [2, 3, 4, 5]) expect(gap(up * (r / 1.2))).toBeGreaterThan(1.9 * r);
      // (at the turn hardly wider than two strands for wool; hard cord takes a wider round)
      let most = 0; for (let up = 0.5; up < 4; up += 0.25) most = Math.max(most, gap(up));
      expect(most).toBeLessThan((soft ? 2.35 : 3.6) * r);
    }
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
  it('rests the same way each time, and in well under 0.3 s across a card', async () => {
    expect(rest(loop)).toEqual(rest(loop));
    const long = even(Array.from({ length: 200 }, (_, k): P => [k, 20 + 12 * Math.sin(k / 9)]));
    // (rounds of its loops for each point, whatever else the computer does: util/__tests__/workOf.ts; 2,600 when written)
    const work = await counted(() => import('../rest'), (m, workOf) => workOf(() => m.comeToRest(long, STEP, 1.2, false, long.map(() => 0))));
    expect(work / long.length).toBeLessThan(5200);
  });
});

describe('what is made of it', () => {
  it('its twist goes by the way along the risen line, so no ply is drawn long where it climbs', () => {
    const n = 81, pts = Array.from({ length: n }, (_, i): P => [i * STEP, 0]), up = (slope: number) => pts.map((_, i) => slope * STEP * Math.max(0, Math.min(20, i - 30))), one = Array.from({ length: n }, () => 1);
    const along = (slope: number): number => {
      const { uvs, positions } = yarnMeshes([{ pts, lift: up(slope), thin: 1, rest: { wide: one, low: one } }], { sizeMm: 2.4, soft: false, cotton: true, seed: 3, v: 2 }, (x, y) => [x, y], () => 0, 0).body, M = 40;
      // (how far its fibres run on from one ring of the first ply to the next: 12 mm to a turn of the picture)
      let sum = 0, rings = 0;
      for (let i = 1; positions[3 * i * M] < 24 && i < 200; i++) if (positions[3 * i * M] > 16) { rings++; sum += 12 * Math.abs(uvs![2 * i * M + 1] - uvs![2 * (i - 1) * M + 1]); }
      return sum / rings;
    };
    expect(along(1) / along(0)).toBeGreaterThan(1.3); expect(along(1) / along(0)).toBeLessThan(1.5);
  });
  it('the part below a crossing is in a soft shade that is gone a width further on', () => {
    const px = 8, l = { ...createCraftLayer('yarn', 0, 0, { yarn: 'cord', seed: 7, path: loop.filter((_, i) => i % 4 === 0).map(([x, y]): Vec2 => [x * px, y * px]) }), look: { cut: { skill: 0.8 } }, cordSim: 1 as const } as CraftLayer;
    const spec = craftSpec(createProject(), l, 1), s = buildSprite(spec, px), [q] = yarnLines(spec, px), top = q.lift.indexOf(Math.max(...q.lift)), below = q.pts.findIndex((p, i) => i < top - 20 && Math.hypot(p[0] - q.pts[top][0], p[1] - q.pts[top][1]) < 0.6);
    /** How much light goes round through it (what the view's hard shadow is softened by) so many mm before the crossing. */
    const wrap = (mm: number): number => { const [x, y] = q.pts[below - Math.round(mm / STEP)], i = Math.floor(y * px - s.y0) * s.w + Math.floor(x * px - s.x0); return s.ext[4 * i + 3] / 255; };
    expect(wrap(2)).toBeGreaterThan(0.9); expect(wrap(9)).toBeCloseTo(0.45, 1);
  });
});

describe('the mark', () => {
  const px = 8, lay = (yarn: 'cord' | 'wool', more: Partial<CraftLayer> = {}): CraftLayer => ({ ...createCraftLayer('yarn', 0, 0, { yarn, seed: 7,  path: loop.filter((_, i) => i % 4 === 0).map(([x, y]): Vec2 => [x * px, y * px]) }), look: { cut: { skill: 0.8 } }, cordSim: undefined, ...more }) as CraftLayer;
  it('is given to new cord and wool and to nothing else, and only its own value is read from a file', () => {
    expect((['cord', 'wool', 'pipe', 'tinsel'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).cordSim)).toEqual([1, 1, undefined, undefined]);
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
