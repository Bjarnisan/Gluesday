/**
 * The shapes of hot-glue strokes, kept by what made them (path, width, skill, seed, version: stroke.ts jobKey).
 *
 * LIVE (quick shapes): asked for while drawing the card. A shape that is not there yet is worked out in a worker and the
 * views are told when it has come (onHotGlueReady); until then the caller shows today's simple glue. Where there is no
 * worker (tests, export in Node) it is worked out on the spot.
 *
 * PHOTO (slow shapes): laySlow() works through a card's strokes, one stroke per worker, tells how far it is and can be
 * stopped at once; a stroke that failed or was stopped keeps its quick shape. Finished strokes stay for the next photo.
 */
import { jobKey, solveStrokeQuick, solveStrokeSlow, type StrokeJob, type StrokeShape } from './stroke';

const quick = new Map<string, StrokeShape>(), slow = new Map<string, StrokeShape>();
const asked = new Set<string>(), listeners = new Set<() => void>();
/** Most bytes of height kept per kind; the oldest go first. */
const ROOM = 96 * 1024 * 1024;
let bytesQuick = 0, bytesSlow = 0, gen = 0, nextId = 1, live: Worker | null = null, liveBroken = false;
const waiting = new Map<number, { key: string; done?: (s: StrokeShape | null) => void; tick?: (t: number) => void }>();

/** Shapes asked for and not yet sent to the worker; the newest goes first. */
const queue: { key: string; job: StrokeJob }[] = [], QUEUE = 200;
let busy = false;
function pump(): void {
  const w = live;
  if (busy || !w || !queue.length) return;
  const { key, job } = queue.pop()!, id = nextId++;
  busy = true; waiting.set(id, { key });
  w.postMessage({ id, job, slow: false });
}

/** Called when a shape that was asked for has come (draw again). */
export function onHotGlueReady(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Resolves when every shape asked for has come: a picture drawn without one says so (render/onItsWay.ts). One promise for all who ask. */
let allCome: Promise<void> | null = null;
export function hotSimReady(): Promise<void> {
  return (allCome ??= new Promise((come) => {
    const off = onHotGlueReady(() => {
      if (asked.size) return;
      off();
      allCome = null;
      come();
    });
  }));
}
/** Counts up with every shape that comes: a map made with shapes missing is made again when this has changed. */
export const hotSimGeneration = (): number => gen;

function keep(map: Map<string, StrokeShape>, key: string, s: StrokeShape, isSlow: boolean): void {
  map.set(key, s);
  let bytes = (isSlow ? bytesSlow : bytesQuick) + s.height.byteLength;
  for (const [k, old] of map) {
    if (bytes <= ROOM || k === key) break;
    map.delete(k); bytes -= old.height.byteLength;
  }
  if (isSlow) { bytesSlow = bytes; gen++; } else bytesQuick = bytes;
}

const canWork = (): boolean => typeof Worker !== 'undefined' && !liveBroken;
const newWorker = (name: string): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name });

function liveWorker(): Worker | null {
  if (live || !canWork()) return live;
  try {
    live = newWorker('hot-glue');
    live.onmessage = (e: MessageEvent<{ id: number; shape?: StrokeShape; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id); asked.delete(w.key); busy = false;
      if (e.data.shape) { keep(quick, w.key, e.data.shape, false); gen++; for (const fn of listeners) fn(); }
      pump();
    };
    live.onerror = () => { liveBroken = true; live = null; busy = false; asked.clear(); queue.length = 0; gen++; for (const fn of listeners) fn(); };
  } catch { liveBroken = true; live = null; }
  return live;
}

/**
 * The quick shape of a stroke. Not there yet: with `wait` (or without workers) it is worked out now; otherwise it is asked
 * for and `undefined` comes back.
 */
export function quickShape(job: StrokeJob, wait = false): StrokeShape | undefined {
  const key = jobKey(job), hit = quick.get(key);
  if (hit) return hit;
  const w = wait || syncDepth > 0 ? null : liveWorker();
  if (!w) { const s = solveStrokeQuick(job); keep(quick, key, s, false); return s; }
  if (!asked.has(key)) {
    asked.add(key); queue.push({ key, job });
    // (a stroke that is being dragged asks for a new shape every frame: the oldest that nobody waits for any more are let go)
    while (queue.length > QUEUE) asked.delete(queue.shift()!.key);
    pump();
  }
  return undefined;
}

/** While on (a file is being written), a shape that is not there is worked out on the spot instead of asked for. */
let syncDepth = 0;
export function hotSimSync(on: boolean): void {
  syncDepth = Math.max(0, syncDepth + (on ? 1 : -1));
}
/**
 * Must a map be made again? `madeAt` is the generation it was made in while a shape was still missing (undefined: nothing
 * was). A file never takes such a map: right after a card is opened no shape has come yet, so the generation is the same.
 */
