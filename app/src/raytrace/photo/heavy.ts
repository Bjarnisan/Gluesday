/** Heavy work beside the page: every job in a worker of its own, which ends with it or when the photo is given up. */
import { stir } from '../../diag/awake';
import type { HeavyJob, HeavyJobs } from './heavyRun';
import type { PaperTypeId } from '../../model/types';
import { keepTile, tilesToMake } from '../../three/material/paperTiles';
import { LARGE, pieces, takeApart } from './inParts';

/** Hands a job over; a large scene in parts, so that the page can answer in between (inParts.ts). */
async function send(w: Worker, job: HeavyJob, wanted: () => boolean): Promise<void> {
  if (job.do === 'sheets') {
    const { memory, bytes, job: last } = takeApart(job, 'meshes');
    if (bytes > LARGE) {
      for (const p of pieces(memory)) {
        await breathe();
        if (!wanted()) return;
        w.postMessage(p);
      }
      return w.postMessage(last);
    }
  }
  w.postMessage(job);
}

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
      send(w, job, () => w !== null).catch(here);
    } catch {
      here();
    }
  });
}

/** The structure of the papers in these scenes, made beside the page before the tracer's materials ask for it (half a second each, once a session). */
export async function tilesSoon(papers: Iterable<PaperTypeId>, signal?: AbortSignal): Promise<void> {
  const ids = tilesToMake(papers);
  if (!ids.length) return;
  const got = await heavy('tiles', { ids }, signal);
  got.forEach((t, i) => t && keepTile(ids[i], t));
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
/** After so long the page has its turn, ms. What is in hand then is finished first, 30 ms of it at the most on a slow machine: with 40 here the page was held for up to 80. */
const STRETCH_MS = 16;
/** ... and a frame is waited for when none was drawn for so long, ms. */
const FRAME_MS = 32;
let since = 0, drawn = 0, asked = false;
/**
 * To be called often: lets the page answer, and draw a frame, when it has waited long enough. It is waited for a frame only if the last one is a while
 * ago: waiting for the next one every time left the page idle for a third of the work. (In a hidden tab there are no frames and timers are slow: a
 * message comes round at once.)
 */
export const breathe = (): Promise<void> =>
  new Promise((res) => {
    const now = performance.now();
    if (now - since < STRETCH_MS) return res();
    stir();
    const go = (): void => {
      since = performance.now();
      res();
    };
    if (typeof document === 'undefined' || document.hidden) return message(go);
    // (after a rest nobody knows how long ago the last frame was: as if it were just now)
    if (now - since > 10 * FRAME_MS) drawn = now;
    let done = false;
    const once = (): void => {
      if (!done) message(go);
      done = true;
    };
    const late = now - drawn > FRAME_MS;
    if (!asked || late) {
      asked = true;
      requestAnimationFrame(() => {
        asked = false;
        drawn = performance.now();
        if (late) once();
      });
    }
    if (late) setTimeout(once, 50);
    else once();
  });
