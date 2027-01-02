/**
 * Pool of piece workers (module Web Workers running build/worker/pieceWorker.ts).
 *
 *  - size min(4, hardwareConcurrency - 1), up to 8 on processors with many cores, spawned lazily (or early with warm()).
 *  - one job per worker at a time; a central queue (so cancelled jobs never start and the load
 *    balances itself). Jobs may be pinned to a worker (phase 2 of a two-phase build needs the cut
 *    the worker kept) and may need resources (pictures, masks) that are sent once per worker and
 *    cached there (LRU); idle workers prefer jobs whose resources they already hold.
 *  - a worker that fails to start, crashes or can't deserialise a message makes its jobs reject
 *    with WorkerUnavailableError: callers then build on the main thread instead.
 */
import { stir } from '../../diag/awake';
import type { FromWorker, ToWorker } from './protocol';

export class WorkerUnavailableError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'WorkerUnavailableError';
  }
}

export class JobCancelledError extends Error {
  constructor() {
    super('job cancelled');
    this.name = 'JobCancelledError';
  }
}

export interface WorkerSlot {
  readonly index: number;
}

export interface JobReply {
  reply: FromWorker;
  slot: WorkerSlot;
  /** Time spent in the worker (ms). */
  ms: number;
}

export interface JobTicket {
  id: number;
  promise: Promise<JobReply>;
  /** Removes the job if it has not started (its promise then rejects with JobCancelledError). */
  cancel(): void;
}

type Installer = { msg: ToWorker; transfer?: Transferable[] };

/** Something a job needs in its worker (a picture, a mask), installed once per worker. */
export interface PoolResource {
  /** From pool.resourceId(object). */
  id: number;
  /** The message that installs it (may be async, e.g. createImageBitmap). */
  install: () => Installer | Promise<Installer>;
}

export interface SubmitOptions {
  transfer?: Transferable[];
  /** Run on this worker (it holds state for the job). */
  pin?: WorkerSlot;
  /** Sent to the worker before the job unless it has them. */
  needs?: PoolResource[];
  /** Higher runs first (previews: 1). */
  priority?: number;
}

interface Job {
  id: number;
  msg: ToWorker;
  transfer: Transferable[];
  pin: Slot | null;
  needs: PoolResource[];
  priority: number;
  seq: number;
  resolve: (r: JobReply) => void;
  reject: (e: Error) => void;
}

interface Slot extends WorkerSlot {
  worker: Worker;
  ready: boolean;
  dead: boolean;
  busy: Job | null;
  /** resource id -> last use tick. */
  res: Map<number, number>;
  /** How many pieces it has made (practice pieces too). */
  made: number;
  startTimer: ReturnType<typeof setTimeout> | 0;
}

const MAX_RESOURCES_PER_WORKER = 8;
const START_TIMEOUT_MS = 45_000;

export interface PoolStats {
  size: number;
  ready: number;
  busy: number;
  queued: number;
  jobs: number;
  workerMs: number;
}

export class PieceWorkerPool {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private nextId = 1;
  private seq = 0;
  private tick = 0;
  private broken: string | null = null;
  private resIds = new WeakMap<object, number>();
  private nextResId = 1;
  private stats = { jobs: 0, workerMs: 0 };

  constructor(
    readonly size: number,
    private readonly spawn: (index: number) => Worker,
  ) {}

  /** False once workers proved unusable (then everything builds on the main thread). */
  get usable(): boolean {
    return this.broken === null;
  }

  get failure(): string | null {
    return this.broken;
  }

  /** Starts all workers now (module loading takes a moment, especially in dev). */
  warm(): void {
    while (this.slots.length < this.size && this.usable) this.addSlot();
  }

  /** Stable id of a resource object (picture, mask) used to cache it in the workers. */
  resourceId(obj: object): number {
    let id = this.resIds.get(obj);
    if (id === undefined) {
      id = this.nextResId++;
      this.resIds.set(obj, id);
    }
    return id;
  }

  getStats(): PoolStats {
    return {
      size: this.size,
      ready: this.slots.filter((s) => s.ready && !s.dead).length,
      busy: this.slots.filter((s) => s.busy).length,
      queued: this.queue.length,
      jobs: this.stats.jobs,
      workerMs: Math.round(this.stats.workerMs),
    };
  }

