/**
 * Something with big grids in it that is seldom looked at again (the heights a mesh was made from, what a map was painted from): once nobody
 * is at work its grids are packed (pack.ts), a little at a time; asked for, it is there again at once, the same to the bit. For as long as
 * anybody has the whole of it, that is the one that is given.
 */
import { IDLE, runInSteps } from '../../util/stepRunner';
import { packWords, unpackWords } from './pack';

/** Arrays shorter than this are left as they are; the longer ones are packed so many words at a time. */
const LEAST = 1024, AT_ONCE = 16384;

type Grid = Float32Array | Uint8Array | Uint8ClampedArray | Uint32Array | Int32Array;
interface Packed { of: new (b: ArrayBuffer) => Grid; bytes: number; parts: Uint32Array[] }
const isGrid = (v: unknown): v is Grid => v instanceof Float32Array || v instanceof Uint8Array || v instanceof Uint8ClampedArray || v instanceof Uint32Array || v instanceof Int32Array;
class Hole { constructor(readonly grid: number) {} }

/** The same value with something else in the place of some parts of it; what nothing changes in stays the very same object. */
function swapped(v: unknown, by: (v: unknown) => unknown, seen: Map<object, unknown>): unknown {
  const now = by(v);
  if (now !== v || typeof v !== 'object' || v === null || ArrayBuffer.isView(v)) return now;
  if (seen.has(v)) return seen.get(v);
  const proto = Object.getPrototypeOf(v) as unknown;
  if (proto !== Object.prototype && proto !== Array.prototype && proto !== null) return v;
  seen.set(v, v);
  let out: Record<string, unknown> | null = null;
  for (const k of Object.keys(v)) {
    const was = (v as Record<string, unknown>)[k], is = swapped(was, by, seen);
    if (is !== was) (out ??= (Array.isArray(v) ? [...v] : { ...v }) as Record<string, unknown>)[k] = is;
  }
  if (out) seen.set(v, out);
  return out ?? v;
}

export class Lean<T extends object> {
  private whole: T | null;
  private seen: WeakRef<T> | null = null;
  private packed: { rest: unknown; grids: Packed[] } | null = null;
  constructor(value: T) { this.whole = value; }

  get value(): T {
    const have = this.whole ?? this.seen?.deref();
    if (have) return have;
    const { rest, grids } = this.packed!, made: Grid[] = [];
    const grid = (i: number): Grid => (made[i] ??= (() => {
      const { of, bytes, parts } = grids[i], words = new Uint32Array(Math.ceil(bytes / 4));
      let at = 0;
      for (const p of parts) { const n = Math.min(AT_ONCE, words.length - at); words.set(unpackWords(p, n), at); at += n; }
      return new of(bytes % 4 ? words.buffer.slice(0, bytes) : words.buffer);
    })());
    const value = swapped(rest, (v) => (v instanceof Hole ? grid(v.grid) : v), new Map()) as T;
    this.seen = new WeakRef(value);
    return value;
  }

  /** Puts the grids away, in small steps. */
  *pack(): Generator<void, void> {
    const value = this.whole;
    if (!value) return;
    const found: Grid[] = [], index = new Map<string, number>(), buffers = new Map<ArrayBufferLike, number>();
    const rest = swapped(value, (v) => {
      if (!isGrid(v) || v.length < LEAST) return v;
      // (one array that is held in two places is packed once, and is one array again)
      let b = buffers.get(v.buffer);
      if (b === undefined) buffers.set(v.buffer, (b = buffers.size));
      const key = `${b}|${v.byteOffset}|${v.length}|${v.constructor.name}`;
      if (!index.has(key)) index.set(key, found.push(v) - 1);
      return new Hole(index.get(key)!);
    }, new Map());
    if (!found.length) return;
    const grids: Packed[] = [];
    for (const g of found) {
      const bytes = g.byteLength, words = bytes % 4 || g.byteOffset % 4 ? new Uint32Array(Math.ceil(bytes / 4)) : new Uint32Array(g.buffer, g.byteOffset, bytes / 4), parts: Uint32Array[] = [];
      if (bytes % 4 || g.byteOffset % 4) new Uint8Array(words.buffer).set(new Uint8Array(g.buffer, g.byteOffset, bytes));
      for (let at = 0; at < words.length; at += AT_ONCE) { parts.push(packWords(words.subarray(at, at + AT_ONCE))); yield; }
      grids.push({ of: g.constructor as Packed['of'], bytes, parts });
    }
    this.packed = { rest, grids };
    this.seen = new WeakRef(value);
    this.whole = null;
  }
}

/** Holds a value so. */
export function lean<T extends object>(value: T): Lean<T> {
  const l = new Lean(value);
  runInSteps(l.pack(), { urgency: IDLE }).done.catch((e: unknown) => console.error('[hot glue] putting grids away', e));
  return l;
}
