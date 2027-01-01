/** The page's side of adjust.worker.ts: a photo with its colours changed, without the page waiting for it. */
import type { PhotoAdjust } from '../model/types';
import type { AdjustAnswer, AdjustAsk } from './adjust.worker';
import type { ConditionId } from './media';

let worker: Worker | null = null, broken = false, nextId = 1, last: { asset: string; blob: Blob } | null = null;
const waiting = new Map<number, (image: ImageBitmap | null) => void>();

function fail(why: unknown): void {
  console.warn('[photo colours] the worker cannot be used; they are changed on the page', why);
  broken = true;
  worker?.terminate();
  worker = last = null;
  for (const [id, done] of [...waiting]) (waiting.delete(id), done(null));
}

function start(): Worker | null {
  if (worker || broken || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./adjust.worker.ts', import.meta.url), { type: 'module', name: 'photo-colours' });
    worker.onerror = (e) => fail(e.message);
    worker.onmessageerror = () => fail('an answer could not be read');
    worker.onmessage = ({ data }: MessageEvent<AdjustAnswer>) => {
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error !== undefined) console.warn('[photo colours] not off the page', data.error);
      done?.(data.image ?? null);
    };
  } catch (e) {
    fail(e);
  }
  return worker;
}

/** The photo (`blob`: its file) with these changes; null: it has to be made on the page. */
export function adjustedAside(asset: string, blob: Blob, adjust: PhotoAdjust | undefined, condition: ConditionId | null): Promise<ImageBitmap | null> {
  const w = start();
  if (!w) return Promise.resolve(null);
  const id = nextId++, known = last?.asset === asset && last.blob === blob;
  last = { asset, blob };
  return new Promise((done) => {
    waiting.set(id, done);
    w.postMessage({ id, asset, ...(known ? {} : { blob }), adjust, condition } satisfies AdjustAsk);
  });
}
