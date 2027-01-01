/**
 * The shapes of hot-glue strokes, kept by what made them (path, width, skill, seed, version: stroke.ts jobKey).
 *
 * LIVE (quick shapes): asked for while drawing the card. A shape that is not there yet is worked out in a worker and the
 * views are told when it has come (onHotGlueReady); until then the caller shows today's simple glue. Where there is no
 * worker (tests, export in Node) it is worked out on the spot.
 *
 * PHOTO (slow shapes): laySlow() works through a card's strokes, one stroke per worker, tells how far it is and can be
 * stopped at once; a stroke that failed or was stopped keeps its quick shape. Finished strokes stay for the next photo.
 *
 * SETTLING (GLU-166): every view tells which strokes a layer shows (settleLayer). After QUIET_MS without a change their slow
 * shapes are worked out in workers (up to four, two cores left free), the newest stroke first; a change on the layer (a new stroke, undo)
 * or its deletion (keepSettleLayers) stops the job at once. When a slow shape comes, what the views will need of it is
 * made first, each piece in a task of its own (onSettleWarm); then each view blends its picture of the layer from the one
 * before (end 'from') to the one with the slow shape (end 'to') over SETTLE_MS (hotSettle). A file takes the slow shape at
 * once. Nothing of this is saved in the card; this computer keeps what was made (kept.ts) for the next opening.
 *
 * PRESSED: a layer with pieces lying on its glue tells, with its strokes, one more job (settleLayer press): the pieces
 * pressed onto the strokes' slow shapes (pressed.ts pressGroup). It runs in the same worker when all those slow shapes are
 * there, and settles in like a slow shape; until then the views show today's pressed glue. Its key holds the strokes'
 * keys and the pieces' outlines and heights, so a moved piece is a new job.
 *
 * OVER PIECES (GLU-162): a layer whose glue runs over the edges of pieces takes the same road: its strokes' quick shapes are
 * laid over the pieces in the live worker (quickOver), and its slow ones as that one more job (over.ts overGroup).
 */
import type { PlacedShape } from './apply';
import type { PressPiece } from '../hotPress';
import type { MeetOn } from './meet';
import { bytesOf, keeps, keptGet, keptPut, markOf } from './kept';
import { overGroup, overJob, type OverAsk, type OverJob } from './over';
import { memoAll, memoOn, memoTake, type Memo } from './memo';
import { lean } from './lean';
import { packGroup, unpackGroup, type PackedGroup } from './pack';
import type { PressedGroup } from './pressed';
import { jobKey, solveStrokeQuick, solveStrokeSlow, type StrokeJob, type StrokeShape } from './stroke';

const quick = new Map<string, StrokeShape>(), slow = new Map<string, StrokeShape>();
const asked = new Set<string>(), listeners = new Set<() => void>();
/** Most bytes of height kept per kind; the oldest go first. */
const ROOM = 96 * 1024 * 1024;
let bytesQuick = 0, bytesSlow = 0, gen = 0, nextId = 1, live: Worker | null = null, liveBroken = false;
const waiting = new Map<number, { key: string; done?: (s: StrokeShape | null) => void; tick?: (t: number) => void }>();

