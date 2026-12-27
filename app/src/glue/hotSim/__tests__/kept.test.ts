/**
 * The slow shapes kept from one opening to the next (kept.ts): what was kept is taken as it was and no worker is started;
 * what was not is worked out and kept; and old or too many are thrown away. The database is a stand-in (a map).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Cache from '../cache';
import type { Kept } from '../kept';
import { bytesOf, markOf, sound, toDrop } from '../kept';
import { solveStrokeQuick, strokeJob, type StrokeJob, type StrokeShape } from '../stroke';

class StandIn {
  static all: StandIn[] = [];
  asked: { id: number; job: StrokeJob }[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  name: string;
  dead = false;
  constructor(_url: unknown, o?: { name?: string }) { this.name = o?.name ?? ''; StandIn.all.push(this); }
  postMessage(m: { id: number; job: StrokeJob }): void { this.asked.push(m); }
  terminate(): void { this.dead = true; }
}
const settlers = (): StandIn[] => StandIn.all.filter((w) => w.name === 'hot-glue-settle');

const A = strokeJob([[10, 10], [14, 11]], 3, 0.5, 5).job;
const slowOf = (j: StrokeJob): StrokeShape => { const q = solveStrokeQuick(j); return { ...q, height: q.height.map((v) => v * 0.5), by: 'slow' }; };

let cache: typeof Cache, store: Map<string, Kept>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.resetModules();
  StandIn.all = [];
  store = new Map();
  vi.stubGlobal('Worker', StandIn);
  vi.doMock('../kept', () => ({ keeps: () => true, markOf: async (j: unknown) => JSON.stringify(j),keptGet: async (k: string) => store.get(k), keptPut: (k: string, v: Kept) => void store.set(k, structuredClone(v)) }));
  cache = await import('../cache');
});
afterEach(() => {
  vi.doUnmock('../kept');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('slow shapes kept on this computer', () => {
  it('are worked out and kept the first time, and taken bit for bit without a worker the next', async () => {
    const made = slowOf(A);
    cache.settleLayer('L', [A]);
    await vi.advanceTimersByTimeAsync(600);
    const w = settlers()[0];
    w.onmessage!({ data: { id: w.asked[0].id, shape: made } });
    expect(store.size).toBe(1);
    cache.clearHotSim(); // (the card closed and opened again)
    cache.settleLayer('L', [A]);
    await vi.advanceTimersByTimeAsync(1200);
    expect(settlers()).toHaveLength(1);
    const back = cache.slowShape(A)!;
    expect(back.by).toBe('slow');
    expect(new Uint8Array(back.height.buffer)).toEqual(new Uint8Array(made.height.buffer));
    expect(cache.slowShapePending(['L'])).toBe(false);
  });

  it('are not taken for a stroke undone while they were being looked up', async () => {
    cache.settleLayer('L', [A]);
    vi.advanceTimersByTime(600); // (the look-up is under way)
    cache.settleLayer('L', []);
    await vi.advanceTimersByTimeAsync(1200);
    expect(settlers()).toHaveLength(0);
  });

  it('are found by everything that goes into the job, and not taken when damaged or of an old form', async () => {
    const mark = await markOf(A);
    expect(await markOf(structuredClone(A))).toBe(mark);
    // (a difference the short key in memory does not see)
    const near = { ...A, pts: A.pts.map(([x, y], i) => [i ? x : x + 1e-6, y] as [number, number]) };
    expect(await markOf(near)).not.toBe(mark);
    const v: Kept = { shape: slowOf(A) };
    const entry = { v, mark: await markOf(v) };
    expect(await sound(structuredClone(entry))).toEqual(v);
    const hurt = structuredClone(entry);
    hurt.v.shape!.height[0] += 1;
    expect(await sound(hurt)).toBeUndefined();
    expect(await sound(v as never)).toBeUndefined();
    expect(await sound(undefined)).toBeUndefined();
  });

  it('go when another build made them, and the longest unused when there is no room', () => {
    const notes = [['a|1', { t: 1, bytes: 60 }], ['a|2', { t: 3, bytes: 60 }], ['a|3', { t: 2, bytes: 60 }], ['old|1', { t: 9, bytes: 1 }]] as const;
    expect(toDrop(notes, 'a|', 130).sort()).toEqual(['a|1', 'old|1']);
    const h = new Float32Array(10);
    expect(bytesOf({ a: h, b: { c: h, d: new Uint8Array(3) }, e: 5 })).toBe(43);
  });
});
