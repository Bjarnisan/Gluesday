/** Which glue gets threads drawn out of the melt, and that all other glue keeps the threads it had (glue/strings/, GLU-123). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BuiltPiece } from '../../../build/types';
import { createProject, createShapeLayer } from '../../../model/factory';
import { resolveLook } from '../../../model/look';
import { glueLaid } from '../../../model/newMarks';
import { hotStringPaths, stringHand, STRING_LEN_MAX_MM, pathLengthMm, buildStringMap } from '../../hotStringMap';
import { HOT_HEIGHT_MM, hotEncodeD } from '../../hotGlueCodec';
import { drawnThreads, piecesThreads, threadsState } from '../pieces';
import { rooted } from '../roots';
import { buildHotLayerMap } from '../../strokes';
import { laidThread } from '../../../three/scene3d/glueMesh';
import { threadAlong } from '../thread';

const ring = (h: number): [number, number][] => Array.from({ length: 40 }, (_, i) => { const s = Math.floor(i / 10), u = (i % 10) / 10, c = [[-h, -h], [h, -h], [h, h], [-h, h]], a = c[s], b = c[(s + 1) % 4]; return [30 + a[0] + u * (b[0] - a[0]), 30 + a[1] + u * (b[1] - a[1])]; });
const today = (seed: number, skill: number) => hotStringPaths({ seed, skill, mess: 1, rings: [ring(17)], areaMm2: 34 * 34 });
const drawn = (seed: number, skill: number) => drawnThreads({ threads: today(seed, skill), seed, curl: stringHand(skill).curl });
const PPM = 200 / 25.4;
/** A square of paper 34 mm wide; `rim`: hot glue 1.2 mm wide came out all round it. */
const SIDE = Math.round(60 * PPM), inside = (x: number, y: number): number => 17 - Math.max(Math.abs(x - 30), Math.abs(y - 30));
const maps = (rim: boolean) => {
  const fields = new Float32Array(4 * SIDE * SIDE), glue = new Uint8ClampedArray(4 * SIDE * SIDE);
  for (let j = 0, k = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++, k += 4) {
    const e = inside((i + 0.5) / PPM, (j + 0.5) / PPM), d = rim ? 1.2 + Math.min(0, e) : -1;
    fields[k] = e * PPM; glue[k + 1] = 255 * hotEncodeD(d); glue[k + 2] = d > 0 ? (255 * 0.6 * Math.min(1, d / 0.6)) / HOT_HEIGHT_MM : 0;
  }
  return { fields, glue, width: SIDE, height: SIDE };
};
const RIM = maps(true), BARE = maps(false);
const piece = (seed: number, skill: number, threadV?: 1, on = RIM): BuiltPiece => ({ x: 0, y: 0, key: 'k', seed, version: `v${seed}`, ...on, rings: [ring(17).map(([x, y]) => [x * PPM, y * PPM])], look: { cut: { skill }, paper: {}, glue: { type: 'hot-glue', mess: 1, lift: 0, ...(threadV ? { threadV } : {}) } } }) as unknown as BuiltPiece;

afterEach(() => vi.unstubAllGlobals());

