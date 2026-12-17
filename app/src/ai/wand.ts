/**
 * Magic wand in a worker (falls back to the main thread if workers are unavailable or fail).
 * The picture is sent once per RGBA buffer; clicks are answered in order. OWNER: AI frontend agent.
 */
import { magicWand, maskBBox, type Rect } from './maskOps';
import type { WandIn, WandOut } from './wand.worker';

export interface WandResult {
  data: Uint8Array;
  /** Bounding box of the selected pixels (null = nothing). */
  bbox: Rect | null;
  /** Fill time in ms (worker or main thread). */
  ms: number;
  where: 'worker' | 'main';
}

interface Pending {
  resolve: (r: WandResult) => void;
  fallback: () => void;
}

let worker: Worker | null | undefined; // undefined: not created yet; null: unavailable
const pending = new Map<number, Pending>();
let seq = 0;
let imageSeq = 0;
/** The buffer the worker currently holds (weakly, so a closed mat's picture can be freed). */
let sentRef: { deref(): Uint8ClampedArray | undefined } | null = null;
let sentId = 0;

function failAll(): void {
  worker = null;
  sentRef = null;
  const all = [...pending.values()];
  pending.clear();
  for (const p of all) p.fallback();
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./wand.worker.ts', import.meta.url), { type: 'module', name: 'magic-wand' });
    worker.onmessage = (e: MessageEvent<WandOut>) => {
      const m = e.data;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.type === 'wand') p.resolve({ data: m.data, bbox: m.bbox, ms: m.ms, where: 'worker' });
      else p.fallback();
    };
    worker.onerror = (e) => {
      console.warn('[wand] worker failed, using the main thread', e.message);
      e.preventDefault?.();
      failAll();
    };
  } catch (err) {
    console.warn('[wand] no worker, using the main thread', err);
    worker = null;
  }
  return worker;
}

function mainThread(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, tolerance: number, contiguous: boolean): WandResult {
  const t0 = performance.now();
  const sel = magicWand(rgba, W, H, x, y, tolerance, contiguous);
  return { data: sel.data, bbox: maskBBox(sel), ms: performance.now() - t0, where: 'main' };
}

function ensureImage(w: Worker, rgba: Uint8ClampedArray, W: number, H: number): number {
  if (sentRef?.deref() === rgba) return sentId;
  sentId = ++imageSeq;
  // structured clone (copy): the mat keeps using its own buffer
  w.postMessage({ type: 'image', imageId: sentId, rgba, W, H } satisfies WandIn);
  const WR = (globalThis as { WeakRef?: new <T extends object>(v: T) => { deref(): T | undefined } }).WeakRef;
  sentRef = WR ? new WR(rgba) : { deref: () => rgba };
  return sentId;
}

/** Sends the picture to the worker ahead of the first click (e.g. when the wand tool is picked). */
export function primeWand(rgba: Uint8ClampedArray, W: number, H: number): void {
  const w = getWorker();
  if (w) ensureImage(w, rgba, W, H);
}

/** Lets the worker drop its copy of the picture (the cutting mat closed). */
export function releaseWand(): void {
  if (worker) worker.postMessage({ type: 'release' } satisfies WandIn);
  sentRef = null;
}

/** Selects pixels similar to the clicked one (see maskOps.magicWand) without blocking the page. */
export function magicWandAsync(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, tolerance: number, contiguous = true): Promise<WandResult> {
  const w = getWorker();
  if (!w) return Promise.resolve(mainThread(rgba, W, H, x, y, tolerance, contiguous));
  const imageId = ensureImage(w, rgba, W, H);
  const id = ++seq;
  return new Promise<WandResult>((resolve) => {
    pending.set(id, { resolve, fallback: () => resolve(mainThread(rgba, W, H, x, y, tolerance, contiguous)) });
    w.postMessage({ type: 'wand', id, imageId, x, y, tolerance, contiguous } satisfies WandIn);
  });
}
