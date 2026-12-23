/**
 * GLU-166: the slow shape of a hot-glue stroke is worked out in the background after a stroke, and the views settle onto it.
 * The worker is a stand-in that answers when the test says so; the clock is the test's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlueLayer } from '../../../model/types';
import type * as Cache from '../cache';
import { solveStrokeQuick, strokeJob, type StrokeJob, type StrokeShape } from '../stroke';

interface Ask { id: number; job: StrokeJob; slow: boolean }
class StandIn {
  static all: StandIn[] = [];
  name: string;
  asked: Ask[] = [];
  dead = false;
  answered = 0;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: unknown, o?: { name?: string }) { this.name = o?.name ?? ''; StandIn.all.push(this); }
  postMessage(m: Ask): void { this.asked.push(m); }
  terminate(): void { this.dead = true; }
  answer(shape: StrokeShape): void { const a = this.asked[this.answered++]; this.onmessage?.({ data: { id: a.id, shape } }); }
}
/** The slow jobs the background has been given, in order, and the one it works on now. */
const settlers = (): StandIn[] => StandIn.all.filter((w) => w.name === 'hot-glue-settle');
const given = (): StrokeJob[] => settlers().flatMap((w) => w.asked.map((a) => a.job));
const working = (): StandIn[] => settlers().filter((w) => !w.dead && w.asked.length > w.answered);

const dot = (w: number, seed = 5): StrokeJob => strokeJob([[10, 10]], w, 0.5, seed).job;
const A = dot(3), B = dot(3.5), C = dot(4);
/** A slow shape that is plainly not the quick one: half as high. */
function slowOf(j: StrokeJob): StrokeShape {
  const q = solveStrokeQuick(j);
  return { ...q, height: q.height.map((v) => v * 0.5), by: 'slow' };
}

