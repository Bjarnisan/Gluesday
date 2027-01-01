// The page's side of hotMap.worker.ts. A view asks for the map of a layer (`slot`: whose, `key`: which) and takes it
// when it has come; the picture it has stays meanwhile. The latest ask of a slot wins: an older one still waiting is
// never painted, an older answer is dropped. Steps of one change (the same `family`, a settling) are the exception: the
// one being painted is finished and shown, or the blend would never get a picture out. Without a worker nothing is asked
// and the views paint as they did.
import type { LaidGlue } from '../three/scene3d/glueField';
import type { HandedMap, MapWork } from './strokes';
import type { HotStringPath } from './hotStringMap';
import type { ThreadWork } from './strings/pieces';
import { hotArrived } from './hotSim/cache';

interface Job { slot: string; key: string; family: string; work: MapWork | ThreadWork; done?: (made?: unknown) => void }
let worker: Worker | null = null, broken = false, nextId = 1, running: { id: number; job: Job } | null = null;
/** Waiting to be sent, by slot: views first, then what only makes ready (warm). */
const queue = new Map<string, Job>(), ready: Job[] = [];
/** What each slot last asked for, and what has come for it. */
const wanted = new Map<string, Job>(), come = new Map<string, { job: Job; map: HandedMap | LaidGlue }>();
const failed = new Set<string>(), KEPT = 8;
let waiters: (() => void)[] = [];

/** So much has come that nobody has taken yet: no more is painted until some of it is (a card with sixty lines of glue asks for all at once). */
const full = (): boolean => come.size >= KEPT;

function settleWaiters(): void {
  if (running || (queue.size && !full())) return;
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
      const asked = !job.done && wanted.get(job.slot) === job;
      if (e.data.error !== undefined) {
        console.warn('[hot glue] a map could not be painted off the page', e.data.error);
        failed.add(job.key);
        if (asked) wanted.delete(job.slot);
      } else if (asked && e.data.map) {
        come.delete(job.slot); come.set(job.slot, { job, map: e.data.map });
      }
      job.done?.(e.data.map);
      pump();
      settleWaiters();
      if (asked) hotArrived();
    };
  } catch (e) { fail(e); }
  return worker;
}

function pump(): void {
  if (running || !worker) return;
  const next = (full() ? undefined : queue.values().next().value) ?? ready.shift();
  if (!next) return;
  if (!next.done) queue.delete(next.slot);
  running = { id: nextId++, job: next };
  try { worker.postMessage({ id: running.id, work: next.work }); } catch (e) { fail(e); }
}

/** Is there a worker to paint in? (Started here, so it is warm before it is needed.) */
export const hotMapWorker = (): boolean => !!start();
/** Could this map not be painted in the worker? Then it is painted on the page. */
export const hotMapFailed = (key: string): boolean => failed.has(key);
/** Is a map of this change on its way (or come and not taken)? */
export const hotMapAsked = (slot: string, family: string): boolean => wanted.get(slot)?.family === family;
export function askHotMap(slot: string, key: string, family: string, work: MapWork): void {
  if (!start()) return;
  // (one of this change is being painted: it is finished first; one still waiting is replaced)
  if (hotMapAsked(slot, family) && !queue.has(slot)) return;
  const job = { slot, key, family, work };
  wanted.set(slot, job);
  queue.set(slot, job);
  // (something is asked for and nothing taken: what came first is of a layer that is gone, or of one that asks for it again)
  if (full()) { const old = come.keys().next().value!; come.delete(old); wanted.delete(old); }
  pump();
}
/** The map that has come for this change, once, and what it was made from. */
export function takeHotMap(slot: string, family: string): { key: string; map: HandedMap; work: MapWork } | undefined {
  const got = come.get(slot);
  if (got?.job.family !== family) return undefined;
  come.delete(slot); wanted.delete(slot);
  pump();
  return { key: got.job.key, map: got.map as HandedMap, work: got.job.work as MapWork };
}
/** The same for work that asked for heights (MapWork.field). */
export function takeHotField(slot: string, family: string): { key: string; laid: LaidGlue; work: MapWork } | undefined {
  const got = takeHotMap(slot, family);
  return got && { key: got.key, laid: got.map as unknown as LaidGlue, work: got.work };
}
/** This slot shows something else now: what it waited for is not wanted any more. */
export function dropHotMap(slot: string): void {
  wanted.delete(slot); queue.delete(slot);
  if (come.delete(slot)) pump();
}
/** Paints a map only so that it is there when asked for (a settling about to begin). Resolves when it is painted. */
export function warmHotMap(work: MapWork): Promise<void> {
  if (!start()) return Promise.resolve();
  return new Promise((done) => {
    ready.push({ slot: '', key: '', family: '', work, done: () => done() });
    pump();
  });
}
/** The threads of a piece, drawn out of the melt after everything else that waits (strings/pieces.ts); null in it: it could not be done there. Null: no worker. */
export function hotThreads(work: ThreadWork): Promise<HotStringPath[] | null> | null {
  if (!start()) return null;
  return new Promise((done) => {
    ready.push({ slot: '', key: '', family: '', work, done: (made) => done((made as HotStringPath[] | undefined) ?? null) });
    pump();
  });
}
/** Resolves when nothing a view asked for is still being painted. */
export function hotMapsDone(): Promise<void> {
  return new Promise((done) => { waiters.push(done); settleWaiters(); });
}
