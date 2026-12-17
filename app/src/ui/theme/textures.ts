/**
 * Procedural UI textures (paper overlays, desks, tape crepe, mottling) as cached blob URLs.
 * Generated in a Web Worker (textures.worker.ts, generators in textureGen.ts) so switching the UI
 * theme never blocks the page; falls back to the main thread if workers are unavailable.
 * OWNER: UI theme agent.
 */
import type { DeskTexKind, PaperTexKind, TexRequest, TexResult } from './textureGen';

export type { DeskTexKind, PaperTexKind } from './textureGen';

/** Stable cache key of a request (kept here so the generators stay out of the main bundle). */
function texKey(r: TexRequest): string {
  switch (r.type) {
    case 'paper':
    case 'desk':
      return `${r.type}:${r.kind}`;
    case 'tape':
      return 'tape';
    case 'mottle':
      return `mottle:${r.dark ? 'd' : 'l'}`;
  }
}

// ---------------------------------------------------------------------------
// worker plumbing
// ---------------------------------------------------------------------------
let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (r: TexResult) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module', name: 'ui-textures' });
    worker.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; size?: number; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.blob) p.resolve({ blob: e.data.blob, size: e.data.size ?? 256 });
      else p.reject(new Error(e.data.error ?? 'texture worker failed'));
    };
    worker.onerror = (e) => {
      // a worker that cannot even load: fall back to the main thread for everything
      console.warn('UI texture worker failed, generating on the main thread', e.message);
      worker?.terminate();
      worker = null;
      for (const [, p] of pending) p.reject(new Error('worker failed'));
      pending.clear();
    };
  } catch (e) {
    console.warn('UI texture worker unavailable', e);
    worker = null;
  }
  return worker;
}

async function onMainThread(req: TexRequest): Promise<TexResult> {
  const gen = await import('./textureGen');
  return gen.generateTexture(req);
}

function generate(req: TexRequest): Promise<TexResult> {
  const w = getWorker();
  if (!w) return onMainThread(req);
  return new Promise<TexResult>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ id, req });
  }).catch(() => onMainThread(req));
}

// ---------------------------------------------------------------------------
// cached public API
// ---------------------------------------------------------------------------
const cache = new Map<string, Promise<{ url: string; size: number }>>();

function get(req: TexRequest): Promise<{ url: string; size: number }> {
  const k = texKey(req);
  let p = cache.get(k);
  if (!p) {
    p = generate(req).then((r) => ({ url: URL.createObjectURL(r.blob), size: r.size }));
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return p;
}

export function getPaperTexture(kind: PaperTexKind): Promise<string> {
  return get({ type: 'paper', kind }).then((r) => r.url);
}

export function getDeskTexture(kind: DeskTexKind): Promise<{ url: string; size: number }> {
  return get({ type: 'desk', kind });
}

export function getTapeTexture(): Promise<string> {
  return get({ type: 'tape' }).then((r) => r.url);
}

export function getMottleTexture(dark: boolean): Promise<string> {
  return get({ type: 'mottle', dark }).then((r) => r.url);
}

/** True when the texture is already generated (or being generated). */
export function hasTexture(req: TexRequest): boolean {
  return cache.has(texKey(req));
}
