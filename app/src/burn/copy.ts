/** What goes to a worker for a job of fire (burn/work.ts), and what comes back. By itself, as the page needs no more than this to ask. */
/** So much is copied between two pauses, bytes: about a millisecond. */
const COPY_BYTES = 1 << 20;

type Numbers = Float32Array | Uint8Array | Uint8ClampedArray | Int32Array;
const isNumbers = (v: unknown): v is Numbers => ArrayBuffer.isView(v);

/**
 * The same with every array of numbers copied, for a worker to keep (the page goes on using its own), and what to hand over. In steps: the
 * pixels of a large piece are tens of megabytes. Lists of lists (outlines) go as they are.
 */
export function* copySteps<T extends object>(ask: T): Generator<void, { copy: T; hand: ArrayBuffer[] }> {
  const hand: ArrayBuffer[] = [];
  const walk = function* (v: unknown): Generator<void, unknown> {
    if (isNumbers(v)) {
      const to = new (v.constructor as new (n: number) => Numbers)(v.length), some = COPY_BYTES / v.BYTES_PER_ELEMENT;
      for (let i = 0; i < v.length; i += some) {
        to.set(v.subarray(i, i + some), i);
        if (v.length > some) yield;
      }
      hand.push(to.buffer as ArrayBuffer);
      return to;
    }
    if (Array.isArray(v)) {
      if (!isNumbers(v[0]) && !isPlain(v[0])) return v;
      const to: unknown[] = [];
      for (const e of v) to.push(yield* walk(e));
      return to;
    }
    if (!isPlain(v)) return v;
    const to: Record<string, unknown> = {};
    for (const [k, e] of Object.entries(v)) to[k] = yield* walk(e);
    return to;
  };
  return { copy: (yield* walk(ask)) as T, hand };
}
const isPlain = (v: unknown): v is object => !!v && typeof v === 'object' && !Array.isArray(v) && !isNumbers(v);

/** The arrays of numbers in what a worker made: they go back to the page without a copy. */
export function buffersIn(v: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (isNumbers(v)) out.add(v.buffer as ArrayBuffer);
  else if (Array.isArray(v)) {
    if (isNumbers(v[0]) || isPlain(v[0])) for (const e of v) buffersIn(e, out);
  } else if (isPlain(v)) for (const e of Object.values(v)) buffersIn(e, out);
  return out;
}
