/** Which glue gets threads drawn out of the melt, and that all other glue keeps the threads it had (glue/strings/, GLU-123). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BuiltPiece } from '../../../build/types';
import { createProject, createShapeLayer } from '../../../model/factory';
import { DRAWN_THREADS, glueLaid } from '../../../model/newMarks';
import { hotStringPaths, stringHand, STRING_LEN_MAX_MM, pathLengthMm, buildStringMap } from '../../hotStringMap';
import { drawnThreads, piecesThreads, threadsState } from '../pieces';
import { buildHotLayerMap } from '../../strokes';

const ring = (h: number): [number, number][] => Array.from({ length: 40 }, (_, i) => { const s = Math.floor(i / 10), u = (i % 10) / 10, c = [[-h, -h], [h, -h], [h, h], [-h, h]], a = c[s], b = c[(s + 1) % 4]; return [30 + a[0] + u * (b[0] - a[0]), 30 + a[1] + u * (b[1] - a[1])]; });
const today = (seed: number, skill: number) => hotStringPaths({ seed, skill, mess: 1, rings: [ring(17)], areaMm2: 34 * 34 });
const drawn = (seed: number, skill: number) => drawnThreads({ threads: today(seed, skill), seed, curl: stringHand(skill).curl });
const PPM = 200 / 25.4;
const piece = (seed: number, skill: number, threadV?: 1): BuiltPiece => ({ x: 0, y: 0, key: 'k', seed, version: `v${seed}`, rings: [ring(17).map(([x, y]) => [x * PPM, y * PPM])], look: { cut: { skill }, paper: {}, glue: { type: 'hot-glue', mess: 1, lift: 0, ...(threadV ? { threadV } : {}) } } }) as unknown as BuiltPiece;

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
    const thick = buildStringMap(p, PPM)!, thin = buildStringMap(piece(4, 0.1), PPM)!;
    const lit = (d: Uint8ClampedArray): number => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 250) n++; return n; };
    // (the foot is broad in Standard too)
    expect(lit(thick.data)).toBeGreaterThan(lit(thin.data));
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
    expect(mod.piecesThreads(p, PPM, () => today(5, 0.1)).paths).toEqual(drawn(5, 0.1));
  });
});

describe('the mark', () => {
  it('is given to nothing while the switch is off', () => {
    expect(DRAWN_THREADS).toBe(false);
    expect('thread' in glueLaid('hot-glue', 0.3)).toBe(false);
    expect(createShapeLayer(createProject(), 'rect', '#ffffff').look).toEqual({});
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