/** Shapes asked for and not yet sent to the worker; the newest goes first. */
const queue: { key: string; job?: StrokeJob; over?: OverAsk | OverJob; owner?: string }[] = [], QUEUE = 200;
/** The quick glue over pieces of the last few layers and places (quickOver). */
const overs = new Map<string, Marked>(), OVERS_KEPT = 12;
/** Glue of a whole group as it is kept: its number (PressedGroup.mark), and what gives it whole again. */
interface Marked { mark: number; readonly value: PressedGroup }
let marks = 0;
function keepOver(key: string, g: PressedGroup): void {
  const mark = ++marks, held = lean({ ...g, mark });
  overs.set(key, { mark, get value() { return held.value; } });
  if (overs.size > OVERS_KEPT) overs.delete(overs.keys().next().value!);
}
let busy = false;
function pump(): void {
  const w = live;
  if (busy || !w || !queue.length) return;
  const { key, job, over } = queue.pop()!, id = nextId++;
  busy = true; waiting.set(id, { key });
  w.postMessage(over ? { id, over } : { id, job, slow: false });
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
/** A hand let go of something on a card with hot glue: what was drawn while it held is not to be taken again. */
export const hotLetGo = (): void => { gen++; letGo++; };
/** A map painted off the page has come (hotMapClient.ts): draw again. `layers`: these look different now, though none of them waited for it. */
export const hotArrived = (layers: readonly string[] = []): void => { gen++; hotShaped(layers); for (const fn of listeners) fn(); };
/** These are being drawn another way just now: every other picture that is kept has them as they were. */
export const hotShaped = (layers: readonly string[]): void => { for (const id of layers) turns.set(id, (turns.get(id) ?? 0) + 1); };
/** All hot glue is drawn another way from now on (its program over other things is there). */
export const hotAnew = (): void => { anew++; hotArrived(); };
let letGo = 0, anew = 0;
const turns = new Map<string, number>();
/** What a kept picture of these layers hangs on (render/influence.ts drawnAnew). */
export interface HotState { came: number; letGo: number; anew: number; turns: ReadonlyMap<string, number> }
export const hotState = (layers: readonly string[]): HotState => ({ came: gen, letGo, anew, turns: new Map(layers.map((id) => [id, turns.get(id) ?? 0])) });

function keep(map: Map<string, StrokeShape>, key: string, s: StrokeShape, isSlow: boolean): void {
  map.set(key, s);
  let bytes = (isSlow ? bytesSlow : bytesQuick) + s.height.byteLength;
  // (a slow shape that a layer shows stays: it would fall back to its quick one, and nothing would ask for the slow one again)
  const inUse = isSlow && bytes > ROOM ? shownKeys() : null;
  for (const [k, old] of map) {
    if (bytes <= ROOM || k === key) break;
    if (inUse?.has(k)) continue;
    map.delete(k); bytes -= old.height.byteLength;
    if (isSlow) pressedGroups.delete(k);
  }
  if (isSlow) { bytesSlow = bytes; gen++; } else bytesQuick = bytes;
}

const canWork = (): boolean => typeof Worker !== 'undefined' && !liveBroken;
const newWorker = (name: string): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name });

