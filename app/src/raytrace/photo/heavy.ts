/** Heavy work beside the page: every job in a worker of its own, which ends with it or when the photo is given up. */
import { stir } from '../../diag/awake';
import type { HeavyJob, HeavyJobs } from './heavyRun';

export const givenUp = (): DOMException => new DOMException('Given up', 'AbortError');

/**
 * Runs a job off the main thread. What goes in is copied (the sheets are kept by others), what comes out is handed over. If no worker can
 * start here, the page does it itself: slower to answer, the same result.
 */
export function heavy<K extends keyof HeavyJobs>(what: K, ask: HeavyJobs[K]['ask'], signal?: AbortSignal): Promise<HeavyJobs[K]['get']> {
  type Get = HeavyJobs[K]['get'];
  const job = { do: what, ...ask } as HeavyJob;
  return new Promise<Get>((resolve, reject) => {
    if (signal?.aborted) return reject(givenUp());
    let w: Worker | null = null;
    const stop = (): void => {
      end();
      reject(givenUp());
    };
    const end = (): void => {
      signal?.removeEventListener('abort', stop);
      w?.terminate();
      w = null;
    };
    const here = (): void => {
      end();
      import('./heavyRun').then(({ doHeavy }) => resolve(doHeavy(job) as Get)).catch(reject);
    };
    try {
      w = new Worker(new URL('./heavy.worker.ts', import.meta.url), { type: 'module', name: `photo-${what}` });
      w.onmessage = ({ data }: MessageEvent<{ got?: Get; error?: string }>) => {
        end();
        if (data.got) resolve(data.got);
        else reject(Object.assign(new Error(data.error), { name: 'WorkerError' })); // (not our words: photo/job.ts message)
      };
      w.onerror = here; // (it could not be loaded)
      signal?.addEventListener('abort', stop, { once: true });
      w.postMessage(job);
    } catch {
      here();
    }
  });
}

/** Waits, beside the page, until the graphics card has done what it was told: reading a picture back earlier would hold everything up. */
export async function painted(gl: WebGL2RenderingContext): Promise<void> {
  const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!f) return;
  gl.flush();
  // (not for ever: a lost context never answers, and what reads next says so)
  for (const t = performance.now(); gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t < 20000; ) await new Promise((r) => setTimeout(r, 4));
  gl.deleteSync(f);
}

const message = (then: () => void): void => {
  const c = new MessageChannel();
  c.port1.onmessage = () => {
    c.port1.close();
    then();
  };
  c.port2.postMessage(0);
};
/** Work for at most so long at a stretch, ms. */
const STRETCH_MS = 40;
let since = 0;
/** To be called often: lets the page answer and draw a frame when it has waited long enough. (In a hidden tab there are no frames and
 * timers are slow: a message comes round at once.) */
export const breathe = (): Promise<void> =>
  new Promise((res) => {
    if (performance.now() - since < STRETCH_MS) return res();
    stir();
    const go = (): void => {
      since = performance.now();
      res();
    };
    if (typeof document === 'undefined' || document.hidden) return message(go);
    let done = false;
    const once = (): void => {
      if (!done) message(go);
      done = true;
    };
    requestAnimationFrame(once);
    setTimeout(once, 50);
  });