  submit(make: (id: number) => ToWorker, opts: SubmitOptions = {}): JobTicket {
    const id = this.nextId++;
    this.last = performance.now();
    let resolve!: (r: JobReply) => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<JobReply>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // never leave a rejected promise unhandled if the caller dropped it
    promise.catch(() => {});
    const job: Job = {
      id,
      msg: make(id),
      transfer: opts.transfer ?? [],
      pin: (opts.pin as Slot | undefined) ?? null,
      needs: opts.needs ?? [],
      priority: opts.priority ?? 0,
      seq: this.seq++,
      resolve,
      reject,
    };
    if (!this.usable) reject(new WorkerUnavailableError(this.broken!));
    else if (job.pin && job.pin.dead) reject(new WorkerUnavailableError('worker gone'));
    else {
      this.queue.push(job);
      if (this.slots.length < this.size) this.addSlot();
      this.pump();
    }
    return {
      id,
      promise,
      cancel: () => {
        const i = this.queue.indexOf(job);
        if (i >= 0) {
          this.queue.splice(i, 1);
          job.reject(new JobCancelledError());
        }
      },
    };
  }

  /** Has every worker that is there made so many pieces? (Those that were sent home are not fetched for this.) */
  practised(enough: number): boolean {
    return this.slots.every((s) => s.made >= enough);
  }

  /** A worker that has made fewer than `enough` pieces, while none of them has anything to do (practice.ts). */
  unpractised(enough: number): WorkerSlot | null {
    if (!this.usable || this.queue.length || this.slots.some((s) => s.busy || !s.ready)) return null;
    return this.slots.find((s) => s.made < enough) ?? null;
  }

  /** Fire-and-forget message to a specific worker (e.g. 'drop'). */
  post(slot: WorkerSlot, msg: ToWorker): void {
    const s = slot as Slot;
    if (!s.dead) s.worker.postMessage(msg);
  }

  /** The workers let go of every picture and mask that no running job needs (one needed again is sent again). */
  forgetPictures(): void {
    for (const s of this.slots) {
      if (s.dead) continue;
      const keep = new Set(s.busy?.needs.map((r) => r.id));
      for (const id of [...s.res.keys()]) {
        if (keep.has(id)) continue;
        s.res.delete(id);
        s.worker.postMessage({ type: 'forget', id } satisfies ToWorker);
      }
    }
  }

  /** When it was last asked for something, or had something back. */
  private last = 0;
  /**
   * Sends the workers home when nothing was asked of them for `quietMs`: an idle one keeps what it made its last pieces from, more than 100 MB each on a
   * full card, and nobody has it tidy up. (A photo asks for that before it makes its sheets, which take memory of their own.) The next job fetches them
   * again. Not in the middle of a piece: that is made in two goes, by the same worker.
   */
  goHome(quietMs = 1000): boolean {
    if (!this.slots.length || this.queue.length || this.slots.some((s) => s.busy || !s.ready) || performance.now() - this.last < quietMs) return false;
    for (const s of this.slots.splice(0)) this.kill(s, 'sent home');
    return true;
  }

  dispose(): void {
    for (const s of this.slots) this.kill(s, 'pool disposed');
    this.slots = [];
    for (const j of this.queue.splice(0)) j.reject(new WorkerUnavailableError('pool disposed'));
  }

  // -------------------------------------------------------------------------------------------