function liveWorker(): Worker | null {
  if (live || !canWork()) return live;
  try {
    live = newWorker('hot-glue');
    live.onmessage = (e: MessageEvent<{ id: number; shape?: StrokeShape; pressed?: PressedGroup; shapes?: [string, StrokeShape][]; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id); asked.delete(w.key); busy = false;
      if (e.data.pressed) keepOver(w.key, e.data.pressed);
      // (the strokes it was laid from: the same glue once the piece under it is gone)
      for (const [k, s] of e.data.shapes ?? []) if (!quick.has(k)) keep(quick, k, s, false);
      if (e.data.shape) keep(quick, w.key, e.data.shape, false);
      if (e.data.shape || e.data.pressed) { gen++; for (const fn of listeners) fn(); }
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

/** The best shape of a stroke that is there now; nothing is asked for. */
export const knownShape = (job: StrokeJob): StrokeShape | undefined => slow.get(jobKey(job, 'slow')) ?? quick.get(jobKey(job));

/** What each layer's glue over pieces was last seen as, and of which strokes. */
const lastOver = new Map<string, { strokes: string; group: Marked }>();
/**
 * The strokes' quick shapes laid over the pieces under them (over.ts): as quickShape, for the whole layer at once. While a
 * piece is dragged under the glue every place asks anew: `late` is the same strokes' last shape, shown until this one has
 * come, and what still waits for a place the piece has left is dropped. Glue that had settled onto its slow shapes goes on
 * with those (`fine`): moving a piece does not change the bead itself.
 */
export function quickOver(key: string, ask: OverAsk, wait = false, owner = '', strokes = '', fine?: () => OverJob | null): { group: PressedGroup; late?: boolean } | undefined {
  const seen = owner ? lastOver.get(owner) : undefined, last = seen?.strokes !== strokes ? undefined : seen.group.value;
  // (none seen yet, but slow shapes there: glue that had settled on level ground)
  const slowly = owner && (!last || last.part.shape.by === 'slow') ? fine?.() : null;
  const group = overNow(slowly ? `fine|${key}` : key, slowly ?? ask, wait, owner);
  if (group && owner) overSeen(owner, strokes, group);
  return group ? { group } : last && { group: last, late: true };
}
/** This is what a layer shows (`strokes`: of which strokes). */
export function overSeen(owner: string, strokes: string, group: PressedGroup): void {
  // (held as it is kept)
  const kept = [...pressedGroups.values(), ...overs.values()].find((p) => p.mark === group.mark);
  lastOver.delete(owner);
  if (kept) lastOver.set(owner, { strokes, group: kept });
  if (lastOver.size > OVERS_KEPT) lastOver.delete(lastOver.keys().next().value!);
}
function overNow(key: string, ask: OverAsk | OverJob, wait: boolean, owner: string): PressedGroup | undefined {
  const hit = overs.get(key);
  if (hit) return hit.value;
  const w = wait || syncDepth > 0 ? null : liveWorker();
  if (!w) { const g = overGroup('jobs' in ask ? overJob(ask, ask.jobs.map((j) => quickShape(j, true)!)) : ask); keepOver(key, g); return overs.get(key)!.value; }
  if (!asked.has(key)) {
    if (owner) for (let i = queue.length - 1; i >= 0; i--) if (queue[i].owner === owner) asked.delete(queue.splice(i, 1)[0].key);
    asked.add(key); queue.push({ key, over: ask, owner });
    while (queue.length > QUEUE) asked.delete(queue.shift()!.key);
    pump();
  }
  return undefined;
}

/** While on (a file is being written), a shape that is not there is worked out on the spot instead of asked for. */
let syncDepth = 0;
export const hotSimSyncing = (): boolean => syncDepth > 0;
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
/** Which of a photo's strokes are laid slowly, for a key; the others are noted as wanted. */
export const photoShapes = (jobs: readonly StrokeJob[]): string => jobs.map((j) => { const k = jobKey(j, 'slow'); if (slow.has(k)) return 1; wanted.set(k, j); return 0; }).join('');
/** The shapes there are for a photo's strokes, to take along to a worker (photoGlue.worker.ts), and there: taken in. */
export const shapesFor = (jobs: readonly StrokeJob[]): [string, StrokeShape][] => jobs.flatMap((j) => { const k = jobKey(j, 'slow'), s = slow.get(k); if (s) return [[k, s]]; const q = quick.get(jobKey(j)); return q ? [[jobKey(j), q]] : []; });
export const takeShapes = (list: readonly [string, StrokeShape][]): void => { for (const [k, s] of list) keep(k.startsWith('slow') ? slow : quick, k, s, k.startsWith('slow')); };
/** Takes that list (and empties it): what laySlow() has to do before the photo is built again. */
export function takeWantedSlow(): StrokeJob[] {
  const out = [...wanted.values()].filter((j) => !slow.has(jobKey(j, 'slow')));
  wanted.clear();
  return out;
}
export const hasSlow = (job: StrokeJob): boolean => slow.has(jobKey(job, 'slow'));
/** The slow shape of a stroke, if it is there (nothing is asked for). */
export const slowShape = (job: StrokeJob): StrokeShape | undefined => slow.get(jobKey(job, 'slow'));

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

/** What is kept just now, in bytes (tests, measuring): the strokes' shapes, and the pressed glue of so many places. */
export const hotSimKept = (): { shapes: number; pressed: number; places: number } => {
  const seen = new Set<unknown>(), pressed = [...pressedGroups.values()].reduce((n, g) => n + bytesOf(g.packed, seen), 0);
  return { pressed, places: pressedGroups.size, shapes: [...quick.values(), ...slow.values()].reduce((n, s) => n + bytesOf(s, seen), 0) };
};
/** For tests: forget everything. */
export function clearHotSim(): void {
  memoOn(false);
  quick.clear(); slow.clear(); overs.clear(); lastOver.clear(); pressedGroups.clear(); asked.clear(); wanted.clear(); queue.length = 0; bytesQuick = bytesSlow = 0; gen++;
  stopSettle(() => true); shown.clear(); jobs.clear(); failed.clear(); came.clear();
}

// ------------------------------------------------------------------------------------------------ settling (GLU-166)
/** Quiet (ms) after the last change before a slow job starts, and how long a slow shape takes to settle in. */
export const QUIET_MS = 500, SETTLE_MS = 400;
/** Steps of the blend (a map is made again at each). */
const STEPS = 12;
/** What each layer shows (its strokes' slow keys); every stroke ever shown, with when it was first (newest first). */
const shown = new Map<string, string[]>(), jobs = new Map<string, { job: StrokeJob; seq: number }>();
/** Slow shapes that failed (they keep the quick one), and when each slow shape began to settle (Infinity: not yet). */
const failed = new Set<string>(), came = new Map<string, number>();
let seq = 0, quietTimer: ReturnType<typeof setTimeout> | null = null, tickTimer: ReturnType<typeof setTimeout> | null = null;
/** The slow jobs under way, by their keys: strokes and presses are pure, so several run at once (settleWorkers). */
const runs = new Map<string, { owner: string; w: Worker | null; id: number }>();
/** As many as for a photo: two cores are left to the program, and never more than four. */
const settleWorkers = (): number => layWorkers((globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4);

/** What pressGroup is given (pressed.ts), as it goes to the worker. */
export interface PressJob { parts: PlacedShape[]; pieces: PressPiece[]; ox: number; oy: number; wMm: number; hMm: number; skill: number; seed: number; join: boolean; paper?: MeetOn }
/** The press of a layer: its key, the slow keys of the strokes it needs, and how its job is made once they are there. */
export interface PressAsk { key: string; make: () => PressJob | OverJob | null }
const pressAsks = new Map<string, { strokes: string[]; make: () => PressJob | OverJob | null }>(), pressedGroups = new Map<string, Packed>(), PRESSED_KEPT = 12;
/** Pressed glue as it is kept: packed (pack.ts), and whole for as long as anybody has it. */
class Packed implements Marked {
  private whole: WeakRef<PressedGroup> | null = null;
  readonly packed: PackedGroup;
  constructor(readonly mark: number, g: PressedGroup) { this.packed = packGroup(g); }
  get value(): PressedGroup {
    let g = this.whole?.deref();
    if (!g) (g = { ...unpackGroup(this.packed), mark: this.mark }), (this.whole = new WeakRef(g));
    return g;
  }
}
/** Every key a layer shows now. */
const shownKeys = (): Set<string> => new Set([...shown.values()].flat());
/**
 * Keeps the pressed glue of a place: of all that a layer shows, and of the PRESSED_KEPT places left last. What goes, goes with its slow
 * shape: that one alone says "here" (hotSettleKey, startSettle) for glue that is gone, and the layer would show its quick press for good.
 */
function keepPressed(key: string, g: PressedGroup): void {
  pressedGroups.set(key, new Packed(++marks, g));
  if (pressedGroups.size <= PRESSED_KEPT) return;
  const inUse = shownKeys(), left = [...pressedGroups.keys()].filter((k) => k !== key && !inUse.has(k));
  for (const k of left.slice(0, Math.max(0, left.length - PRESSED_KEPT))) {
    pressedGroups.delete(k);
    slow.delete(k); came.delete(k);
  }
}
/** The pressed glue of a layer once it has come; end as liveShape: 'from' only once it has settled. */
export function pressedLive(key: string, end: 'from' | 'to' = 'to', owner?: string): PressedGroup | undefined {
  const g = pressedGroups.get(key);
  if (g && slow.has(key)) return end === 'to' || settled(key) >= 1 ? g.value : undefined;
  // A file (hotSimSync) is drawn at its own size, and the pieces' outlines come out of that size with other points: its
  // key can differ from the one the view asked with. Nothing is worked out for a file, so it takes what the layer shows.
  if (syncDepth > 0 && owner) {
    const keys = shown.get(owner), last = keys?.[keys.length - 1], of = last === undefined ? undefined : pressedGroups.get(last);
    if (of && slow.has(last!)) return of.value;
  }
  return undefined;
}

/** 0 (the quick shape) .. 1 (the slow one) of a stroke whose slow shape has come; in STEPS steps. */
function settled(key: string): number {
  const t0 = came.get(key);
  if (t0 === undefined || syncDepth > 0) return 1;
  if (t0 === Infinity) return 0;
  const t = Math.min(1, Math.max(0, (performance.now() - t0) / SETTLE_MS));
  return Math.round(t * STEPS) / STEPS;
}

/** While a blend is under way the views are told to draw again, once a step. */
function ticking(): void {
  if (tickTimer || typeof setTimeout === 'undefined') return;
  const tick = (): void => {
    tickTimer = null;
    let more = false;
    for (const [k, t0] of came) if (performance.now() - t0 >= SETTLE_MS) came.delete(k); else if (t0 < Infinity) more = true;
    gen++;
    for (const fn of listeners) fn();
    if (more) tickTimer = setTimeout(tick, SETTLE_MS / STEPS);
  };
  tickTimer = setTimeout(tick, SETTLE_MS / STEPS);
}

/**
 * The shape the views show (standard and 3D paper), as quickShape (`wait` the same) until the slow one has come. `end`:
 * 'to' takes a slow shape as soon as it is there, 'from' only once it has settled (the picture a blend starts from).
 */
export function liveShape(job: StrokeJob, wait = false, end: 'from' | 'to' = 'to'): StrokeShape | undefined {
  const key = jobKey(job, 'slow'), s = slow.get(key);
  return s && (end === 'to' || settled(key) >= 1) ? s : quickShape(job, wait);
}

/** How far a layer has settled from its 'from' picture to its 'to' one: 0 .. 1, in steps (1: nothing settling). */
export function hotSettle(owner: string): number {
  let t = 1;
  for (const k of shown.get(owner) ?? []) if (slow.has(k)) t = Math.min(t, settled(k));
  return t;
}

/** Changes whenever what a layer shows of its slow shapes does (a key for the views' caches); not while one is made ready. */
export function hotSettleKey(owner: string): string {
  return (shown.get(owner) ?? []).map((k) => (slow.has(k) && settled(k) > 0 ? settled(k) : '')).join();
}

/** Has any view told which strokes this layer shows (settleLayer)? */
export const hotShows = (owner: string): boolean => !!shown.get(owner)?.length;

/** What a view needs of a slow shape that has come, made before the shape settles: (key of the slow shape). */
const warmers = new Set<(key: string) => void | Promise<void>>();
export function onSettleWarm(fn: (key: string) => void | Promise<void>): () => void {
  warmers.add(fn);
  return () => void warmers.delete(fn);
}
/** A slow shape has come: each warmer gets a task of its own (no frame waits for all of them), then it settles. */
function warm(key: string): void {
  const todo = [...warmers];
  came.set(key, Infinity);
  const next = (): void => {
    if (!slow.has(key)) return void came.delete(key);
    const fn = todo.shift();
    if (fn) {
      let off: void | Promise<void> = undefined;
      try { off = fn(key); } catch (e) { console.error('[hot glue] getting ready to settle', e); }
      // (one that works off the page is waited for: the blend starts when both its pictures are there)
      if (off) void off.then(() => setTimeout(next, 0));
      else setTimeout(next, 0);
      return;
    }
    came.set(key, performance.now());
    gen++;
    for (const l of listeners) l();
    ticking();
  };
  setTimeout(next, 0);
}

/**
 * The strokes a layer shows now (strokes.ts buildHotLayerMap, for every view). A changed list (a new stroke, an edit, undo)
 * stops the slow job running for that layer and starts the quiet again. While a file is made (hotSimSync) nothing is told.
 */
export function settleLayer(owner: string, list: readonly StrokeJob[], press?: PressAsk): void {
  // (a file, and the History preview of an older card, are not what is on the screen)
  if (!canWork() || syncDepth > 0) return;
  const strokes = list.map((j) => jobKey(j, 'slow')), keys = press ? [...strokes, press.key] : strokes, was = shown.get(owner);
  if (was && was.length === keys.length && was.every((k, i) => k === keys[i])) return;
  shown.set(owner, keys);
  // (the place left last goes last: a piece is most often put back from there)
  for (const k of was ?? []) { const g = pressedGroups.get(k); if (g) { pressedGroups.delete(k); pressedGroups.set(k, g); } }
  list.forEach((job, i) => { if (!jobs.has(keys[i])) jobs.set(keys[i], { job, seq: ++seq }); });
  if (press) {
    pressAsks.set(press.key, { strokes, make: press.make });
    if (pressAsks.size > 64) { const live = new Set([...shown.values()].flat()); for (const k of pressAsks.keys()) if (!live.has(k)) pressAsks.delete(k); }
  }
  // (a stroke being drawn is a new job in every frame: the ones no layer shows any more are let go)
  if (jobs.size > 256) { const live = new Set([...shown.values()].flat()); for (const k of jobs.keys()) if (!live.has(k)) jobs.delete(k); }
  stopSettle((o) => o === owner);
  if (quietTimer) clearTimeout(quietTimer);
  quietTimer = setTimeout(() => { quietTimer = null; nextSettle(); }, QUIET_MS);
}

/** Whose glue it is: a layer's, or that layer's in a picture of its own with other things round it (`whose`: the pop-up card's wall). */
export const hotOwner = (layerId: string, whose = ''): string => (whose ? `${layerId}~${whose}` : layerId);
/** The layers still on the card (Engine.setProject): the others are forgotten, and a job of theirs is stopped. */
export function keepSettleLayers(ids: ReadonlySet<string>): void {
  // (a picture of its own says itself when it is put away: forgetSettle)
  forgetSettle((owner) => !owner.includes('~') && !ids.has(owner));
}
/** These show nothing any more. */
export function forgetSettle(of: (owner: string) => boolean): void {
  let gone = false;
  for (const owner of shown.keys()) if (of(owner)) { shown.delete(owner); gone = true; }
  if (stopSettle((o) => !shown.has(o)) && !quietTimer) nextSettle();
  // (a file waiting for the slow shape of a layer that is gone waits no more: hotSlowReady)
  if (gone) for (const fn of listeners) fn();
}

/** Resolves when no stroke a layer shows waits for its slow shape any more: a file waits for it (render/onItsWay.ts). */
let allSettled: Promise<void> | null = null;
export function hotSlowReady(): Promise<void> {
  return (allSettled ??= new Promise((come) => {
    const off = onHotGlueReady(() => {
      if (slowShapePending(shown.keys())) return;
      off();
      allSettled = null;
      come();
    });
  }));
}

/** Is a slow shape still on its way for any of these layers (render/onItsWay.ts)? Failed ones are not. */
export function slowShapePending(owners: Iterable<string>): boolean {
  if (!canWork()) return false;
  // (one that has come but is still settling in is on its way too: a file made in those 0.4 s would hold half of it, or,
  // in a view that keeps what it made by hotSettleKey, none of it)
  for (const o of owners) for (const k of shown.get(o) ?? []) if ((!slow.has(k) && !failed.has(k)) || came.has(k)) return true;
  return false;
}

/** Stops the jobs of the layers meant; true if any was running. */
function stopSettle(of: (owner: string) => boolean): boolean {
  let any = false;
  for (const [key, r] of runs) if (of(r.owner)) { r.w?.terminate(); runs.delete(key); any = true; }
  return any;
}

/** Jobs go to workers until enough run or nothing waits. */
function nextSettle(): void {
  while (!quietTimer && !liveBroken && runs.size < settleWorkers() && startSettle());
}

/** The newest stroke a layer shows that has no slow shape yet goes to a worker; false when there is nothing to give one. */
function startSettle(): boolean {
  let best: { key: string; owner: string; job: StrokeJob; seq: number } | null = null;
  for (const [owner, keys] of shown)
    for (const key of keys) {
      const j = jobs.get(key);
      if (j && !slow.has(key) && !failed.has(key) && !runs.has(key) && (!best || j.seq > best.seq)) best = { key, owner, job: j.job, seq: j.seq };
    }
  // (no stroke waits: a press whose strokes all have their slow shape; one whose stroke failed keeps today's glue)
  let press: { key: string; owner: string; job: PressJob | OverJob } | null = null;
  if (!best)
    for (const [owner, keys] of shown) {
      const key = keys[keys.length - 1], ask = key === undefined ? undefined : pressAsks.get(key);
      if (press || !ask || slow.has(key) || failed.has(key) || runs.has(key)) continue;
      if (ask.strokes.some((k) => failed.has(k))) { failed.add(key); for (const fn of listeners) fn(); continue; }
      if (!ask.strokes.every((k) => slow.has(k))) continue;
      const job = ask.make();
      if (job) press = { key, owner, job }; else { failed.add(key); for (const fn of listeners) fn(); }
    }
  if (!best && !press) return false;
  const what = best ?? press!;
  const me = { owner: what.owner, w: null as Worker | null, id: nextId++ };
  runs.set(what.key, me);
  const mine = (): boolean => runs.get(what.key) === me;
  const done = (shape?: StrokeShape, pressed?: PressedGroup): void => {
    if (!mine()) return;
    me.w?.terminate();
    runs.delete(what.key);
    if (pressed) {
      keepPressed(what.key, pressed);
      // (only that it is there: its heights are in what is kept)
      shape = { ...pressed.part.shape, height: new Float32Array(0), strands: [], bubbles: [] };
    }
    if (shape) { keep(slow, what.key, shape, true); warm(what.key); } else failed.add(what.key);
    for (const fn of listeners) fn();
    nextSettle();
  };
  let mark = '';
  const work = (): void => {
    let w: Worker;
    try { w = newWorker('hot-glue-settle'); } catch { runs.delete(what.key); liveBroken = true; for (const fn of listeners) fn(); return; }
    me.w = w;
    w.onmessage = (e: MessageEvent<{ id: number; shape?: StrokeShape; pressed?: PressedGroup; error?: string; t?: number; part?: Memo }>) => {
      if (e.data.part) return void memoTake([e.data.part]);
      if (e.data.id !== me.id || e.data.t !== undefined) return;
      if (mine() && mark && (e.data.shape || e.data.pressed)) keptPut(mark,e.data.pressed ? { pressed: e.data.pressed } : { shape: e.data.shape });
      done(e.data.shape, e.data.pressed);
    };
    w.onerror = () => done();
    w.postMessage(best ? { id: me.id, job: best.job, slow: true } : { id: me.id, press: press!.job, memo: memoAll() });
  };
  // (made before on this computer: taken as it was, kept.ts; found by all the worker would be given)
  if (!keeps()) work();
  else void markOf(best ? best.job : press!.job).then((m) => keptGet((mark = m))).catch(() => undefined).then((hit) => {
    if (!mine()) return;
    if (hit) done(hit.shape, hit.pressed); else work();
  });
  return true;
}
