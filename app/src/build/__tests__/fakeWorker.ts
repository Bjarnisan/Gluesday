/**
 * Test doubles for build/worker/pool.ts in node:
 *  - InProcessWorker: runs the real piece-worker handler (worker/handler.ts) behind a Worker-like
 *    interface, with structured clone + transfer semantics (buffers detach like in a browser).
 *  - ScriptedWorker: records messages; the test replies by hand.
 */
import { createPieceHandler } from '../worker/handler';
import type { FromWorker, ToWorker } from '../worker/protocol';

type Handler = ((ev: MessageEvent) => void) | null;

const clone = <T>(msg: T, transfer: Transferable[] = []): T => structuredClone(msg, { transfer: transfer as never[] });

abstract class FakeWorkerBase {
  onmessage: Handler = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  abstract postMessage(msg: unknown, transfer?: Transferable[]): void;
  terminate(): void {
    this.terminated = true;
  }
  /** Delivers a message to the pool (async, like a real worker). */
  emit(msg: FromWorker, transfer: Transferable[] = []): void {
    const data = clone(msg, transfer);
    setTimeout(() => {
      if (!this.terminated) this.onmessage?.({ data } as MessageEvent);
    }, 0);
  }
  /** Simulates an uncaught error in the worker. */
  fail(message: string): void {
    this.onerror?.({ message, preventDefault() {} } as unknown as ErrorEvent);
  }
}

export class InProcessWorker extends FakeWorkerBase {
  readonly received: ToWorker[] = [];
  private handle = createPieceHandler((m, t) => this.emit(m, t));
  constructor(ready = true) {
    super();
    if (ready) this.emit({ type: 'ready' });
  }
  postMessage(msg: unknown, transfer: Transferable[] = []): void {
    if (this.terminated) return;
    const m = clone(msg as ToWorker, transfer);
    this.received.push(m);
    setTimeout(() => this.handle(m), 0);
  }
}

export class ScriptedWorker extends FakeWorkerBase {
  readonly received: ToWorker[] = [];
  postMessage(msg: unknown): void {
    if (!this.terminated) this.received.push(msg as ToWorker);
  }
  ready(): void {
    this.emit({ type: 'ready' });
  }
  /** Replies to a job with an empty piece. */
  done(id: number, ms = 1): void {
    this.emit({ type: 'piece', id, piece: null, ms });
  }
  jobs(): number[] {
    return this.received.flatMap((m) => (m.type === 'build' || m.type === 'cut' || m.type === 'raster' ? [m.id] : []));
  }
}

/** Lets pending setTimeout(0) callbacks and promise jobs run. */
export async function settle(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i++) await new Promise((r) => setTimeout(r, 0));
}
