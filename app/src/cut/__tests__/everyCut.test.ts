/**
 * What must hold for every cut of every shape, whoever makes it: real numbers, never further from the wanted line than the worst slip of the
 * tool, no edge that crosses itself. CUTS=100000 (and FROM=…) in the environment makes a long run of it.
 */
import { describe, expect, it } from 'vitest';
import { hashSeed, Rng } from '../../util/random';
import { lastCutDebug } from '../index';
import { giveWay } from '../giveWay';
import { netCaught, NearestOn, safetyNet, worstMm } from '../net';
import type { CutResult } from '../../build/types';
import type { Vec2 } from '../../model/types';
import { crowd, cutOne, pick } from './crowd';
import { circleRing, MM, TOOLS } from './fixtures';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const CUTS = Number(env.CUTS ?? 600), FROM = Number(env.FROM ?? 0);

describe('stroke ends that give way to each other', () => {
  /** A closed line of strokes with errors; now and then a very short stroke, a sharp turn or a huge error. */
  const line = (seed: number) => {
    const r = new Rng(hashSeed(seed, 'ends')), n = 4 + Math.floor(r.float() * 26);
    const many = (f: () => number): number[] => Array.from({ length: n }, f);
    return {
      off: Float64Array.from(many(() => r.gauss() * (r.float() < 0.1 ? 20 : 2))),
      length: many(() => (r.float() < 0.15 ? r.range(0, 0.4) : r.range(1, 20))),
      turn: many(() => r.gauss() * 0.6),
      keep: many(() => (r.float() < 0.1 ? NaN : r.range(0.35, 0.7))),
      fixed: many(() => r.float()).map((v) => v < 0.15),
    };
  };
  const size = (v: ArrayLike<number>): number => Math.sqrt(Array.from(v).reduce((s, x) => s + x * x, 0));

  it('never let the errors grow, whatever they start from', () => {
    for (let s = 0; s < 20000; s++) {
      const l = line(s);
      const free = { ...l, fixed: l.fixed.map(() => false) }, before = size(l.off), sum = l.off.reduce((a, b) => a + b, 0);
      giveWay(free);
      if (!(size(free.off) <= before + 1e-6)) throw new Error(`seed ${s}: ${before} became ${size(free.off)}`);
      if (!(Math.abs(free.off.reduce((a, b) => a + b, 0) - sum) < 1e-6)) throw new Error(`seed ${s}: the line moved as a whole`);
    }
  });

  it('leave corners where they are and stay within bounds beside them', () => {
    for (let s = 0; s < 20000; s++) {
      const l = line(s), was = l.off.slice(), most = Math.max(...was.map(Math.abs));
      giveWay(l);
      l.fixed.forEach((f, i) => { if (f && l.off[i] !== was[i]) throw new Error(`seed ${s}: corner ${i} moved`); });
      // (the way to a line that keeps every rule is at most 2 x the largest error at each end)
      if (!(size(l.off) <= 3 * most * Math.sqrt(was.length))) throw new Error(`seed ${s}: ${most} became ${size(l.off)}`);
    }
  });

  it('take away a bend against the curve', () => {
    const n = 12, off = new Float64Array(n);
    off[3] = -4;
    const turn = Array.from({ length: n }, () => Math.PI / 6);
    giveWay({ off, turn, length: turn.map(() => 10), keep: turn.map(() => 0.5), fixed: turn.map(() => false) });
    for (let i = 0; i < n; i++) expect(Math.PI / 6 + (2 * off[i] - off[(i + 11) % n] - off[(i + 1) % n]) / 10).toBeGreaterThan(0.45 * (Math.PI / 6));
  });
});

describe('the safety net', () => {
  const ring = circleRing(300, 300, 200), empty = (): CutResult => ({ rings: [ring.map((p): Vec2 => [p[0], p[1]])], slits: [], creases: [], flaps: [] });

  it('leaves a sound cut alone, and puts a lost point back on the wanted line and counts it', () => {
    const had = netCaught.cuts, a = empty();
    safetyNet(a, [ring], 'scissors', 0.5, 0, 11.8);
    expect(a).toEqual(empty());
    expect(netCaught.cuts).toBe(had);
    const b = empty();
    b.rings[0][10] = [3e15, -1e15];
    b.rings[0][20] = [NaN, 5];
    safetyNet(b, [ring], 'scissors', 0.5, 0, 11.8);
    expect(netCaught.cuts).toBe(had + 1);
    expect(b.rings[0]).toHaveLength(ring.length - 1);
    for (const [x, y] of b.rings[0]) expect(Math.abs(Math.hypot(x - 300, y - 300) - 200)).toBeLessThan(0.1);
    netCaught.cuts = had;
  });

  it('knows a limit for every tool, narrower the better the hand', () => {
    for (const t of TOOLS) for (const [a, b] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1]]) expect(worstMm(t, b), t).toBeLessThanOrEqual(worstMm(t, a));
    for (const t of TOOLS) expect(worstMm(t, 0), t).toBeLessThan(t === 'folded' ? 120 : 40);
  });

  it('finds the nearest place exactly', () => {
    const r = new Rng(5), rings = [ring, circleRing(330, 280, 60).reverse()], near = new NearestOn(rings, 35);
    for (let i = 0; i < 400; i++) {
      const x = r.range(-300, 900), y = r.range(-300, 900);
      const want = Math.min(Math.abs(Math.hypot(x - 300, y - 300) - 200), Math.abs(Math.hypot(x - 330, y - 280) - 60));
      expect(Math.abs(near.at(x, y)[2] - want)).toBeLessThan(0.1);
    }
  });
});

