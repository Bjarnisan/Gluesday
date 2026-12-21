import { describe, expect, it, vi } from 'vitest';
import { createRenderedPreviewService, type PreviewBitmap, type PreviewEngine } from '../historyRender';

interface Bmp extends PreviewBitmap {
  closed: boolean;
}

function harness(opts: { max?: number; failCreate?: boolean; failRender?: boolean } = {}) {
  const made: { creates: number; rendered: string[]; disposed: number; bitmaps: Bmp[] } = { creates: 0, rendered: [], disposed: 0, bitmaps: [] };
  const gates: (() => void)[] = [];
  const ready: string[] = [];
  const engine: PreviewEngine<string, Bmp> = {
    async render(p) {
      made.rendered.push(p);
      if (opts.failRender) throw new Error('boom');
      await new Promise<void>((res) => gates.push(res));
      const b: Bmp = { width: 240, height: 160, closed: false, close() { this.closed = true; } };
      made.bitmaps.push(b);
      return b;
    },
    dispose() {
      made.disposed++;
    },
  };
  const queue: (() => void)[] = [];
  const svc = createRenderedPreviewService<string, Bmp>({
    create: () => {
      made.creates++;
      if (opts.failCreate) throw new Error('no webgl');
      return engine;
    },
    max: opts.max,
    schedule: (fn) => queue.push(fn),
    onReady: (k) => ready.push(k),
  });
  const idle = (): void => void queue.splice(0).forEach((f) => f());
  const finish = async (): Promise<void> => {
    gates.splice(0).forEach((g) => g());
    await new Promise((r) => setTimeout(r, 0));
  };
  return { svc, made, ready, idle, finish };
}

describe('rendered preview service', () => {
  it('creates no engine until a request runs, then exactly one for every later request', async () => {
    const h = harness();
    expect(h.svc.stats().engineCreated).toBe(false);
    h.svc.request('a', 'A');
    expect(h.made.creates).toBe(0); // still waiting for idle time
    h.idle();
    await h.finish();
    h.svc.request('b', 'B');
    h.idle();
    await h.finish();
    expect(h.made.creates).toBe(1);
    expect(h.made.rendered).toEqual(['A', 'B']);
  });

  it('falls back in order: miss = null (layout shows), then the bitmap after onReady, then cache hits without rendering', async () => {
    const h = harness();
    expect(h.svc.peek('a')).toBeNull();
    h.svc.request('a', 'A');
    expect(h.svc.peek('a')).toBeNull();
    h.idle();
    await h.finish();
    expect(h.ready).toEqual(['a']);
    expect(h.svc.peek('a')).not.toBeNull();
    h.svc.request('a', 'A'); // cached: nothing queued
    h.idle();
    expect(h.made.rendered).toEqual(['A']);
  });

  it('latest wins: requests that have not started are replaced, cancel drops the waiting one', async () => {
    const h = harness();
    h.svc.request('a', 'A');
    h.svc.request('b', 'B');
    h.svc.request('c', 'C');
    h.idle();
    await h.finish();
    expect(h.made.rendered).toEqual(['C']);
    h.svc.request('d', 'D');
    h.svc.cancel();
    h.idle();
    await h.finish();
    expect(h.made.rendered).toEqual(['C']);
  });

  it('a request that arrives while one renders is rendered next (the running one is kept)', async () => {
    const h = harness();
    h.svc.request('a', 'A');
    h.idle();
    await Promise.resolve();
    h.svc.request('b', 'B');
    h.svc.request('c', 'C');
    await h.finish();
    await h.finish();
    expect(h.made.rendered).toEqual(['A', 'C']);
    expect(h.svc.peek('a')).not.toBeNull();
    expect(h.svc.peek('c')).not.toBeNull();
  });

  it('keeps at most `max` bitmaps, oldest out first and closed; a peek refreshes', async () => {
    const h = harness({ max: 2 });
    for (const k of ['a', 'b']) {
      h.svc.request(k, k.toUpperCase());
      h.idle();
      await h.finish();
    }
    h.svc.peek('a'); // b is now the oldest
    h.svc.request('c', 'C');
    h.idle();
    await h.finish();
    expect(h.svc.stats().cached).toBe(2);
    expect(h.svc.peek('b')).toBeNull();
    expect(h.svc.peek('a')).not.toBeNull();
    expect(h.made.bitmaps[1].closed).toBe(true);
    expect(h.made.bitmaps[0].closed).toBe(false);
  });

  it('defaults to 24 cached steps', async () => {
    const h = harness();
    for (let i = 0; i < 26; i++) {
      h.svc.request(`k${i}`, `P${i}`);
      h.idle();
      await h.finish();
    }
    expect(h.svc.stats().cached).toBe(24);
    expect(h.svc.peek('k0')).toBeNull();
    expect(h.svc.peek('k25')).not.toBeNull();
  });

  it('a failing engine is remembered: the layout stays, no retry', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const o of [{ failCreate: true }, { failRender: true }]) {
      const h = harness(o);
      h.svc.request('a', 'A');
      h.idle();
      await h.finish();
      expect(h.svc.stats().failed).toBe(true);
      h.svc.request('b', 'B');
      h.idle();
      await h.finish();
      expect(h.made.creates).toBe(1);
      expect(h.svc.peek('a')).toBeNull();
      expect(h.ready).toEqual([]);
    }
    warn.mockRestore();
  });

  it('dispose closes bitmaps, disposes the engine once and discards a render that finishes afterwards', async () => {
    const h = harness();
    h.svc.request('a', 'A');
    h.idle();
    await h.finish();
    h.svc.request('b', 'B');
    h.idle();
    await Promise.resolve(); // b is rendering
    h.svc.dispose();
    await h.finish();
    expect(h.made.disposed).toBe(1);
    expect(h.made.bitmaps.every((b) => b.closed)).toBe(true);
    expect(h.svc.peek('b')).toBeNull();
    expect(h.ready).toEqual(['a']);
    h.svc.request('c', 'C');
    h.idle();
    expect(h.made.rendered).toEqual(['A', 'B']);
  });
});
