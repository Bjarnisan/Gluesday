/**
 * Decoded deposits in memory (docs/GLITTER.md 1.4): an LRU keyed by deposit id, never smaller than the number of
 * visible glitter layers (and at least 8), plus the registry of in-flight decodes.
 *
 * Opening a card and Undo need the decoded deposit before a frame draws, and the blob is async (`Blob.arrayBuffer`).
 * So: `startDecode(id, blob)` (called by `registerAsset` for the glitter mime) decodes in the background; when it
 * finishes it bumps `glitterEpoch()` and calls the change listeners (the Renderer pushes the epoch into its scene key
 * and asks for a frame); `whenGlitterReady()` resolves when no decode is in flight (exports and the headless gates wait
 * on it through `Engine.whenIdle`). A deposit that cannot be decoded is remembered as bad, so nothing retries it.
 *
 * No import of the asset store here (the asset store imports this file).
 */
import { decodeDeposit, type Deposit } from './format';

export const MIN_CACHE_ENTRIES = 8;

export class DepositCache {
  private map = new Map<string, Deposit>();
  private floor = MIN_CACHE_ENTRIES;
  private max = MIN_CACHE_ENTRIES;

  /** The number of entries the cache must hold at least (the visible glitter layers); it never shrinks below 8. */
  setFloor(n: number): void {
    this.floor = Math.max(MIN_CACHE_ENTRIES, Math.floor(n) || 0);
    this.max = Math.max(this.max, this.floor);
    this.trim();
  }
  capacity(): number {
    return this.max;
  }
  size(): number {
    return this.map.size;
  }
  has(id: string): boolean {
    return this.map.has(id);
  }
  /** The decoded deposit, marked as most recently used; undefined when it is not in memory. */
  get(id: string): Deposit | undefined {
    const d = this.map.get(id);
    if (d) {
      this.map.delete(id);
      this.map.set(id, d);
    }
    return d;
  }
  put(id: string, d: Deposit): void {
    this.map.delete(id);
    this.map.set(id, d);
    this.trim();
  }
  clear(): void {
    this.map.clear();
  }
  private trim(): void {
    while (this.map.size > Math.max(this.max, this.floor)) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }
}

/** The one cache of the app. */
export const depositCache = new DepositCache();

// ---------------------------------------------------------------------------
// in-flight decodes, epoch
// ---------------------------------------------------------------------------

let epoch = 0;
const inflight = new Map<string, Promise<Deposit | null>>();
const bad = new Set<string>();
const listeners = new Set<() => void>();

/** Bumped whenever a decode finishes: the Renderer keys its scene cache on it. */
export function glitterEpoch(): number {
  return epoch;
}
export function onGlitterDecoded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
/** The glitter on screen changed without a decode (a blow being shown, glitter/deposit/live.ts): the same redraw. */
export function bumpGlitterEpoch(): void {
  epoch++;
  listeners.forEach((f) => f());
}
/** True when a decode of this deposit failed (the layer draws nothing). */
export function isBadDeposit(id: string): boolean {
  return bad.has(id);
}

function finish(id: string, d: Deposit | null): void {
  inflight.delete(id);
  if (d) depositCache.put(id, d);
  else bad.add(id);
  epoch++;
  listeners.forEach((f) => f());
}

/**
 * Starts decoding a deposit blob unless it is cached, already decoding or known bad. Returns the promise (resolves to
 * null when the bytes are bad). Never rejects.
 */
export function startDecode(id: string, blob: Blob): Promise<Deposit | null> {
  const cached = depositCache.get(id);
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(id);
  if (running) return running;
  if (bad.has(id)) return Promise.resolve(null);
  const p = (async (): Promise<Deposit | null> => {
    try {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const d = decodeDeposit(buf);
      finish(id, d);
      return d;
    } catch {
      finish(id, null);
      return null;
    }
  })();
  inflight.set(id, p);
  return p;
}

/** Resolves when no decode is in flight (at once when there is none). */
export async function whenGlitterReady(): Promise<void> {
  for (let guard = 0; guard < 1000 && inflight.size; guard++) await Promise.all([...inflight.values()]);
}

/** Tests only: forget everything. */
export function resetGlitterRegistry(): void {
  depositCache.clear();
  inflight.clear();
  bad.clear();
  epoch = 0;
}
