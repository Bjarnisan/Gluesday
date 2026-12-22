/**
 * Asks the ink worker to write. Where there are no workers (tests), or the worker fails, the same function runs here.
 */
import { runInk, type InkJob, type InkResult } from './inkRun';

let worker: Worker | null = null;
let broken = false;
let nextId = 0;
const waiting = new Map<number, { resolve: (i: InkResult) => void; reject: (e: Error) => void }>();

function start(): Worker | null {
  if (worker || broken || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./inkWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; ink?: InkResult; error?: string }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ink) w?.resolve(data.ink);
      else w?.reject(new Error(data.error));
    };
    worker.onerror = () => {
      broken = true;
      worker?.terminate();
      worker = null;
      for (const w of waiting.values()) w.reject(new Error('ink worker failed'));
      waiting.clear();
    };
  } catch {
    broken = true;
  }
  return worker;
}

export async function inkOffThread(job: InkJob): Promise<InkResult> {
  const w = start();
  if (!w) return runInk(job);
  const id = ++nextId;
  try {
    return await new Promise<InkResult>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      w.postMessage({ id, job });
    });
  } catch (e) {
    console.warn('ink worker:', e);
    return runInk(job);
  }
}
