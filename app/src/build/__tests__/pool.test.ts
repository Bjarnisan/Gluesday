/** Piece worker pool scheduling: readiness, one job per worker, priorities, pinning, resources, cancel, failures. */
import { describe, expect, it, vi } from 'vitest';
import { JobCancelledError, PieceWorkerPool, WorkerUnavailableError, type PoolResource } from '../worker/pool';
import type { ToWorker } from '../worker/protocol';
import { ScriptedWorker, settle } from './fakeWorker';

function makePool(size: number) {
  const workers: ScriptedWorker[] = [];
  const pool = new PieceWorkerPool(size, () => {
    const w = new ScriptedWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
  return { pool, workers };
}

const job = (tag: string) => (id: number) => ({ type: 'drop', cutId: id, tag }) as unknown as ToWorker;

describe('PieceWorkerPool', () => {
  it('dispatches only to ready workers, one job each, in priority / FIFO order', async () => {
    const { pool, workers } = makePool(2);
    const a = pool.submit(job('a'));
    const b = pool.submit(job('b'));
    const c = pool.submit(job('c'), { priority: 1 });
    expect(workers.length).toBe(2);
    expect(workers[0].received.length + workers[1].received.length).toBe(0);
    workers[0].ready();
    await settle();
    // the preview-priority job goes first
    expect(workers[0].received.map((m) => (m as unknown as { tag: string }).tag)).toEqual(['c']);
    workers[1].ready();
    await settle();
    expect(workers[1].received.map((m) => (m as unknown as { tag: string }).tag)).toEqual(['a']);
    workers[0].done(c.id, 5);
    await expect(c.promise).resolves.toMatchObject({ ms: 5, slot: { index: 0 } });
    await settle();
    expect(workers[0].received.map((m) => (m as unknown as { tag: string }).tag)).toEqual(['c', 'b']);
    workers[1].done(a.id);
    workers[0].done(b.id);
    await Promise.all([a.promise, b.promise]);
    expect(pool.getStats()).toMatchObject({ size: 2, ready: 2, busy: 0, queued: 0, jobs: 3, workerMs: 7 });
  });

  it('sends its workers home when they have been idle for a while, and fetches new ones for the next job', async () => {
    const { pool, workers } = makePool(2);
    expect(pool.goHome(0)).toBe(false);
    pool.warm();
    workers.forEach((w) => w.ready());
    await settle();
    const a = pool.submit(job('a'));
    await settle();
    // (not while one is at work, nor right after: a piece is made in two goes)
    expect(pool.goHome(0)).toBe(false);
    workers.find((w) => w.received.length)!.done(a.id);
    const { slot } = await a.promise;
    expect(pool.goHome()).toBe(false);
    expect(pool.goHome(0)).toBe(true);
    expect([workers.length, pool.getStats().ready]).toEqual([2, 0]);
    // (what was pinned to one that is gone fails over, as after a crash; any other job gets a worker)
    await expect(pool.submit(job('pinned'), { pin: slot }).promise).rejects.toBeInstanceOf(WorkerUnavailableError);
    const b = pool.submit(job('b'));
    expect(workers.length).toBe(3);
    workers[2].ready();
    await settle();
    workers[2].done(b.id);
    await expect(b.promise).resolves.toBeTruthy();
    expect(pool.usable).toBe(true);
  });

  it('runs pinned jobs on their worker only', async () => {
    const { pool, workers } = makePool(2);
    pool.warm();
    workers.forEach((w) => w.ready());
    await settle();
    const first = pool.submit(job('first'));
    await settle();
    const owner = workers.findIndex((w) => w.received.length === 1);
    workers[owner].done(first.id);
    const r = await first.promise;
    // occupy the owner, then queue a job pinned to it: the other (idle) worker must not take it
    const busy = pool.submit(job('busy'), { pin: r.slot });
    const pinned = pool.submit(job('pinned'), { pin: r.slot });
    await settle();
    expect(workers[1 - owner].received.length).toBe(0);
    workers[owner].done(busy.id);
    await settle();
    expect(workers[owner].received.map((m) => (m as unknown as { tag: string }).tag)).toEqual(['first', 'busy', 'pinned']);
    workers[owner].done(pinned.id);
    await pinned.promise;
  });

  it('cancels queued jobs without sending them', async () => {
    const { pool, workers } = makePool(1);
    const a = pool.submit(job('a'));
    const b = pool.submit(job('b'));
    b.cancel();
    await expect(b.promise).rejects.toBeInstanceOf(JobCancelledError);
    workers[0].ready();
    await settle();
    workers[0].done(a.id);
    await a.promise;
    await settle();
    expect(workers[0].received.length).toBe(1);
  });

  it('installs resources once per worker before the jobs that need them', async () => {
    const { pool, workers } = makePool(1);
    const install = vi.fn(() => ({ msg: { type: 'mask', maskId: 7, width: 1, height: 1, data: new Uint8Array(1) } as ToWorker }));
    const res: PoolResource = { id: pool.resourceId({}), install };
    pool.warm();
    workers[0].ready();
    await settle();
    const a = pool.submit(job('a'), { needs: [res] });
    await settle();
    workers[0].done(a.id);
    await a.promise;
    const b = pool.submit(job('b'), { needs: [res] });
    await settle();
    workers[0].done(b.id);
    await b.promise;
    expect(install).toHaveBeenCalledTimes(1);
    expect(workers[0].received.map((m) => m.type)).toEqual(['mask', 'drop', 'drop']);
    // ids are stable per object
    const o = {};
    expect(pool.resourceId(o)).toBe(pool.resourceId(o));
    expect(pool.resourceId(o)).not.toBe(pool.resourceId({}));
  });

  it('sends a job to the idle worker that already holds its resources', async () => {
    const { pool, workers } = makePool(2);
    pool.warm();
    workers.forEach((w) => w.ready());
    await settle();
    const install = vi.fn(() => ({ msg: { type: 'mask', maskId: 3, width: 1, height: 1, data: new Uint8Array(1) } as ToWorker }));
    const res: PoolResource = { id: pool.resourceId({}), install };
    // occupy worker 0 so the first job lands on worker 1, which then holds the resource
    const block = pool.submit(job('block'));
    await settle();
    const first = pool.submit(job('first'), { needs: [res] });
    await settle();
    expect(workers[1].received.map((m) => m.type)).toEqual(['mask', 'drop']);
    workers[1].done(first.id);
    workers[0].done(block.id);
    await Promise.all([first.promise, block.promise]);
    await settle();
    // both idle: worker 0 comes first in the scan but leaves the job to worker 1 (no second install)
    const again = pool.submit(job('again'), { needs: [res], priority: 1 });
    const other = pool.submit(job('other'));
    await settle();
    expect(install).toHaveBeenCalledTimes(1);
    expect(workers[1].received.map((m) => (m as unknown as { tag?: string }).tag ?? m.type)).toEqual(['mask', 'first', 'again']);
    // ...and still takes other work meanwhile
    expect(workers[0].received.map((m) => (m as unknown as { tag: string }).tag)).toEqual(['block', 'other']);
    workers[1].done(again.id);
    workers[0].done(other.id);
    await Promise.all([again.promise, other.promise]);
    // the holder is busy: an idle worker without the resource installs it rather than waiting
    const busy = pool.submit(job('busy'), { pin: (await again.promise).slot });
    await settle();
    const third = pool.submit(job('third'), { needs: [res] });
    await settle();
    expect(install).toHaveBeenCalledTimes(2);
    expect(workers[0].received.map((m) => (m as unknown as { tag?: string }).tag ?? m.type)).toEqual(['block', 'other', 'mask', 'third']);
    workers[0].done(third.id);
    workers[1].done(busy.id);
    await Promise.all([third.promise, busy.promise]);
  });

  it('fails a job whose resource cannot be posted without leaving its worker busy', async () => {
    const { pool, workers } = makePool(1);
    pool.warm();
    workers[0].ready();
    await settle();
    // a worker whose postMessage throws for one install message (DataCloneError in a browser)
    const post = workers[0].postMessage.bind(workers[0]);
    workers[0].postMessage = (m: unknown) => {
      if ((m as ToWorker).type === 'mask') throw new Error('DataCloneError');
      post(m);
    };
    for (const async of [false, true]) {
      const msg = { type: 'mask', maskId: 1, width: 1, height: 1, data: new Uint8Array(1) } as ToWorker;
      const bad: PoolResource = { id: pool.resourceId({}), install: () => (async ? Promise.resolve({ msg }) : { msg }) };
      const a = pool.submit(job('a'), { needs: [bad] });
      await expect(a.promise).rejects.toThrow('DataCloneError');
      // the worker is free again
      const b = pool.submit(job('b'));
      await settle();
      expect(pool.getStats().busy).toBe(1);
      workers[0].done(b.id);
      await expect(b.promise).resolves.toBeTruthy();
    }
  });

  it('gives up on workers that fail to start (callers fall back to the main thread)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { pool, workers } = makePool(2);
    const a = pool.submit(job('a'));
    workers[0].fail('module failed to load');
    await expect(a.promise).rejects.toBeInstanceOf(WorkerUnavailableError);
    expect(pool.usable).toBe(false);
    expect(workers.every((w) => w.terminated)).toBe(true);
    await expect(pool.submit(job('b')).promise).rejects.toBeInstanceOf(WorkerUnavailableError);
    warn.mockRestore();
  });

  it('replaces a worker that crashes while running a job', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { pool, workers } = makePool(1);
    const a = pool.submit(job('a'));
    const b = pool.submit(job('b'));
    workers[0].ready();
    await settle();
    workers[0].fail('out of memory');
    await expect(a.promise).rejects.toBeInstanceOf(WorkerUnavailableError);
    expect(pool.usable).toBe(true);
    expect(workers.length).toBe(2);
    workers[1].ready();
    await settle();
    workers[1].done(b.id);
    await expect(b.promise).resolves.toBeTruthy();
    warn.mockRestore();
  });

  it('rejects a job whose worker reports an error, and keeps going', async () => {
    const { pool, workers } = makePool(1);
    pool.warm();
    workers[0].ready();
    await settle();
    const a = pool.submit(job('a'));
    const b = pool.submit(job('b'));
    await settle();
    workers[0].emit({ type: 'error', id: a.id, message: 'boom' });
    await expect(a.promise).rejects.toThrow('boom');
    await settle();
    workers[0].done(b.id);
    await expect(b.promise).resolves.toBeTruthy();
  });
});
