/** The workers' practice pieces (worker/practice.ts): when they are cut, that they give way, and that a piece made later is the same to the last bit. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import { buildPieces } from '../pieceJobs';
import { shapeSources } from '../shapes';
import { PieceWorkerPool } from '../worker/pool';
import { AGAIN_MS, ENOUGH, practise, Practice, QUIET_MS } from '../worker/practice';
import { InProcessWorker } from './fakeWorker';

const project = createProject({ sizeMm: { w: 70, h: 50 } } as never);
function start(size: number) {
  const workers: InProcessWorker[] = [], pool = new PieceWorkerPool(size, () => (workers.push(new InProcessWorker()), workers[workers.length - 1] as unknown as Worker));
  pool.warm();
  return { pool, workers };
}
const sum = (a: ArrayLike<number>): number => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return h >>> 0; };

describe('when the workers practise', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Practice whose pieces are empty ones that take 30 ms; `at`: how many were being cut at once, at most. */
  function practising(size: number) {
    const s = start(size), seen = { free: true, now: 0, most: 0, by: [] as number[] };
    const p = new Practice({
      free: () => (seen.free ? project : null),
      pool: () => s.pool,
      cut: async (_card, slot) => {
        seen.most = Math.max(seen.most, ++seen.now);
        seen.by.push(slot.index);
        await new Promise((r) => setTimeout(r, 30));
        (slot as unknown as { made: number }).made++;
        seen.now--;
      },
    });
    return { ...s, seen, p };
  }

  it('each of them, one at a time, a few pieces each, and then no more', async () => {
    const { seen, p } = practising(3);
    p.soon();
    await vi.advanceTimersByTimeAsync(QUIET_MS - 20);
    expect(seen.by).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect([0, 1, 2].map((i) => seen.by.filter((q) => q === i).length)).toEqual([ENOUGH, ENOUGH, ENOUGH]);
    expect(seen.most).toBe(1);
    p.soon();
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen.by.length).toBe(3 * ENOUGH);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('not while a hand is at work, nor while a worker has something to do', async () => {
    const { pool, seen, p } = practising(2);
    seen.free = false;
    p.soon();
    await vi.advanceTimersByTimeAsync(3 * AGAIN_MS);
    expect(seen.by).toEqual([]);
    seen.free = true;
    const busy = (pool as unknown as { slots: { busy: unknown }[] }).slots[1];
    busy.busy = {};
    await vi.advanceTimersByTimeAsync(3 * AGAIN_MS);
    expect(seen.by).toEqual([]);
    busy.busy = null;
    await vi.advanceTimersByTimeAsync(3 * AGAIN_MS);
    expect(seen.by.length).toBe(2 * ENOUGH);
  });

  it('those that were sent home are left there, and nobody goes on looking', async () => {
    const { pool, workers, seen, p } = practising(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(pool.goHome(0)).toBe(true);
    p.soon();
    await vi.advanceTimersByTimeAsync(5000);
    expect([seen.by.length, workers.length, vi.getTimerCount()]).toEqual([0, 2, 0]);
  });
});

describe('the engine', () => {
  it('has them practise when the card stands still, for the card on screen, and not while something is going on', async () => {
    const turns = vi.spyOn(Practice.prototype, 'soon').mockImplementation(() => {}), { Engine } = await import('../../engine/Engine');
    (globalThis as { document?: unknown }).document ??= { visibilityState: 'visible' };
    const inside = (e: unknown) => e as { emitStatus(): void; warming: boolean; project: unknown; interacting: boolean; mode: string; practice: { host: { free(): unknown } } };
    const e = inside(new Engine());
    e.warming = true;
    e.emitStatus();
    expect(turns).toHaveBeenCalledTimes(0);
    e.warming = false;
    e.emitStatus();
    expect(turns).toHaveBeenCalledTimes(1);
    const free = () => e.practice.host.free();
    expect(free()).toBe(null);
    e.project = project;
    expect(free()).toBe(project);
    for (const [k, v, was] of [['warming', true, false], ['mode', 'raytrace', 'standard']] as const) {
      Object.assign(e, { [k]: v });
      expect(free(), k).toBe(null);
      Object.assign(e, { [k]: was });
    }
    const aside = inside(new Engine({ viewport: false }));
    for (const w of [true, false]) (aside.warming = w), aside.emitStatus();
    expect(turns).toHaveBeenCalledTimes(1);
    turns.mockRestore();
  });
});

describe('a practice piece', () => {
  it('goes to the worker it is meant for, counts as practice, and a real piece is the same after it', async () => {
    const real = async (pool: PieceWorkerPool) => {
      const layer = createShapeLayer(project, 'star', '#1d4e89'), style = getStyle(project.styleId);
      Object.assign(layer, { id: 'real', seed: 77, width: 300, height: 300 });
      const sources = await shapeSources(layer, { project, style, pxPerMm: project.canvas.dpi / 25.4, buildScale: 1, look: resolveLook(project, layer, style) });
      const [p] = await buildPieces(sources, { pxPerMm: project.canvas.dpi / 25.4, group: false, pool });
      return [p.version, p.width, p.height, sum(new Uint8Array(p.fields.buffer)), sum(p.albedo.data), JSON.stringify(p.rings)];
    };
    const fresh = start(1), used = start(2);
    await new Promise((r) => setTimeout(r, 20));
    (used.pool as unknown as { slots: { made: number }[] }).slots[0].made = ENOUGH;
    const slot = used.pool.unpractised(ENOUGH)!; // (the second: the first has practised)
    for (let n = 0; n < 2; n++) await practise(project, slot, used.pool, n);
    expect(used.workers.map((w) => w.received.length)).toEqual([0, 2]);
    expect([used.pool.unpractised(2), used.pool.practised(2), used.pool.unpractised(3)?.index]).toEqual([null, true, 1]);
    // (the real one on the worker that has practised)
    const first = (used.pool as unknown as { slots: { ready: boolean }[] }).slots[0];
    first.ready = false;
    expect(await real(used.pool)).toEqual(await real(fresh.pool));
    expect(used.workers.map((w) => w.received.length)).toEqual([0, 3]);
  });

  it('is asked for behind everything that is wanted', () => {
    const { pool } = start(1), asked: unknown[] = [], submit = pool.submit.bind(pool);
    pool.submit = (make, o) => (asked.push(o?.priority), submit(make, o));
    void practise(project, { index: 0 } as never, pool, 0).catch(() => {});
    return vi.waitFor(() => expect(asked).toEqual([-1]));
  });
});