describe('threads drawn out of the melt at the edge of a piece', () => {
  it('are as many and as long as the hand makes them today, at every level, and none at God-like', () => {
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) for (let seed = 1; seed < 6; seed++) {
      const a = today(seed, skill), b = drawn(seed, skill);
      expect(b.length).toBe(a.length);
      if (skill === 1) expect(b.length).toBe(0);
      b.forEach((p, i) => { expect(Math.abs(pathLengthMm(p.pts) - pathLengthMm(a[i].pts))).toBeLessThan(0.51); expect(pathLengthMm(p.pts)).toBeLessThanOrEqual(STRING_LEN_MAX_MM + 1); expect(p.pts[0]).toEqual(a[i].pts[0]); });
    }
  });
  it('are the same ones each time they are made', () => expect(drawn(3, 0.1)).toEqual(drawn(3, 0.1)));
  it('a piece without the mark keeps the threads it had, and they are painted as they were', () => {
    const p = piece(3, 0.1), got = piecesThreads(p, PPM, () => today(3, 0.1), true);
    expect(got).toEqual({ paths: today(3, 0.1) });
    expect(threadsState(p, PPM)).toBe('');
    expect(got.paths.every((q) => !q.thread)).toBe(true);
  });
  it('a piece with it has them at once where there is no worker, in the map and in the list alike', () => {
    vi.stubGlobal('Worker', undefined);
    const p = piece(4, 0.1, 1), { paths, wait } = piecesThreads(p, PPM, () => today(4, 0.1));
    expect(wait).toBeUndefined(); expect(paths.some((q) => q.thread)).toBe(true);
    expect(threadsState(p, PPM)).toBe('|drawn');
    const map = buildStringMap(p, PPM)!;
    for (const q of paths) for (const [x, y] of q.pts.slice(2, -4)) {
      const i = Math.floor((x * PPM - map.x0) / map.cell), j = Math.floor((y * PPM - map.y0) / map.cell);
      expect(map.data[4 * (j * map.w + i) + 3]).toBeGreaterThan(130);
    }
  });
  it('shows today\'s until the worker has drawn them out', async () => {
    const asked: { id: number; work: Parameters<typeof drawnThreads>[0] }[] = [];
    let it: { onmessage?: (e: unknown) => void } = {};
    vi.resetModules();
    vi.stubGlobal('Worker', class { onmessage?: (e: unknown) => void; constructor() { it = this; } postMessage(m: never): void { asked.push(m); } terminate(): void {} });
    const mod = await import('../pieces'), p = piece(5, 0.1, 1), first = mod.piecesThreads(p, PPM, () => today(5, 0.1));
    expect(first.paths).toEqual(today(5, 0.1)); expect(first.wait).toBeTruthy(); expect(mod.threadsState(p, PPM)).toBe('|soon');
    expect(asked.length).toBe(1);
    mod.piecesThreads(p, PPM, () => today(5, 0.1));
    expect(asked.length).toBe(1);
    it.onmessage!({ data: { id: asked[0].id, map: drawnThreads(asked[0].work) } });
    await first.wait;
    expect(mod.threadsState(p, PPM)).toBe('|drawn');
    expect(mod.piecesThreads(p, PPM, () => today(5, 0.1)).paths).toEqual(drawnThreads({ threads: rooted(p, PPM, today(5, 0.1)), seed: 5, curl: stringHand(0.1).curl }));
  });
});

describe('where a thread of a piece begins', () => {
  const starts = (on: typeof RIM) => { const out: { p: ReturnType<typeof rooted>[number]; e: number }[] = []; for (let seed = 1; seed < 40; seed++) for (const p of rooted(piece(seed, 0.1, 1, on), PPM, today(seed, 0.1))) out.push({ p, e: inside(...p.pts[0]) }); return out; };
  const all = Array.from({ length: 39 }, (_, i) => today(i + 1, 0.1).length).reduce((a, b) => a + b, 0);
  it('in the glue that came out from under it, where there is some: none is left out there', () => {
    const s = starts(RIM), inGlue = s.filter(({ e }) => e > -1.05);
    // (any other is on a drop, its own or that of one beside it)
    for (const { e } of s) expect(e).toBeLessThan(-0.05);
    for (const { p, e } of s) if (e <= -1.05 && !p.drop) expect(s.some((q) => q.p.drop && Math.hypot(q.p.pts[0][0] - p.pts[0][0], q.p.pts[0][1] - p.pts[0][1]) < 1e-6)).toBe(true);
    expect(inGlue.length).toBeGreaterThan(0.6 * all); expect(s.length).toBeGreaterThan(0.85 * all);
  });
  it('in a small drop beside it where the card is bare; never on top of the paper', () => {
    const s = starts(BARE);
    for (const { p, e } of s) { if (p.drop) { expect(p.drop).toBeGreaterThanOrEqual(0.4); expect(p.drop).toBeLessThanOrEqual(0.75); } expect(e).toBeLessThan(-0.4 - (p.drop ?? 0.4)); }
    // (some share one)
    expect(s.filter(({ p }) => p.drop).length).toBeLessThan(s.length);
    expect(s.length).toBeGreaterThan(0.7 * all);
  });
});

