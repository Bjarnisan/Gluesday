/**
 * Work in steps on the page's thread, without holding up the hand. A job is a generator that `yield`s between blocks of
 * work (per row or block, never per pixel). The runner steps the most urgent job for a few milliseconds, then lets the
 * browser answer input and paint, and goes on. A job made useless by a newer change is dropped before its next step.
 *
 * The result is that of `finish` (util/steps.ts) on the same generator: the steps only say where it may pause. Until a
 * job is done the old picture stays up; never show half of a new one. Saving, photos and files do not wait in line: run
 * their own generator with `finish`, or call `now()` on a job that is under way.
 *
 * Steps do not make work shorter. Leave work out first, then move it to a worker, then use this.
 *
 *   const job = runInSteps(paint(field), { key: `glue:${layer.id}`, urgency: URGENT });
 *   const made = await job.done;      // undefined: dropped (a newer job with the same key, or cancel())
 *
 * The generator must not leave anything half changed that others read: build into its own buffers and hand them over at
 * the end. Dropping runs its `finally` blocks.
 */

/** Smaller runs first. */
export const URGENT = 0;
export const SOON = 1;
export const IDLE = 2;

/** Longest a slice runs before the browser gets its turn (one step longer than this is a step too big). */
export const SLICE_MS = 5;
/**
 * At most so long between two pictures on the screen while jobs wait in line. (A yield lets input in, but Chrome puts work that goes on
 * before painting until nothing has been painted for 100 ms: a long line of slices showed ten pictures a second.)
 */
export const FRAME_MS = 16;
/** A `long` job's slices, while no input waits and none came in the last QUIET_MS. */
export const LONG_SLICE_MS = 12;
export const QUIET_MS = 100;

export interface StepOptions {
  urgency?: number;
  /** A newer job with the same key drops this one. */
  key?: string;
  /** Work no picture waits on but the one it makes (the card built after letting go): slices of up to LONG_SLICE_MS while the page is quiet. */
  long?: boolean;
}

export interface StepJob<T> {
  /** The generator's result, or undefined if the job was dropped. Rejects if the work throws. */
  done: Promise<T | undefined>;
  cancel(): void;
  /** Runs what is left at once and returns the result (undefined if the job was dropped). */
  now(): T | undefined;
}

/** Lets the browser paint / handle input. scheduler.yield > MessageChannel > setTimeout (clamped, throttled in hidden tabs). */
export function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (sched?.yield) return sched.yield();
  if (typeof MessageChannel !== 'undefined') {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        ch.port2.close();
        resolve();
      };
      ch.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A picture that has not come by then is not waited for. */
const NO_PAINT_MS = 120;
/**
 * Until the browser has painted. A page that is not shown paints nothing: there only the yield, and a window put away during the wait must
 * not hold up all the work in line until it is seen again, so the wait has an end.
 */
export async function afterPaint(): Promise<void> {
  if (typeof requestAnimationFrame !== 'undefined' && typeof document !== 'undefined' && !document.hidden)
    await new Promise<void>((done) => {
      const late = setTimeout(done, NO_PAINT_MS);
      requestAnimationFrame(() => (clearTimeout(late), done()));
    });
  await yieldToMain();
}

interface Entry {
  urgency: number;
  key?: string;
  long: boolean;
  steps: Generator<void, unknown>;
  state: 'waiting' | 'stepping' | 'over';
  dropped: boolean;
  value: unknown;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

export class StepRunner {
  private queue: Entry[] = [];
  private turning = false;

  constructor(
    private readonly sliceMs = SLICE_MS,
    private readonly clock: () => number = () => performance.now(),
    private readonly pause: () => Promise<void> = yieldToMain,
    private readonly paint: () => Promise<void> = afterPaint,
    private readonly quiet: () => boolean = pageQuiet,
  ) {}

  get waiting(): number {
    return this.queue.length;
  }

  run<T>(steps: Generator<void, T>, o: StepOptions = {}): StepJob<T> {
    let resolve!: (v: unknown) => void, reject!: (e: unknown) => void;
    const done = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    }) as Promise<T | undefined>;
    const e: Entry = { urgency: o.urgency ?? SOON, key: o.key, long: !!o.long, steps, state: 'waiting', dropped: false, value: undefined, resolve, reject };
    if (o.key !== undefined) for (const old of this.queue.filter((q) => q.key === o.key)) this.drop(old);
    // behind the others of its urgency, before the less urgent ones
    const at = this.queue.findIndex((q) => q.urgency > e.urgency);
    this.queue.splice(at < 0 ? this.queue.length : at, 0, e);
    void this.turn();
    return {
      done,
      cancel: () => this.drop(e),
      now: () => {
        while (e.state === 'waiting') this.step(e);
        return e.value as T | undefined;
      },
    };
  }

  private drop(e: Entry): void {
    if (e.state === 'over') return;
    e.dropped = true;
    // (dropped from inside its own step: it ends when that step returns)
    if (e.state === 'stepping') return;
    try {
      e.steps.return(undefined);
    } catch (err) {
      this.end(e, () => e.reject(err));
      return;
    }
    this.end(e, () => e.resolve(undefined));
  }

  private end(e: Entry, tell: () => void): void {
    e.state = 'over';
    const i = this.queue.indexOf(e);
    if (i >= 0) this.queue.splice(i, 1);
    tell();
  }

  private step(e: Entry): void {
    e.state = 'stepping';
    let r: IteratorResult<void, unknown>;
    try {
      r = e.steps.next();
    } catch (err) {
      this.end(e, () => e.reject(err));
      return;
    }
    e.state = 'waiting';
    if (e.dropped) this.drop(e);
    else if (r.done) {
      e.value = r.value;
      this.end(e, () => e.resolve(r.value));
    }
  }

  private async turn(): Promise<void> {
    if (this.turning) return;
    this.turning = true;
    // (never at once inside the caller's own task: what it does next, e.g. a second job that replaces this one, comes first)
    await this.pause();
    let shown = this.clock();
    while (this.queue.length) {
      const from = this.clock();
      do this.step(this.queue[0]);
      while (this.queue.length && (this.clock() - from < this.sliceMs || (this.queue[0].long && this.clock() - from < LONG_SLICE_MS && this.quiet())));
      if (!this.queue.length) break;
      if (this.clock() - shown < FRAME_MS) await this.pause();
      else await this.paint(), (shown = this.clock());
    }
    this.turning = false;
  }
}

let lastInput = -Infinity, listening = false;
/**
 * No input waits (isInputPending) and none came in the last QUIET_MS. Where the browser cannot say whether input waits: never quiet,
 * every slice SLICE_MS.
 */
function pageQuiet(): boolean {
  const sch = (globalThis.navigator as { scheduling?: { isInputPending?: (o?: { includeContinuous?: boolean }) => boolean } } | undefined)?.scheduling;
  if (!sch?.isInputPending || typeof addEventListener === 'undefined') return false;
  if (!listening) {
    listening = true;
    const seen = () => void (lastInput = performance.now());
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup']) addEventListener(t, seen, { capture: true, passive: true });
    return false;
  }
  return performance.now() - lastInput >= QUIET_MS && !sch.isInputPending({ includeContinuous: true });
}

/** The page's one runner: everything in line with everything else. */
export const stepRunner = new StepRunner();

export const runInSteps = <T>(steps: Generator<void, T>, o?: StepOptions): StepJob<T> => stepRunner.run(steps, o);
