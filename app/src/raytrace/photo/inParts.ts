/**
 * A large job for a worker, sent in parts. What is posted is copied then and there: 280 MB of triangles of a crowded card held the page for a quarter
 * of a second. So its memory goes over in pieces, with a stop between them, and the job itself comes last with a note where each list lies.
 */
const PIECE = 12e6;
/** Below this it is sent as it is: 20 ms at most. */
export const LARGE = 30e6;

const KINDS = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int32Array, Float64Array } as const;
interface Lies { kind: keyof typeof KINDS; of: number; at: number; n: number }
type Apart = { apart: Record<string, unknown> };
export type Part = { memory: [number, ArrayBuffer][] } | Apart;

/** The lists of these things (`list`: the name of the job's field that holds them), by the memory they lie in; and the job with notes in their place. */
export function takeApart<T extends object>(job: T, list: keyof T): { memory: ArrayBuffer[]; bytes: number; job: Apart } {
  const memory = new Map<ArrayBuffer, number>();
  let bytes = 0;
  const things = (job[list] as unknown as object[]).map((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => {
    const kind = ArrayBuffer.isView(v) ? (v.constructor.name as keyof typeof KINDS) : null;
    if (!kind || !(kind in KINDS)) return [k, v];
    const { buffer, byteOffset: at, length: n } = v as Float32Array<ArrayBuffer>;
    let of = memory.get(buffer);
    if (of === undefined) memory.set(buffer, (of = memory.size)), (bytes += buffer.byteLength);
    return [k, { kind, of, at, n } satisfies Lies];
  })));
  return { memory: [...memory.keys()], bytes, job: { apart: { ...job, [list]: things, list } } };
}

/** The pieces to send, about so many bytes each. */
export function* pieces(memory: readonly ArrayBuffer[]): Generator<Part> {
  let piece: [number, ArrayBuffer][] = [], bytes = 0;
  for (const [i, m] of memory.entries()) {
    piece.push([i, m]);
    if ((bytes += m.byteLength) < PIECE) continue;
    yield { memory: piece };
    piece = [];
    bytes = 0;
  }
  if (piece.length) yield { memory: piece };
}

/** On the other side: takes what comes and gives the job when it is whole, else null. */
export function together<T>(): (got: T | Part) => T | null {
  const memory: ArrayBuffer[] = [];
  return (got) => {
    if ('memory' in (got as object)) {
      for (const [i, m] of (got as { memory: [number, ArrayBuffer][] }).memory) memory[i] = m;
      return null;
    }
    if (!('apart' in (got as object))) return got as T;
    const { list, ...job } = (got as Apart).apart as Record<string, unknown> & { list: string };
    job[list] = (job[list] as object[]).map((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => {
      const l = v as Lies | null;
      return [k, l && typeof l === 'object' && 'kind' in l && 'of' in l ? new KINDS[l.kind](memory[l.of], l.at, l.n) : v];
    })));
    return job as T;
  };
}