export const hotMapStale = (madeAt: number | undefined): boolean => madeAt !== undefined && (syncDepth > 0 || madeAt !== gen);
/** For the harness and for comparing: with this on, today's hot glue is made everywhere (strokes.ts buildHotLayerMap). */
let off = false;
export const hotSimOff = (): boolean => off;
export function setHotSimOff(on: boolean): void {
  if (off !== on) { off = on; gen++; }
}

/** The best shape there is for a photo: the slow one when laySlow() has made it, else the quick one (worked out now). */
export function photoShape(job: StrokeJob): StrokeShape {
  const key = jobKey(job, 'slow'), hit = slow.get(key);
  if (hit) return hit;
  wanted.set(key, job);
  return quickShape(job, true) as StrokeShape;
}
/** Strokes a photo asked for that are not laid slowly yet (photoShape). */
const wanted = new Map<string, StrokeJob>();
/** Takes that list (and empties it): what laySlow() has to do before the photo is built again. */
export function takeWantedSlow(): StrokeJob[] {
  const out = [...wanted.values()].filter((j) => !slow.has(jobKey(j, 'slow')));
  wanted.clear();
  return out;
}
export const hasSlow = (job: StrokeJob): boolean => slow.has(jobKey(job, 'slow'));

export interface LayProgress { done: number; of: number; text: string }
export interface LayResult { slow: number; quick: number; stopped: boolean }

/** How many strokes are laid at once: two cores are left to the program, and never more than four. */
export function layWorkers(cores: number): number {
  return Math.max(1, Math.min(4, Math.floor(cores) - 2));
}

/**
 * Lays the strokes with the slow solver. `signal` stops it: the workers are ended at once (well within a second) and what
 * is not finished keeps its quick shape. Strokes laid before (same key) are not laid again.
 */
export function laySlow(jobs: readonly StrokeJob[], o: { progress?: (p: LayProgress) => void; signal?: AbortSignal; workers?: number } = {}): Promise<LayResult> {
  const todo: StrokeJob[] = [], seen = new Set<string>();
  for (const j of jobs) { const k = jobKey(j, 'slow'); if (!slow.has(k) && !seen.has(k)) { seen.add(k); todo.push(j); } }
  const of = todo.length;
  let done = 0, failed = 0;
  const say = (): void => o.progress?.({ done, of, text: `Laying the glue, ${Math.min(of, done + 1)} of ${of}` });
  if (!of) return Promise.resolve({ slow: 0, quick: 0, stopped: false });
  if (typeof Worker === 'undefined') {
    // no workers (tests): one after the other, here; the signal is looked at between steps of the solver
    for (const j of todo) {
      if (o.signal?.aborted) return Promise.resolve({ slow: done - failed, quick: of - done + failed, stopped: true });
      say();
      try { keep(slow, jobKey(j, 'slow'), solveStrokeSlow(j, () => { if (o.signal?.aborted) throw new Error('stopped'); }), true); } catch { failed++; }
      done++;
      if (o.signal?.aborted) return Promise.resolve({ slow: done - failed, quick: of - done + failed, stopped: true });
    }
    return Promise.resolve({ slow: done - failed, quick: failed, stopped: false });
  }
  const cores = (globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4;
  const count = Math.min(of, o.workers ?? layWorkers(cores));
  return new Promise<LayResult>((resolve) => {
    const pool: Worker[] = [];
    let next = 0, running = 0, over = false;
    const end = (stopped: boolean): void => {
      if (over) return;
      over = true;
      for (const w of pool) w.terminate();
      gen++; for (const fn of listeners) fn();
      resolve({ slow: done - failed, quick: of - done + failed, stopped });
    };
    o.signal?.addEventListener('abort', () => end(true), { once: true });
    if (o.signal?.aborted) { end(true); return; }
    const feed = (w: Worker): void => {
      if (over) return;
      if (next >= of) { if (!running) end(false); return; }
      const job = todo[next++], id = nextId++;
      running++; say();
      w.onmessage = (e: MessageEvent<{ id: number; shape?: StrokeShape; error?: string; t?: number }>) => {
        if (e.data.id !== id || e.data.t !== undefined) return;
        if (e.data.shape) keep(slow, jobKey(job, 'slow'), e.data.shape, true); else failed++;
        done++; running--; feed(w);
      };
      w.onerror = () => { failed++; done++; running--; feed(w); };
      w.postMessage({ id, job, slow: true });
    };
    for (let i = 0; i < count; i++) { const w = newWorker(`hot-glue-slow-${i}`); pool.push(w); feed(w); }
  });
}

/** For tests: forget everything. */
export function clearHotSim(): void {
  quick.clear(); slow.clear(); asked.clear(); wanted.clear(); queue.length = 0; bytesQuick = bytesSlow = 0; gen++;
}
