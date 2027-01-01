/**
 * Memory handed on instead of copied, and let go at once instead of when the collector comes round: with workers beside the page each of them keeps its
 * own rubbish, and a photo of a full card held 200 MB more for it.
 */

/** The memory of a result, to be handed over instead of copied: every piece of it once. */
export function memoryOf(v: unknown): ArrayBuffer[] {
  if (v instanceof ArrayBuffer) return [v];
  if (ArrayBuffer.isView(v)) return [v.buffer as ArrayBuffer];
  return v && typeof v === 'object' ? [...new Set(Object.values(v).flatMap(memoryOf))] : [];
}

/** (not in every browser yet: there it is copied, and left to the collector) */
type Movable = ArrayBuffer & { transfer?(bytes: number): ArrayBuffer };
type List = Float32Array | Uint32Array;
/** The list with room for `length` numbers, in the same memory where that can be; the one given is empty after that. */
export function resized<T extends List>(a: T, length: number): T {
  const Kind = a.constructor as new (b: ArrayBuffer | number) => T, from = a.buffer as Movable;
  if (from.transfer && a.byteLength === from.byteLength) return new Kind(from.transfer(length * a.BYTES_PER_ELEMENT));
  const b = new Kind(length);
  b.set(a.length > length ? (a.subarray(0, length) as T) : a);
  return b;
}
/** Lets go of all the memory in it. Nobody may need any of it any more. */
export function letGo(v: unknown): void {
  // (what was handed on already is gone from here)
  for (const b of memoryOf(v) as Movable[]) if (b.byteLength) b.transfer?.(0);
}
/** The same with lists of its own, to be given away: copied once, not into a message and out of it again. A list that stands in it twice stays one. */
export function ownCopy<T>(v: T, made = new Map<unknown, unknown>()): T {
  if (!v || typeof v !== 'object') return v;
  const had = made.get(v);
  if (had) return had as T;
  const own = ArrayBuffer.isView(v) ? (v as unknown as Float32Array).slice() : Array.isArray(v) ? v.map((q) => ownCopy(q, made)) : Object.fromEntries(Object.entries(v).map(([k, q]) => [k, ownCopy(q, made)]));
  made.set(v, own);
  return own as T;
}
