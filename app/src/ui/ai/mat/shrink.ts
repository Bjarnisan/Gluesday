/**
 * Small copies of a photo, made in a worker. Scaling twelve million pixels down with the best quality holds the page up for a tenth of a
 * second and more, and it came just when the cutting mat opens. If the worker cannot be had, the page does it as before.
 */
interface Ask {
  /** The photo's id: asked for twice in a row it is unpacked once. */
  id: string;
  blob: Blob;
  /** bitmap: the size wanted. webp: the photo's own size as it is known (0: as it turns out). */
  w: number;
  h: number;
}
export type ShrinkJob = { no: number } & Ask & ({ as: 'bitmap' } | { as: 'webp'; maxDim: number });
export type ShrinkAnswer = { no: number; made?: ImageBitmap | Blob; error?: string };

let worker: Worker | null | undefined;
let no = 0;
const waiting = new Map<number, { ok(v: ImageBitmap | Blob): void; no(e: unknown): void }>();

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new Worker(new URL('./shrink.worker.ts', import.meta.url), { type: 'module', name: 'photo-shrink' });
    w.onmessage = (e: MessageEvent<ShrinkAnswer>) => {
      const p = waiting.get(e.data.no);
      waiting.delete(e.data.no);
      if (e.data.made) p?.ok(e.data.made);
      else p?.no(new Error(e.data.error));
    };
    w.onerror = () => {
      worker = null;
      w.terminate();
      for (const p of waiting.values()) p.no(new Error('photo worker failed'));
      waiting.clear();
    };
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

function ask(job: Ask & ({ as: 'bitmap' } | { as: 'webp'; maxDim: number })): Promise<ImageBitmap | Blob> {
  const w = start();
  if (!w) return Promise.reject(new Error('no photo worker'));
  return new Promise((ok, fail) => {
    waiting.set(++no, { ok, no: fail });
    w.postMessage({ ...job, no });
  });
}

/** The photo at w x h; `full` is the same photo, unpacked on the page. */
export async function shrunkBitmap(id: string, blob: Blob | undefined, full: ImageBitmap, w: number, h: number): Promise<ImageBitmap> {
  if (blob) {
    try {
      return (await ask({ as: 'bitmap', id, blob, w, h })) as ImageBitmap;
    } catch {
      /* the page does it */
    }
  }
  return createImageBitmap(full, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
}

/** The photo as a small file, no side longer than maxDim. Rejects without the worker. */
export const shrunkFile = (id: string, blob: Blob, w: number, h: number, maxDim: number): Promise<Blob> => ask({ as: 'webp', id, blob, w, h, maxDim }) as Promise<Blob>;
