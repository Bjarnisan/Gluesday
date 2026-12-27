// Parts of the slow job remembered by ALL that went into them: a piece moved in one place of a card leaves most of a
// press as it was, and those parts are not worked out again. Off unless switched on (worker.ts): the same numbers come
// either way. The page holds what has been remembered and sends it with each job (cache.ts), because a job's worker is
// stopped when the job is, or when the card changes under it.

export type Memo = [key: string, value: unknown];
/** Most bytes remembered; the oldest go first. */
const ROOM = 24 * 1024 * 1024;
const kept = new Map<string, unknown>();
let bytes = 0, on = false, tell: ((m: Memo) => void) | null = null;

/** Rough size of a remembered value (its arrays). */
const size = (v: unknown): number => (ArrayBuffer.isView(v) ? v.byteLength : v && typeof v === 'object' ? Object.values(v).reduce((n: number, x) => n + size(x), 64) : 8);

function keep(key: string, value: unknown): void {
  const was = kept.get(key);
  if (was !== undefined) { bytes -= size(was); kept.delete(key); }
  kept.set(key, value);
  bytes += size(value);
  for (const [k, v] of kept) {
    if (bytes <= ROOM || k === key) break;
    kept.delete(k); bytes -= size(v);
  }
}

/** Switches the remembering on (or off, and forgets); `say` is told each new part as soon as it is made. */
export function memoOn(yes: boolean, say: ((m: Memo) => void) | null = null): void {
  on = yes; tell = say;
  if (!yes) { kept.clear(); bytes = 0; }
}
export const memoTake = (list: readonly Memo[]): void => { for (const [k, v] of list) keep(k, v); };
export const memoAll = (): Memo[] => [...kept];

/** A 128-bit mark of numbers and texts, by their bits. */
export function markNumbers(...parts: (ArrayBufferView | number | string | undefined)[]): string {
  let a = 0x811c9dc5, b = 0x01000193, c = 0x9e3779b9, d = 0x85ebca6b;
  const add = (v: number): void => {
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b ^ ((v << 13) | (v >>> 19)), 0x5bd1e995) + 0x7b7d159c;
    c = Math.imul(c ^ ((v << 23) | (v >>> 9)), 0xcc9e2d51); c ^= c >>> 15;
    d = (Math.imul(d + v, 0x1b873593) ^ (d >>> 13)) | 0;
  };
  const one = new Float64Array(1), two = new Uint32Array(one.buffer);
  for (const p of parts) {
    if (p === undefined) add(1);
    else if (typeof p === 'number') { one[0] = p; add(two[0]); add(two[1]); }
    else if (typeof p === 'string') { add(p.length); for (let i = 0; i < p.length; i++) add(p.charCodeAt(i)); }
    else {
      const n = p.byteLength >> 2, words = p.byteOffset % 4 === 0 ? new Uint32Array(p.buffer, p.byteOffset, n) : new Uint32Array(p.buffer.slice(p.byteOffset, p.byteOffset + n * 4));
      add(p.byteLength);
      for (let i = 0; i < n; i++) add(words[i]);
      if (p.byteLength % 4) for (const x of new Uint8Array(p.buffer, p.byteOffset + n * 4, p.byteLength % 4)) add(x);
    }
  }
  return `${a >>> 0}.${b >>> 0}.${c >>> 0}.${d >>> 0}`;
}

/** `make()`, or what it gave before for the same key. Off: always make(). The caller copies what it means to change. */
export function recall<T>(key: () => string, make: () => T): T {
  if (!on) return make();
  const k = key(), hit = kept.get(k);
  if (hit !== undefined) { kept.delete(k); kept.set(k, hit); return hit as T; }
  const v = make();
  keep(k, v);
  tell?.([k, v]);
  return v;
}
