/**
 * The graphics card was restarted (a driver update or crash, sleep): every WebGL context and the WebGPU device are gone.
 * This file knows when that happened and does long jobs over again (NFR-100). Who owns a canvas that stays up brings it back
 * itself (engine/Engine.ts for the card; the others make a new one, ui/useGpuAgain.ts).
 *
 *   watchGpu(canvas)      beside every getContext('webgl2'): a loss of that canvas is noted
 *   releaseGpu(canvas)    a context that is thrown away on purpose (never counts as a loss)
 *   redoIfLost(kind, job) runs a film or picture again, once, if the card was restarted under it
 */

/** Said when a film or picture was interrupted twice. The only words about it the person reads. */
export const LOST_TEXT = {
  film: 'The graphics card was restarted while the film was being made. Try again.',
  picture: 'The graphics card was restarted while the picture was being made. Try again.',
  photo: 'The graphics card was restarted while the photo was being taken. Try again.',
} as const;
export type LostKind = keyof typeof LOST_TEXT;

export class GpuLostError extends Error {
  constructor(readonly kind: LostKind) {
    super(LOST_TEXT[kind]);
    this.name = 'GpuLostError';
  }
}

/** The line a dialog shows: our own sentence as it is, anything else after the dialog's own words. */
export function failText(prefix: string, e: unknown): string {
  if (e instanceof GpuLostError) return e.message;
  return prefix + (e instanceof Error ? e.message : String(e));
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** Ticks on every new canvas and every loss, so "after the job began" has one meaning for both. */
let seq = 0;
const born = new WeakMap<object, number>();
const released = new WeakSet<object>();
const onLoss = new WeakMap<object, Set<() => void>>();
/** The last losses. `canvas` null = the WebGPU device. */
let losses: { at: number; born: number; canvas: object | null }[] = [];
const deviceListeners = new Set<() => void>();

function note(canvas: object | null): void {
  losses.push({ at: ++seq, born: canvas ? born.get(canvas) ?? 0 : Infinity, canvas });
  if (losses.length > 64) losses = losses.slice(-32);
}

/**
 * Notes when this canvas loses its context. `lost` is called then (not for releaseGpu). Returns the way to stop being told.
 * Neither asks for the context back: that is for the owner to decide (preventDefault).
 */
export function watchGpu(canvas: Canvas, lost?: () => void): () => void {
  if (!born.has(canvas)) {
    born.set(canvas, ++seq);
    jobs.forEach((j) => j.made.push(canvas));
    canvas.addEventListener?.('webglcontextlost', () => {
      if (released.has(canvas)) return;
      note(canvas);
      onLoss.get(canvas)?.forEach((f) => f());
    });
  }
  if (!lost) return () => {};
  let set = onLoss.get(canvas);
  if (!set) onLoss.set(canvas, (set = new Set()));
  set.add(lost);
  return () => void set.delete(lost);
}

/** Gives a context up for good (frees the graphics memory at once). */
export function releaseGpu(canvas: Canvas | undefined): void {
  if (!canvas) return;
  const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
  // (dead before it was given up: a loss whose event is still on its way. A job that tidies up after failing must see it.)
  if (!released.has(canvas) && gl?.isContextLost?.() === true) note(canvas);
  released.add(canvas);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
}

/** The WebGPU device went away without having been destroyed (raytrace/tracer.ts). */
export function noteGpuDeviceLost(): void {
  note(null);
  deviceListeners.forEach((f) => f());
}

export function onGpuDeviceLost(f: () => void): () => void {
  deviceListeners.add(f);
  return () => void deviceListeners.delete(f);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Can a context be had right now? */
export function gpuAlive(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const gl = c.getContext('webgl2');
    if (!gl || gl.isContextLost?.()) return false;
    released.add(c);
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Resolves when the graphics card answers again; false if it did not within `waitMs` (or the job was cancelled). */
export async function gpuReady(signal?: AbortSignal, waitMs = 20_000): Promise<boolean> {
  const t0 = Date.now();
  for (;;) {
    if (signal?.aborted) return false;
    if (gpuAlive()) return true;
    if (Date.now() - t0 > waitMs) return false;
    await sleep(500);
  }
}

interface Job {
  mark: number;
  uses: () => readonly (object | null)[];
  /** Watched canvases that appeared while it ran. */
  made: object[];
}
const jobs = new Set<Job>();

/**
 * A loss that spoils this job: of a canvas made since it began, of one it names, or of the WebGPU device. An older canvas
 * of somebody else does not count (the browser drops the oldest context when a page has too many).
 */
function spoilt(job: Job): boolean {
  const mine = job.uses();
  if (losses.some((l) => l.at > job.mark && (l.born > job.mark || mine.includes(l.canvas)))) return true;
  // (the browser says "lost" a moment later than the context knows it: ask the contexts too)
  return [...job.made, ...mine].some((c) => !!c && !released.has(c) && ((c as Canvas).getContext?.('webgl2') as WebGL2RenderingContext | null)?.isContextLost?.() === true);
}

/** For a loop that would otherwise draw hundreds of empty pictures (film/sink.ts): a running job has lost its graphics card. */
export function gpuJobSpoilt(): boolean {
  return [...jobs].some(spoilt);
}

export interface RedoOptions {
  signal?: AbortSignal;
  /** Canvases from before the job that its picture is drawn on. */
  uses?: () => readonly (object | null)[];
  /** Waited for before the second try. */
  before?: () => Promise<unknown>;
  /** For a job that gets over a restart by itself: what it gives is good, only what it throws is asked about. */
  keep?: boolean;
  /** True for what a job throws when it knows that the card was restarted (the loss itself may be told a moment later). */
  said?: (e: unknown) => boolean;
}

/**
 * Runs `job`; if the graphics card was restarted while it ran, whatever it gave or threw is dropped and it runs once more from
 * the start. A second restart: GpuLostError. `job` must be safe to run twice.
 */
export async function redoIfLost<T>(kind: LostKind, job: () => Promise<T>, o: RedoOptions = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    if (attempt > 1) {
      await gpuReady(o.signal);
      await o.before?.();
      if (o.signal?.aborted) throw new DOMException('cancelled', 'AbortError');
    }
    const running: Job = { mark: seq, uses: o.uses ?? (() => []), made: [] };
    jobs.add(running);
    try {
      const got = await job();

      if (o.keep || !spoilt(running)) return got;
    } catch (e) {
      // (begun while the card was still restarting: nothing was lost under it, there was just nothing to draw with)
      const none = losses.length > 0 && typeof WebGL2RenderingContext !== 'undefined' && !gpuAlive();
      if (o.signal?.aborted || !(o.said?.(e) || spoilt(running) || none)) throw e;
    } finally {
      jobs.delete(running);
    }
    if (attempt >= 2) throw new GpuLostError(kind);
  }
}
