// The page's side of hotMap.worker.ts. A view asks for the map of a layer (`slot`: whose, `key`: which) and takes it
// when it has come; the picture it has stays meanwhile. The latest ask of a slot wins: an older one still waiting is
// never painted, an older answer is dropped. Without a worker nothing is asked and the views paint as they did.
import type { HandedMap, MapWork } from './strokes';
import { hotArrived } from './hotSim/cache';

interface Job { slot: string; key: string; work: MapWork; done?: () => void }
let worker: Worker | null = null, broken = false, nextId = 1, running: { id: number; job: Job } | null = null;
/** Waiting to be sent, by slot: views first, then what only makes ready (warm). */
const queue = new Map<string, Job>(), ready: Job[] = [];
/** What each slot last asked for, and what has come for it. */
const wanted = new Map<string, string>(), come = new Map<string, { key: string; map: HandedMap }>();
const failed = new Set<string>(), KEPT = 8;
let waiters: (() => void)[] = [];

function settleWaiters(): void {
  if (running || queue.size) return;
  const w = waiters;
  waiters = [];
  for (const f of w) f();
}

function fail(why: unknown): void {
  console.warn('[hot glue] the map worker cannot be used; maps are painted on the page', why);
  broken = true;
  worker?.terminate();
  worker = null;
  running?.job.done?.();
  running = null;
  for (const j of ready.splice(0)) j.done?.();
  queue.clear(); wanted.clear(); come.clear();
  settleWaiters();
  hotArrived();
}

function start(): Worker | null {
  if (worker || broken || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./hotMap.worker.ts', import.meta.url), { type: 'module', name: 'hot-glue-map' });
    worker.onerror = (e) => fail(e.message);
    worker.onmessageerror = () => fail('an answer could not be read');
    worker.onmessage = (e: MessageEvent<{ id: number; map?: HandedMap | null; error?: string }>) => {
      if (!running || running.id !== e.data.id) return;
      const { job } = running;
      running = null;
      const asked = !job.done && wanted.get(job.slot) === job.key;
      if (e.data.error !== undefined) {
        console.warn('[hot glue] a map could not be painted off the page', e.data.error);
        failed.add(job.key);
      } else if (asked && e.data.map) {
        come.delete(job.slot); come.set(job.slot, { key: job.key, map: e.data.map });
        if (come.size > KEPT) come.delete(come.keys().next().value!);
      }
      job.done?.();
      pump();
      settleWaiters();
      if (asked) hotArrived();
    };
  } catch (e) { fail(e); }
  return worker;
}

function pump(): void {
  if (running || !worker) return;
  const next = queue.values().next().value ?? ready.shift();
  if (!next) return;
  if (!next.done) queue.delete(next.slot);
  running = { id: nextId++, job: next };
  try { worker.postMessage({ id: running.id, work: next.work }); } catch (e) { fail(e); }
}

/** Is there a worker to paint in? (Started here, so it is warm before it is needed.) */
export const hotMapWorker = (): boolean => !!start();
/** Could this map not be painted in the worker? Then it is painted on the page. */
export const hotMapFailed = (key: string): boolean => failed.has(key);
/** Asked for and not come yet? (Or come and not taken.) */
export const hotMapAsked = (slot: string, key: string): boolean => wanted.get(slot) === key;
export function askHotMap(slot: string, key: string, work: MapWork): void {
  if (!start()) return;
  wanted.set(slot, key);
  queue.set(slot, { slot, key, work });
  pump();
}
/** The map that has come for this ask, once. */
export function takeHotMap(slot: string, key: string): HandedMap | undefined {
  const got = come.get(slot);
  if (got?.key !== key) return undefined;
  come.delete(slot); wanted.delete(slot);
  return got.map;
}
/** This slot shows something else now: what it waited for is not wanted any more. */
export function dropHotMap(slot: string): void {
  wanted.delete(slot); queue.delete(slot); come.delete(slot);
}
/** Paints a map only so that it is there when asked for (a settling about to begin). Resolves when it is painted. */
export function warmHotMap(work: MapWork): Promise<void> {
  if (!start()) return Promise.resolve();
  return new Promise((done) => {
    ready.push({ slot: '', key: '', work, done });
    pump();
  });
}
/** Resolves when nothing a view asked for is still being painted. */
export function hotMapsDone(): Promise<void> {
  return new Promise((done) => { waiters.push(done); settleWaiters(); });
}