  private addSlot(): void {
    const index = this.slots.length;
    let worker: Worker;
    try {
      worker = this.spawn(index);
    } catch (e) {
      this.fail(`cannot start piece worker: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    const slot: Slot = { index, worker, ready: false, dead: false, busy: null, res: new Map(), made: 0, startTimer: 0 };
    slot.startTimer = setTimeout(() => {
      if (!slot.ready) this.fail('piece worker did not start in time');
    }, START_TIMEOUT_MS);
    worker.onmessage = (ev: MessageEvent<FromWorker>) => (stir(), this.onMessage(slot, ev.data));
    worker.onerror = (ev: ErrorEvent) => {
      ev.preventDefault?.();
      const msg = `piece worker error: ${ev.message || 'unknown'}`;
      if (!slot.ready) this.fail(msg);
      else this.crash(slot, msg);
    };
    worker.onmessageerror = () => this.crash(slot, 'piece worker message could not be deserialised');
    this.slots.push(slot);
  }

  private onMessage(slot: Slot, m: FromWorker): void {
    if (m.type === 'ready') {
      slot.ready = true;
      if (slot.startTimer) clearTimeout(slot.startTimer);
      slot.startTimer = 0;
      this.pump();
      return;
    }
    const job = slot.busy;
    if (!job || m.id !== job.id) {
      if (m.type === 'error') console.warn('piece worker:', m.message);
      return;
    }
    slot.busy = null;
    this.last = performance.now();
    if (m.type === 'error') job.reject(new Error(m.message));
    else {
      this.stats.jobs++;
      this.stats.workerMs += m.ms;
      if (m.type === 'piece') slot.made++;
      job.resolve({ reply: m, slot, ms: m.ms });
    }
    this.pump();
  }

  /** Startup failure: workers can't be used at all. */
  private fail(reason: string): void {
    if (this.broken) return;
    this.broken = reason;
    console.warn(`piece workers disabled (${reason}); building on the main thread`);
    for (const s of this.slots) this.kill(s, reason);
    for (const j of this.queue.splice(0)) j.reject(new WorkerUnavailableError(reason));
  }

  /** A running worker died: its job (and jobs pinned to it) fail over; a fresh worker replaces it. */
  private crash(slot: Slot, reason: string): void {
    if (slot.dead) return;
    console.warn(reason);
    this.kill(slot, reason);
    this.queue = this.queue.filter((j) => {
      if (j.pin !== slot) return true;
      j.reject(new WorkerUnavailableError(reason));
      return false;
    });
    const i = this.slots.indexOf(slot);
    if (i >= 0) this.slots.splice(i, 1);
    if (this.queue.length && this.usable) {
      this.addSlot();
      this.pump();
    }
  }

  private kill(slot: Slot, reason: string): void {
    slot.dead = true;
    if (slot.startTimer) clearTimeout(slot.startTimer);
    try {
      slot.worker.terminate();
    } catch {
      /* ignore */
    }
    if (slot.busy) {
      slot.busy.reject(new WorkerUnavailableError(reason));
      slot.busy = null;
    }
  }

  private idle(slot: Slot): boolean {
    return slot.ready && !slot.dead && !slot.busy;
  }

  /** Index of the queued job this idle worker should run next, or -1. */
  private pick(slot: Slot): number {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < this.queue.length; i++) {
      const j = this.queue[i];
      if (j.pin && j.pin !== slot) continue;
      let have = 0;
      for (const r of j.needs) if (slot.res.has(r.id)) have++;
      // another idle worker already holds what this job needs (a decoded picture, a mask): leave
      // the job to it instead of installing everything again here (first look after an edit)
      if (!j.pin && have < j.needs.length && this.slots.some((o) => o !== slot && this.idle(o) && j.needs.every((r) => o.res.has(r.id)))) continue;
      const score = (j.pin ? 1000 : 0) + j.priority * 100 + (j.needs.length && have === j.needs.length ? 10 : 0) - j.seq * 1e-6;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  private pump(): void {
    // repeat while jobs get assigned: a job left to another idle worker that then took something
    // else is picked up by this one in the next round
    for (let assigned = true; assigned; ) {
      assigned = false;
      for (const slot of this.slots) {
        if (!this.idle(slot) || !this.queue.length) continue;
        const i = this.pick(slot);
        if (i < 0) continue;
        assigned = true;
        this.dispatch(slot, this.queue.splice(i, 1)[0]);
      }
    }
  }

  /** Sends `job` to `slot`, installing the resources it lacks first. */
  private dispatch(slot: Slot, job: Job): void {
    slot.busy = job;
    const missing = job.needs.filter((r) => !slot.res.has(r.id));
    for (const r of job.needs) if (slot.res.has(r.id)) slot.res.set(r.id, ++this.tick);
    if (!missing.length) {
      this.send(slot, job);
      return;
    }
    let installers: (Installer | Promise<Installer>)[];
    try {
      installers = missing.map((r) => r.install());
    } catch (e) {
      this.failJob(slot, job, e);
      return;
    }
    const go = (list: Installer[]) => {
      if (slot.dead) {
        for (const it of list) for (const t of it.transfer ?? []) if (typeof ImageBitmap !== 'undefined' && t instanceof ImageBitmap) t.close();
        return;
      }
      try {
        list.forEach((it, k) => {
          slot.worker.postMessage(it.msg, it.transfer ?? []);
          slot.res.set(missing[k].id, ++this.tick);
        });
        this.evict(slot, job);
      } catch (e) {
        // (e.g. DataCloneError) the job fails, the worker must not stay busy with it forever
        this.failJob(slot, job, e);
        return;
      }
      this.send(slot, job);
    };
    if (installers.some((x) => x instanceof Promise)) {
      Promise.all(installers).then(go, (e) => this.failJob(slot, job, e));
    } else go(installers as Installer[]);
  }

  private failJob(slot: Slot, job: Job, e: unknown): void {
    if (slot.busy === job) slot.busy = null;
    job.reject(e instanceof Error ? e : new Error(String(e)));
    this.pump();
  }

  private send(slot: Slot, job: Job): void {
    try {
      slot.worker.postMessage(job.msg, job.transfer);
    } catch (e) {
      // e.g. DataCloneError: not a worker problem, the job itself is bad
      this.failJob(slot, job, e);
    }
  }

  /** Keeps at most MAX_RESOURCES_PER_WORKER resources in a worker (never those `job` needs). */
  private evict(slot: Slot, job: Job): void {
    const keep = new Set(job.needs.map((r) => r.id));
    while (slot.res.size > MAX_RESOURCES_PER_WORKER) {
      let oldest = -1;
      let t = Infinity;
      for (const [id, used] of slot.res) {
        if (!keep.has(id) && used < t) {
          t = used;
          oldest = id;
        }
      }
      if (oldest < 0) return;
      slot.res.delete(oldest);
      slot.worker.postMessage({ type: 'forget', id: oldest } satisfies ToWorker);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Pictures: encoded files of decoded bitmaps
// ---------------------------------------------------------------------------------------------

const imageBlobs = new WeakMap<object, Blob>();

/**
 * Remembers the encoded file a bitmap was decoded from (createImageBitmap(blob)), so workers can
 * decode their own copy the same way. Without it a bitmap copy is sent, which upscales a few texels
 * differently with imageSmoothingQuality 'high' (worker pieces then differ by 1 in a few texels).
 */
export function registerImageBlob(image: object, blob: Blob | undefined | null): void {
  if (blob) imageBlobs.set(image, blob);
}

export function imageBlobOf(image: object): Blob | undefined {
  return imageBlobs.get(image);
}

// ---------------------------------------------------------------------------------------------
// Shared pool
// ---------------------------------------------------------------------------------------------

let shared: PieceWorkerPool | null = null;
/** null = automatic size; 0 = disabled (main thread builds). */
let wanted: number | null = null;

export function defaultPoolSize(hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4): number {
  // (half of a processor with many cores: the browser, the graphics driver and the glue workers need theirs)
  return Math.max(1, Math.min(8, Math.max(Math.min(4, hc - 1), hc >> 1)));
}

export function workersSupported(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
}

/** The shared pool, or null when workers are unsupported / disabled / broken. */
export function getPiecePool(): PieceWorkerPool | null {
  if (wanted === 0 || !workersSupported()) return null;
  if (!shared) {
    shared = new PieceWorkerPool(wanted ?? defaultPoolSize(), (i) => new Worker(new URL('./pieceWorker.ts', import.meta.url), { type: 'module', name: `piece-worker-${i}` }));
  }
  return shared.usable ? shared : null;
}

/** Sets the number of piece workers (0 = build on the main thread; null = automatic). */
export function setPieceWorkers(n: number | null): void {
  if (n === wanted) return;
  wanted = n;
  shared?.dispose();
  shared = null;
}
