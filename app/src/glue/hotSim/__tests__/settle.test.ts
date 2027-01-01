/**
 * GLU-166: the slow shape of a hot-glue stroke is worked out in the background after a stroke, and the views settle onto it.
 * The worker is a stand-in that answers when the test says so; the clock is the test's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlueLayer } from '../../../model/types';
import type * as Cache from '../cache';
import type { OverAsk, OverJob } from '../over';
import { solveStrokeQuick, strokeJob, type StrokeJob, type StrokeShape } from '../stroke';

interface Ask { id: number; job: StrokeJob; slow: boolean; press?: Cache.PressJob }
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
  answerWith(data: object): void { const a = this.asked[this.answered++]; this.onmessage?.({ data: { id: a.id, ...data } }); }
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
  vi.stubGlobal('navigator', { hardwareConcurrency: 3 }); // (one job at a time: the order can be seen)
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
    expect(cache.slowShapePending(['L', 'M'])).toBe(true); // (come, and still settling in: a file waits for that too)
    vi.advanceTimersByTime(600);
    expect(cache.slowShapePending(['L', 'M'])).toBe(false);
  });

  it('works several at once on a computer with cores to spare, still the newest first', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 6 });
    cache.settleLayer('L', [A]);
    cache.settleLayer('M', [B]);
    cache.settleLayer('L', [A, C]);
    vi.advanceTimersByTime(600);
    expect(given()).toEqual([C, B, A]);
    expect(working()).toHaveLength(3);
    cache.settleLayer('M', []); // (B's layer changed: only its job stops)
    expect(working()).toHaveLength(2);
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

  it('presses a piece laid on the glue as one more job, once the strokes under it have their slow shapes', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const { pressGroup } = await import('../pressed');
    const glue = [{ points: [[300, 300]] as [number, number][], widthMm: 3 }];
    buildHotLayerMap(glue, 10, 7, 0.5, undefined, { sim: 'wait', owner: 'L' });
    vi.advanceTimersByTime(600);
    const w = working()[0];
    expect(w).toBeDefined();
    const pieceAt = (x: number) => ({ rings: [[[x, 250], [x + 100, 250], [x + 100, 350], [x, 350]] as [number, number][]], mm: 0.3, pressing: 0.5 });
    const pressOf = (x: number) => ({ above: [pieceAt(x)], below: [] } as unknown as NonNullable<Parameters<typeof buildHotLayerMap>[4]>);
    const before = buildHotLayerMap(glue, 10, 7, 0.5, pressOf(250), { sim: 'wait', owner: 'L' })!;
    expect(before.sim).toBeUndefined(); // (today's glue until the press has come)
    expect(w.dead).toBe(true); // (what the layer shows has changed)
    expect(cache.slowShapePending(['L'])).toBe(true);
    vi.advanceTimersByTime(600);
    // the stroke first: no press is asked for while its slow shape is not there
    const s = working()[0];
    expect(s.asked[0].press).toBeUndefined();
    s.answer(slowOf(s.asked[0].job));
    const p = working()[0], ask = p.asked[0].press!;
    expect(ask).toBeDefined();
    expect(ask.parts).toHaveLength(1);
    expect(ask.parts[0].shape.by).toBe('slow');
    expect(ask.pieces).toHaveLength(1);
    p.answerWith({ pressed: pressGroup(ask.parts, ask.pieces, ask.ox, ask.oy, ask.wMm, ask.hMm, ask.skill, ask.seed, ask.join) });
    expect(working()).toHaveLength(0);
    vi.advanceTimersByTime(1000);
    expect(cache.slowShapePending(['L'])).toBe(false);
    const after = buildHotLayerMap(glue, 10, 7, 0.5, pressOf(250), { sim: 'wait', owner: 'L' })!;
    expect(after.sim!.under).toBeDefined(); // (the pressed shape, as in the photo)
    // the piece moved: its press is another job, and until that has come the layer shows today's glue again
    const moved = buildHotLayerMap(glue, 10, 7, 0.5, pressOf(260), { sim: 'wait', owner: 'L' })!;
    expect(moved.sim).toBeUndefined();
    expect(cache.slowShapePending(['L'])).toBe(true);
    vi.advanceTimersByTime(600);
    expect(working()[0].asked[0].press).toBeDefined(); // (the stroke's slow shape is kept: only the press is made again)
  }, 60_000);

  it('keeps the pressed glue of every layer a crowded card shows; of a place left long ago it goes whole, and is asked for again there', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const { pressGroup } = await import('../pressed');
    const glue = [{ points: [[300, 300]] as [number, number][], widthMm: 3 }];
    const pressOf = (x: number) => ({ above: [{ rings: [[[x, 250], [x + 100, 250], [x + 100, 350], [x, 350]]], mm: 0.3, pressing: 0.5 }], below: [] } as unknown as NonNullable<Parameters<typeof buildHotLayerMap>[4]>);
    const map = (owner: string, x: number) => buildHotLayerMap(glue, 10, 7, 0.5, pressOf(x), { sim: 'wait', owner })!;
    let presses = 0;
    const settle = (): void => {
      vi.advanceTimersByTime(600);
      for (let w = working()[0]; w; w = working()[0]) {
        const { job, press: q } = w.asked[0];
        if (q) { presses++; w.answerWith({ pressed: pressGroup(q.parts, q.pieces, q.ox, q.oy, q.wMm, q.hMm, q.skill, q.seed, q.join) }); } else w.answer(slowOf(job));
      }
      vi.advanceTimersByTime(2000);
    };
    // (more lines of glue with a piece on them than places are kept for)
    const layers = Array.from({ length: 14 }, (_, i) => ({ owner: `L${i}`, x: 240 + i }));
    for (const l of layers) map(l.owner, l.x);
    settle();
    expect(presses).toBe(14);
    for (const l of layers) expect(map(l.owner, l.x).sim?.under, l.owner).toBeDefined();
    // one of the pieces goes to many places; the others' glue stays
    for (let n = 1; n <= 14; n++) { map('L0', 260 + n); settle(); }
    expect(presses).toBe(28);
    for (const l of layers.slice(1)) expect(map(l.owner, l.x).sim?.under, l.owner).toBeDefined();
    // put back: not said to be settled while its press is not there, and the press comes
    map('L0', 240);
    expect(cache.slowShapePending(['L0'])).toBe(true);
    expect(cache.hotSettleKey('L0')).toBe('1,');
    settle();
    expect(presses).toBe(29);
    expect(map('L0', 240).sim?.under).toBeDefined();
    // and the place it came from last is still there
    map('L0', 274);
    expect(cache.slowShapePending(['L0'])).toBe(false);
  }, 60_000);

  it('glue over the edge of a piece: the quick shape first, the slow one after it, and a dragged piece keeps the settled bead (GLU-168)', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const { overGroup, overJob } = await import('../over');
    const glue = [{ points: [[100, 100], [240, 100]] as [number, number][], widthMm: 3 }];
    const at = (x: number) => ({ rings: [[[x, 4], [x + 6, 4], [x + 6, 16], [x, 16]] as [number, number][]], mm: 0.3, thick: 0.3, raise: 0, pressing: 0.5 });
    const map = (x: number) => buildHotLayerMap(glue, 10, 7, 0.5, { above: [], below: [at(x)], over: true }, { sim: 'live', owner: 'L' })!;
    const live = (): StandIn => StandIn.all.find((w) => w.name !== 'hot-glue-settle')!;
    const asked = (i: number): OverAsk | OverJob => (live().asked[i] as unknown as { over: OverAsk | OverJob }).over;
    const laid = (o: OverAsk | OverJob) => overGroup('jobs' in o ? overJob(o, o.jobs.map(solveStrokeQuick)) : o);

    // nothing yet: the older glue, and the quick shape is asked for at once
    expect(map(15).sim).toBeUndefined();
    expect(live().asked).toHaveLength(1);
    expect('jobs' in asked(0)).toBe(true);
    live().answerWith({ pressed: laid(asked(0)) });
    const quick = map(15);
    expect(quick.pending).toBeUndefined();
    expect(quick.sim!.parts[0].shape.by).toBe('quick');

    // the stroke's slow shape, then the slow one over the piece
    vi.advanceTimersByTime(600);
    working()[0].answer(slowOf(working()[0].asked[0].job));
    const w = working()[0], over = w.asked[0].press as unknown as OverJob;
    expect(over.over).toBe(true);
    w.answerWith({ pressed: overGroup(over) });
    vi.advanceTimersByTime(2000);
    const settled = map(15);
    expect(settled.sim!.parts[0].shape.by).toBe('slow');

    // dragged: the settled glue stays until the next has come, laid from the same slow stroke; a place it has left is dropped
    for (const x of [15.5, 16, 16.5]) {
      const m = map(x);
      expect(m.pending).toBe(1);
      expect(m.sim!.parts[0].shape.by).toBe('slow');
    }
    expect(live().asked).toHaveLength(2);
    expect('jobs' in asked(1)).toBe(false);
    live().answerWith({ pressed: laid(asked(1)) });
    expect(live().asked).toHaveLength(3);
    expect(asked(2).pieces[0].rings[0][0][0]).toBe(16.5);
    live().answerWith({ pressed: laid(asked(2)) });
    expect(live().asked).toHaveLength(3); // (16 was never worked out)
    const now = map(16.5);
    expect(now.pending).toBeUndefined();
    expect(now.sim!.parts[0].shape.by).toBe('slow');
    expect(Array.from(now.data)).not.toEqual(Array.from(settled.data));
  }, 60_000);

  it('a piece that comes under settled glue, and leaves it again, never brings the older bead back', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const { overGroup } = await import('../over');
    const glue = [{ points: [[100, 100], [240, 100]] as [number, number][], widthMm: 3 }];
    const at = (x: number) => ({ rings: [[[x, 4], [x + 6, 4], [x + 6, 16], [x, 16]] as [number, number][]], mm: 0.3, thick: 0.3, raise: 0, pressing: 0.5 });
    const map = (x: number) => buildHotLayerMap(glue, 10, 7, 0.5, { above: [], below: [at(x)], over: true }, { sim: 'live', owner: 'L' })!;
    const live = (): StandIn => StandIn.all.find((w) => w.name !== 'hot-glue-settle')!;
    // the piece lies beside the glue: the bead of a bare card, quick and then slow
    map(32);
    live().answer(solveStrokeQuick(live().asked[0].job));
    vi.advanceTimersByTime(600);
    working()[0].answer(slowOf(working()[0].asked[0].job));
    vi.advanceTimersByTime(2000);
    expect(map(32).sim!.parts[0].shape.by).toBe('slow');
    // it comes under it: the same bead until that has been laid over the piece, from the slow shape
    const first = map(15);
    expect(first.pending).toBe(1);
    expect(first.steps).toBeUndefined();
    expect(first.sim!.parts[0].shape.by).toBe('slow');
    const over = (live().asked[1] as unknown as { over: OverJob }).over;
    expect('jobs' in over).toBe(false);
    live().answerWith({ pressed: overGroup(over) });
    const laid = map(15);
    expect(laid.steps).toBeDefined();
    expect(laid.sim!.parts[0].shape.by).toBe('slow');
    // and away again: at once the bead of a bare card
    const away = map(32);
    expect(away.pending).toBeUndefined();
    expect(away.steps).toBeUndefined();
    expect(away.sim!.parts[0].shape.by).toBe('slow');
  }, 60_000);

  it('keeps today\'s glue under a piece when a stroke\'s slow shape fails', async () => {
    const { buildHotLayerMap } = await import('../../strokes');
    const glue = [{ points: [[300, 300]] as [number, number][], widthMm: 3 }];
    const piece = { rings: [[[250, 250], [350, 250], [350, 350], [250, 350]] as [number, number][]], mm: 0.3, pressing: 0.5 };
    const press = { above: [piece], below: [] } as unknown as NonNullable<Parameters<typeof buildHotLayerMap>[4]>;
    buildHotLayerMap(glue, 10, 7, 0.5, press, { sim: 'wait', owner: 'L' });
    vi.advanceTimersByTime(600);
    working()[0].onerror?.();
    expect(working()).toHaveLength(0);
    expect(cache.slowShapePending(['L'])).toBe(false);
    expect(buildHotLayerMap(glue, 10, 7, 0.5, press, { sim: 'wait', owner: 'L' })!.sim).toBeUndefined();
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
    expect(come).toBe(false); // (it has come, but has not settled in yet)
    vi.advanceTimersByTime(600);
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