it('the cuts that once lost a point far outside the picture stay near the line', async () => {
  const shapes = await crowd(), had = netCaught.cuts;
  const lost: [string, number, number, number][] = [['letter burnt-serif g7', 0, 0, 959976], ['letter stencil-cut g3', 0.25, 1, 81901], ['letter pinked-block g1', 0.25, 1, 638536]];
  for (const [id, skill, rough, seed] of lost) {
    const cut = { id, tool: 'scissors' as const, skill, rough, sizeMm: 400, seed, marginMm: 0 }, f = cutOne(shapes.find((s) => s.id === id)!, cut);
    expect(f.finite, cut.id).toBe(true);
    expect(f.offMm, cut.id).toBeLessThan(worstMm('scissors', cut.skill));
  }
  expect(netCaught.cuts).toBe(had);
}, 60_000);

it('a needle gets a point a few margins long, not one that runs out of the picture', () => {
  // (the first one ran 16 m out; the others are as thin, turned to all sides)
  const sliver: Vec2[] = [[0, 0], [1, 0.01], [0, 0.03]];
  const needle = (deg: number, turn: number): Vec2[] => {
    const w = Math.tan((deg * Math.PI) / 360), c = Math.cos(turn), s = Math.sin(turn);
    return [[0, -w], [1, 0], [0, w]].map(([x, y]): Vec2 => [1 + x * c - y * s, 1 + x * s + y * c]);
  };
  const shapes = [sliver, needle(0.5, 0.3), needle(1.2, 2), needle(2.5, 4), needle(5, 5.5)], far = (ring: readonly Vec2[], tip: readonly Vec2[]): number => Math.max(...ring.map((p) => Math.min(...tip.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));
  const had = netCaught.cuts;
  for (const [i, ring] of shapes.entries()) for (const skill of [0, 0.25, 0.5, 0.75, 1]) for (const marginMm of [-1, 0, 1.5, 4, 10]) {
    const cut = { id: `needle ${i}`, tool: 'scissors' as const, skill, rough: 0.2, sizeMm: 60, seed: i ? i : 555376, marginMm };
    const f = cutOne({ id: cut.id, rings: [ring] }, cut), what = JSON.stringify(cut);
    expect(f.finite, what).toBe(true);
    // the mitre limit of plan.ts (1.6 to 3.2 margins, 10 for God-like), a margin of slack, and the hand
    const side = ring.flatMap((a, k) => { const b = ring[(k + 1) % 3]; return Array.from({ length: 60 }, (_, j): Vec2 => [((a[0] + ((b[0] - a[0]) * j) / 60) * 60 + 20) * MM, ((a[1] + ((b[1] - a[1]) * j) / 60) * 60 + 20) * MM]); });
    for (const r of lastCutDebug.region ?? []) expect(far(r, side) / MM, what).toBeLessThan(((skill === 1 ? 10 : 3.2) + 1) * Math.abs(marginMm) + 1.5);
  }
  expect(netCaught.cuts).toBe(had);
}, 120_000);

it(`a crowd of ${CUTS} cuts: every shape, tool, level and roughness`, async () => {
  const shapes = await crowd(), wrong: string[] = [], had = netCaught.cuts;
  for (let n = FROM; n < FROM + CUTS; n++) {
    const { shape, cut } = pick(shapes, n), before = netCaught.cuts;
    if (!env.CUTS && cut.sizeMm > 40) continue; // (the large ones take most of the time: the long run has them)
    const f = cutOne(shape, cut);
    if (!f.finite || netCaught.cuts > before) wrong.push(`${n}: ${JSON.stringify(cut)} ${netCaught.last}`);
    if (f.crossings && cut.tool === 'scissors') wrong.push(`${n}: ${JSON.stringify(cut)} crosses itself`);
  }
  expect(wrong).toEqual([]);
  expect(netCaught.cuts).toBe(had);
}, 60_000 + CUTS * 400);
