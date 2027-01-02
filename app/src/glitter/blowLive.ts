/**
 * Starts a blow and hands out its frames as they are worked out (GLU-157). In a browser the run is in a worker
 * (blow.worker.ts), so the page never waits for it; without workers (tests, Node) it runs here in slices of a few
 * milliseconds. Either way the result is the same bytes: a pure function of the job (sim2/liveRun.ts).
 */
import type { SimOutcome } from './simPort';
import type { LiveFrame, LiveJob } from './sim2/liveRun';
import { laterCode } from '../util/later';

export type { LiveFrame, LiveJob } from './sim2/liveRun';

/** The run, for when there is no worker, or it has failed. */
const onPage = laterCode(() => import('./sim2/liveRun'));

export interface LiveHooks {
  /** The run is set up: how long the breath lasts (ms). */
  onStart?(breathMs: number, setupMs: [number, number]): void;
  onFrame?(frame: LiveFrame): void;
}

export interface LiveHandle {
  result: Promise<SimOutcome[]>;
  /** Nobody watches any more: no more frames, the result as soon as possible. */
  quiet(): void;
}

type Out = { type: 'need'; id: number } | { type: 'start'; id: number; breathMs: number; setupMs: [number, number] } | { type: 'frame'; id: number; frame: LiveFrame } | { type: 'done'; id: number; outcomes: SimOutcome[] } | { type: 'error'; id: number; message: string };

let worker: Worker | null = null;
let broken = false;
let serial = 0;
const waiting = new Map<number, (m: Out | null) => void>();

function theWorker(): Worker | null {
  if (broken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./blow.worker.ts', import.meta.url), { type: 'module', name: 'glitter-blow' });
    worker.onmessage = (e: MessageEvent<Out>) => waiting.get(e.data.id)?.(e.data);
    worker.onerror = () => {
      // the worker cannot be had: every waiting run goes on here on the page, and so do later ones
      broken = true;
      worker?.terminate();
      worker = null;
      for (const f of [...waiting.values()]) f(null);
    };
  } catch {
    broken = true;
    worker = null;
  }
  return worker;
}

/** Loads the worker ahead of the first blow (the glitter tool calls this when it opens). */
export function warmBlowWorker(): void {
  theWorker();
}

let preps = 0;
/**
 * This job will probably be asked for soon: the worker sets it up now (the card's field, the deposits, the tables), so
 * that the run starts at once. Returns a number to give to startBlowLive with the very same job (0: no worker, nothing
 * was done). Only the last job prepared is kept.
 */
export function prepareBlowLive(job: LiveJob): number {
  const w = theWorker();
  if (!w) return 0;
  w.postMessage({ type: 'prepare', prep: ++preps, job });
  return preps;
}

const pause = (): Promise<void> =>
  new Promise((res) => {
    if (typeof MessageChannel !== 'undefined') {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        res();
      };
      ch.port2.postMessage(0);
    } else setTimeout(res, 0);
  });

/** The run on the page itself, at most `sliceMs` at a time. */
async function inline(job: LiveJob, hooks: LiveHooks, isQuiet: () => boolean, sliceMs = 8): Promise<SimOutcome[]> {
  const { LiveRun } = await onPage(), live = new LiveRun(job);
  hooks.onStart?.(live.breathMs, live.setupMs);
  const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
  let t0 = now();
  while (!live.done) {
    const q = isQuiet();
    const f = live.next(q);
    if (f && !q) hooks.onFrame?.(f);
    if (now() - t0 >= sliceMs) {
      await pause();
      t0 = now();
    }
  }
  return live.outcomes();
}

export function startBlowLive(job: LiveJob, hooks: LiveHooks = {}, opts: { quiet?: boolean; inline?: boolean; prep?: number } = {}): LiveHandle {
  let quiet = !!opts.quiet;
  const w = opts.inline ? null : theWorker();
  if (!w) {
    return { result: inline(job, hooks, () => quiet), quiet: () => void (quiet = true) };
  }
  const id = ++serial;
  const result = new Promise<SimOutcome[]>((res, rej) => {
    waiting.set(id, (m) => {
      if (m === null) {
        waiting.delete(id);
        inline(job, {}, () => true).then(res, rej);
      } else if (m.type === 'need') w.postMessage({ type: 'run', id, job });
      else if (m.type === 'start') hooks.onStart?.(m.breathMs, m.setupMs);
      else if (m.type === 'frame') {
        if (!quiet) hooks.onFrame?.(m.frame);
      } else {
        waiting.delete(id);
        if (m.type === 'done') res(m.outcomes);
        else rej(new Error(m.message));
      }
    });
  });
  // (a job that was set up ahead is not sent again: copying its deposits would cost the time that was won)
  w.postMessage(opts.prep ? { type: 'run', id, prep: opts.prep } : { type: 'run', id, job });
  if (quiet) w.postMessage({ type: 'quiet', id });
  return {
    result,
    quiet: () => {
      if (quiet) return;
      quiet = true;
      worker?.postMessage({ type: 'quiet', id });
    },
  };
}