let cache: typeof Cache;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.resetModules();
  StandIn.all = [];
  vi.stubGlobal('Worker', StandIn);
  cache = await import('../cache');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the slow shape in the background (GLU-166)', () => {
  it('starts after half a second of quiet, and every change starts the wait again', () => {
    cache.settleLayer('L', [A]);
    vi.advanceTimersByTime(450);
    expect(given()).toEqual([]);
    cache.settleLayer('L', [A, B]); // (still drawing)
    vi.advanceTimersByTime(450);
    expect(given()).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(given()).toEqual([B]);
    expect(working()).toHaveLength(1);
    expect(cache.slowShapePending(['L'])).toBe(true);
  });

  it('works one job at a time, the newest first', () => {
    cache.settleLayer('L', [A]);
    cache.settleLayer('M', [B]);
    cache.settleLayer('L', [A, C]);
    vi.advanceTimersByTime(600);
    expect(given()).toEqual([C]);
    working()[0].answer(slowOf(C));
    expect(given()).toEqual([C, B]);
    expect(working()).toHaveLength(1);
    working()[0].answer(slowOf(B));
    expect(given()).toEqual([C, B, A]);
    working()[0].answer(slowOf(A));
    expect(working()).toHaveLength(0);
    expect(cache.slowShapePending(['L', 'M'])).toBe(false);
  });

  it('stops the job of a layer that gets a new stroke, and not for a stroke on another layer', () => {
    cache.settleLayer('L', [A]);
    vi.advanceTimersByTime(600);
    const w = working()[0];
    cache.settleLayer('M', [C]);
    expect(w.dead).toBe(false);
    cache.settleLayer('L', [A, B]);
    expect(w.dead).toBe(true);
    vi.advanceTimersByTime(600);
    expect(given()).toEqual([A, B]); // (the new stroke first; A again after it)
  });

  it('stops it on undo', () => {
    cache.settleLayer('L', [A, B]);
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w.asked[0].job).toEqual(B);
    cache.settleLayer('L', [A]);
    expect(w.dead).toBe(true);
    vi.advanceTimersByTime(600);
    expect(given()).toEqual([B, A]);
  });

  it('keeps nothing of a stroke undone while its slow shape was on its way, even if the worker answers late', () => {
    cache.settleLayer('L', [A]);
    vi.advanceTimersByTime(600);
    working()[0].answer(slowOf(A));
    vi.advanceTimersByTime(600); // (A has settled)
    cache.settleLayer('L', [A, B]); // a new stroke
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w.asked[0].job).toEqual(B);
    cache.settleLayer('L', [A]); // undo
    expect(w.dead).toBe(true);
    w.answer(slowOf(B)); // (an answer that was already on its way)
    expect(cache.liveShape(B, true)!.by).toBe('quick');
    expect(cache.hotSettle('L')).toBe(1);
    expect(cache.slowShapePending(['L'])).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(given()).toEqual([A, B]); // (and B is not asked for again)
  });

  it('stops a layer\'s job when a piece is laid on its glue (the glue under a piece is not the study\'s yet)', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const glue = [{ points: [[300, 300]] as [number, number][], widthMm: 3 }];
    buildHotLayerMap(glue, 10, 7, 0.5, undefined, { sim: 'wait', owner: 'L' });
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w).toBeDefined();
    const piece = { rings: [[[250, 250], [350, 250], [350, 350], [250, 350]] as [number, number][]], mm: 0.3, pressing: 0.5 };
    const press = { above: [piece], below: [] } as unknown as NonNullable<Parameters<typeof buildHotLayerMap>[4]>;
    buildHotLayerMap(glue, 10, 7, 0.5, press, { sim: 'wait', owner: 'L' });
    expect(w.dead).toBe(true);
    expect(cache.slowShapePending(['L'])).toBe(false);
  }, 60_000);

  it('stops it when the layer is deleted, and asks nothing more for it', () => {
    cache.settleLayer('M', [C]);
    cache.settleLayer('L', [A, B]);
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w.asked[0].job).toEqual(B);
    cache.keepSettleLayers(new Set(['M']));
    expect(w.dead).toBe(true);
    expect(cache.slowShapePending(['L'])).toBe(false);
    vi.advanceTimersByTime(600);
    expect(given()).toEqual([B, C]);
    working()[0].answer(slowOf(C));
    vi.advanceTimersByTime(5000);
    expect(given()).toEqual([B, C]);
  });

  it('settles from the quick shape to the slow one over about 0.4 s, made ready first; a file takes the slow one at once', () => {
    const quick = cache.liveShape(A, true)!;
    expect(quick.by).toBe('quick');
    cache.settleLayer('L', [A]);
    expect(cache.hotSettle('L')).toBe(1); // (nothing settling)
    vi.advanceTimersByTime(600);
    const slow = slowOf(A), told = vi.fn(), settledThen: number[] = [], ready = vi.fn(() => void settledThen.push(cache.hotSettle('L')));
    cache.onHotGlueReady(told);
    cache.onSettleWarm(ready);
    const k0 = cache.hotSettleKey('L');
    working()[0].answer(slow);
    // (what the views need of it is made first, in a task of its own; until then they keep the picture they have)
    expect(cache.liveShape(A, true, 'from')).toBe(quick);
    expect(cache.liveShape(A, true, 'to')).toBe(slow);
    expect(cache.hotSettle('L')).toBe(0);
    expect(cache.hotSettleKey('L')).toBe(k0);
    cache.hotSimSync(true);
    expect(cache.liveShape(A, true, 'from')).toBe(slow);
    cache.hotSimSync(false);
    vi.advanceTimersByTime(1);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(settledThen).toEqual([0]); // (made ready before it settles)
    vi.advanceTimersByTime(200);
    const mid = cache.hotSettle('L');
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
    expect(cache.hotSettleKey('L')).not.toBe(k0);
    expect(told.mock.calls.length).toBeGreaterThan(3); // (the views are told to draw again on the way)
    vi.advanceTimersByTime(250);
    expect(cache.hotSettle('L')).toBe(1);
    expect(cache.liveShape(A, true, 'from')).toBe(slow);
    const k1 = cache.hotSettleKey('L'), n = told.mock.calls.length;
    vi.advanceTimersByTime(2000);
    expect(cache.hotSettleKey('L')).toBe(k1);
    expect(told.mock.calls.length).toBe(n); // (and then left alone)
  });

  it('blends a layer\'s map from before to after', async () => {
    const { blendHotMaps, settledHotMap } = await import('../../strokes');
    const map = (v: number) => ({ data: new Uint8ClampedArray([v, v, v, v]), w: 1, h: 1, cell: 1, x0: 0, y0: 0, hairs: [] });
    const a = map(0), b = map(200);
    expect(Array.from(blendHotMaps(a, b, 0).data)).toEqual([0, 0, 0, 0]);
    expect(blendHotMaps(a, b, 0.5).data[1]).toBe(100);
    expect(Array.from(blendHotMaps(a, b, 1).data)).toEqual([200, 200, 200, 200]);
    const ends: string[] = [], build = (end: 'from' | 'to') => (ends.push(end), end === 'from' ? a : b);
    expect(settledHotMap(build, 0)).toBe(a);
    expect(settledHotMap(build, 1)).toBe(b);
    expect(ends).toEqual(['from', 'to']); // (no blend, and no map of the other end, when there is nothing to blend)
  });

  it('tells a file when every slow shape the layers wait for has come (render/onItsWay.ts)', async () => {
    cache.settleLayer('L', [A, B]);
    vi.advanceTimersByTime(600);
    let come = false;
    void cache.hotSlowReady().then(() => (come = true));
    working()[0].answer(slowOf(B));
    await Promise.resolve();
    expect(come).toBe(false);
    working()[0].answer(slowOf(A));
    await Promise.resolve();
    expect(come).toBe(true);
    expect(cache.slowShapePending(['L'])).toBe(false);
  });

  it('puts nothing new into the card: the layer is the same after its glue has settled', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const layer = { id: 'L', kind: 'glue', glue: 'hot-glue', seed: 7, strokes: [{ points: [[300, 300]], widthMm: 3 }] } as unknown as GlueLayer;
    const before = JSON.stringify(layer);
    buildHotLayerMap(layer.strokes, 10, layer.seed, 0.5, undefined, { sim: 'wait', owner: layer.id });
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w).toBeDefined();
    w.answer(slowOf(w.asked[0].job));
    vi.advanceTimersByTime(1000);
    const after = buildHotLayerMap(layer.strokes, 10, layer.seed, 0.5, undefined, { sim: 'wait', owner: layer.id })!;
    expect(after.sim!.parts[0].shape.by).toBe('slow');
    expect(JSON.stringify(layer)).toBe(before);
  }, 60_000);
});