describe('a thread on the card', () => {
  const t = threadAlong(Array.from({ length: 21 }, (_, i): [number, number] => [20 + i, 20]), 5, 0.08)!, path = { pts: t.pts, widthMm: 0.1, thread: t };
  const lay = (glueAt: (x: number, y: number) => number) => laidThread(path, [1, 0, 0, -1, 0, 0], 90, 60, () => 0, glueAt);
  const dome = (x: number): number => Math.max(0, 1.2 * Math.sqrt(Math.max(0, 1 - ((x - 17.61) / 2.4) ** 2)));
  it('grows out of its bead: it begins under the skin, unseen, and stands on a low cone where it comes out', () => {
    const p = lay((x) => dome(x)), out = p.findIndex((q) => q[4] > 0);
    expect(p[0][0]).toBeLessThan(19.1); expect(p[0][4]).toBe(0); expect(p[0][2] + p[0][3]).toBeLessThan(dome(p[0][0]) + 0.02);
    // (no stump: its top is never more than a hair over the skin it comes out of, and a millimetre on it is a hair)
    expect(p[out][2] + p[out][3]).toBeLessThan(dome(p[out][0]) + 0.35);
    expect(p[out][3]).toBeGreaterThan(0.15); expect(p[out + 6][3]).toBeLessThan(0.09);
    for (let i = 1; i < p.length; i++) expect(Math.abs(p[i][2] + p[i][3] - p[i - 1][2] - p[i - 1][3])).toBeLessThan(0.3);
  });
  it('is a hair with a point at both ends where it leaves no glue', () => {
    const p = lay(() => 0);
    expect(p[0].slice(0, 2)).toEqual([20, -20]);
    expect(p[0][3]).toBeLessThan(0.02); expect(p[p.length - 1][3]).toBeLessThan(0.02);
    for (const q of p) { expect(q[3]).toBeLessThan(0.08); expect(q[4]).toBe(1); }
  });
});

describe('the mark', () => {
  it('comes with new hot glue only, on the card and under a new piece', () => {
    expect(glueLaid('hot-glue', 0.3).thread).toBe(1);
    expect('thread' in glueLaid('pva', 0.3)).toBe(false);
    const p = createProject(), piece = createShapeLayer(p, 'rect', '#ffffff'), hot = { ...piece, look: { glue: { type: 'hot-glue' as const } } };
    expect(piece.look).toEqual({});
    expect(resolveLook(p, piece).glue.threadV).toBeUndefined();
    expect(resolveLook(p, hot).glue.threadV).toBe(1);
    expect(resolveLook(p, { ...hot, drawV: 10 }).glue.threadV).toBeUndefined();
  });
  it('changes the threads of a line of glue and nothing else of it', () => {
    const stroke = { widthMm: 4, points: [[60, 60], [150, 80], [240, 60]] as [number, number][] };
    for (const seed of [11, 23, 35]) {
      const [a, b] = [undefined, true as const].map((thread) => buildHotLayerMap([{ ...stroke, ...(thread ? { thread } : {}) } as never], PPM, seed, 0.1)!);
      expect(b.hairs!.length).toBe(a.hairs!.length);
      expect(a.hairs!.every((h) => !h.thread)).toBe(true); expect(b.hairs!.every((h) => h.thread)).toBe(true);
      expect(b.w).toBe(a.w);
      let other = 0;
      for (let i = 0; i < a.data.length; i++) if (i % 4 !== 3 && a.data[i] !== b.data[i]) other++;
      expect(other).toBe(0);
    }
  });
});
