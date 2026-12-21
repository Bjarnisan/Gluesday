/**
 * Rendered hover preview for the History tab (DOC-246), the pure part: ONE lazily created offscreen engine, a latest-wins
 * queue, an LRU of finished bitmaps (24) per step key. Tested with a fake engine (__tests__/historyRender.test.ts).
 *
 * Order of things, so the panel never waits: the layout thumbnail (historyPreview.ts) shows at once; `request()` asks for the
 * real render; when it is ready `onReady(key)` fires and the panel swaps the bitmap in. Nothing here touches the store, the
 * live engine or the undo history. A failed engine (no WebGL2, compile error) is remembered: the layout stays, no retry loop.
 */

/** What a finished render is (an ImageBitmap in the app). */
export interface PreviewBitmap {
  width: number;
  height: number;
  close?(): void;
}

/** The offscreen engine: renders one project to a small bitmap. Created once, reused, disposed with the panel. */
export interface PreviewEngine<P, B extends PreviewBitmap> {
  render(project: P, width: number): Promise<B>;
  dispose(): void;
}

export interface RenderedPreviewService<P, B extends PreviewBitmap> {
  /** The finished bitmap for a step, or null (then show the layout). Refreshes its place in the LRU. */
  peek(key: string): B | null;
  /** Ask for a render (latest wins: a request replaces one that has not started). No-op when cached, failed or disposed. */
  request(key: string, project: P): void;
  /** The pointer left: a request that has not started is dropped (one already rendering finishes and is cached). */
  cancel(): void;
  /** Panel closed: drops the queue, closes the bitmaps and disposes the engine. Results arriving later are discarded. */
  dispose(): void;
  /** For tests and diagnostics. */
  stats(): { cached: number; engineCreated: boolean; failed: boolean; busy: boolean };
}

export interface ServiceOptions<P, B extends PreviewBitmap> {
  /** Called at most once, on the first render that is actually started (never on hover alone). May throw. */
  create: () => PreviewEngine<P, B>;
  /** Thumbnail width, px. */
  width?: number;
  max?: number;
  /** Runs `fn` when the browser is idle (requestIdleCallback), so the first compile does not land in the hover. */
  schedule?: (fn: () => void) => void;
  onReady: (key: string) => void;
}

export const PREVIEW_RENDER_WIDTH = 240;
export const PREVIEW_RENDER_CACHE_MAX = 24;

export function createRenderedPreviewService<P, B extends PreviewBitmap>(opts: ServiceOptions<P, B>): RenderedPreviewService<P, B> {
  const max = opts.max ?? PREVIEW_RENDER_CACHE_MAX;
  const width = opts.width ?? PREVIEW_RENDER_WIDTH;
  const schedule = opts.schedule ?? ((fn: () => void) => void Promise.resolve().then(fn));
  const cache = new Map<string, B>();
  let engine: PreviewEngine<P, B> | null = null;
  let want: { key: string; project: P } | null = null;
  let running = false;
  let failed = false;
  let disposed = false;
  let scheduled = false;

  const store = (key: string, b: B): void => {
    cache.get(key)?.close?.();
    cache.delete(key);
    cache.set(key, b);
    while (cache.size > max) {
      const old = cache.keys().next().value as string;
      cache.get(old)?.close?.();
      cache.delete(old);
    }
  };

  const pump = async (): Promise<void> => {
    if (running || disposed || failed) return;
    running = true;
    try {
      while (want && !disposed && !failed) {
        const job = want;
        want = null;
        if (cache.has(job.key)) continue;
        try {
          engine ??= opts.create();
          const bmp = await engine.render(job.project, width);
          if (disposed) {
            bmp.close?.();
            break;
          }
          store(job.key, bmp);
          opts.onReady(job.key);
        } catch (e) {
          // no WebGL2 / a compile error / a build failure: stay with the layout thumbnail for good
          failed = true;
          want = null;
          console.warn('[history preview] rendered preview unavailable, keeping the layout', e);
        }
      }
    } finally {
      running = false;
    }
  };

  const kick = (): void => {
    if (scheduled || running) return;
    scheduled = true;
    schedule(() => {
      scheduled = false;
      void pump();
    });
  };

  return {
    peek(key) {
      const b = cache.get(key);
      if (!b) return null;
      cache.delete(key);
      cache.set(key, b);
      return b;
    },
    request(key, project) {
      if (disposed || failed || cache.has(key)) return;
      want = { key, project };
      kick();
    },
    cancel() {
      want = null;
    },
    dispose() {
      disposed = true;
      want = null;
      for (const b of cache.values()) b.close?.();
      cache.clear();
      engine?.dispose();
      engine = null;
    },
    stats: () => ({ cached: cache.size, engineCreated: engine !== null, failed, busy: running }),
  };
}
