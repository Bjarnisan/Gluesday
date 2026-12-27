/**
 * The slow shapes and pressed glue of hot glue, kept on this computer from one opening to the next, so that a card does not
 * wait for them again (IndexedDB; nothing goes into the card file). Each is found by the same key as in memory (cache.ts),
 * and only by the very build of the program that made it: a changed solver starts afresh. Where there is no database, or no
 * built program (tests, the development server), nothing is kept and nothing changes. Every failure is silent: the shape is
 * then worked out as before.
 */
import type { PressedGroup } from './pressed';
import type { StrokeShape } from './stroke';

export interface Kept { shape?: StrokeShape; pressed?: PressedGroup }
interface Note { t: number; bytes: number }

/** Most bytes kept; the longest unused go first. */
export const KEPT_ROOM = 192 * 1024 * 1024;
const NAME = 'gluesday-hot-glue';

/** The build: the program's own file name carries a mark of its contents (and of the solver worker's name inside it). */
const build = /-[\w-]{8}\.js$/.exec(import.meta.url)?.[0] ?? null;
export const keeps = (): boolean => build !== null && typeof indexedDB !== 'undefined';

/** The bytes of the arrays in a kept thing (what takes the room). */
export function bytesOf(v: unknown, seen = new Set<unknown>()): number {
  if (ArrayBuffer.isView(v)) return seen.has(v.buffer) ? 0 : (seen.add(v.buffer), v.buffer.byteLength);
  if (!v || typeof v !== 'object') return 0;
  let n = 0;
  for (const x of Object.values(v)) n += bytesOf(x, seen);
  return n;
}

/** Which of these must go: other builds' all, then the longest unused beyond the room. */
export function toDrop(notes: readonly (readonly [string, Note])[], mine: string, room = KEPT_ROOM): string[] {
  const out = notes.filter(([k]) => !k.startsWith(mine)).map(([k]) => k);
  let n = 0;
  for (const [k, note] of notes.filter(([k]) => k.startsWith(mine)).sort((a, b) => b[1].t - a[1].t)) if ((n += note.bytes) > room) out.push(k);
  return out;
}

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return (opening ??= (async () => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('data'); req.result.createObjectStore('note'); };
    const d = await done(req);
    // (once a run: what another build made, and what there is no room for, is thrown away)
    const t = d.transaction('note', 'readonly').objectStore('note');
    const [keys, notes] = await Promise.all([done(t.getAllKeys()), done(t.getAll() as IDBRequest<Note[]>)]);
    const drop = toDrop(keys.map((k, i) => [String(k), notes[i]] as const), `${build}|`);
    if (drop.length) {
      const w = d.transaction(['data', 'note'], 'readwrite');
      for (const k of drop) { w.objectStore('data').delete(k); w.objectStore('note').delete(k); }
    }
    return d;
  })().catch(() => null));
}

/** What was kept under this key, if anything (never waits more than two seconds). */
export function keptGet(key: string): Promise<Kept | undefined> {
  const look = (async () => {
    const d = await db();
    if (!d) return undefined;
    const full = `${build}|${key}`;
    const hit = await done(d.transaction('data', 'readonly').objectStore('data').get(full) as IDBRequest<Kept | undefined>);
    if (hit) d.transaction('note', 'readwrite').objectStore('note').put({ t: Date.now(), bytes: bytesOf(hit) } satisfies Note, full);
    return hit;
  })().catch(() => undefined);
  return Promise.race([look, new Promise<undefined>((r) => setTimeout(r, 2000, undefined))]);
}

export function keptPut(key: string, value: Kept): void {
  if (!keeps()) return;
  void (async () => {
    const d = await db();
    if (!d) return;
    const full = `${build}|${key}`, w = d.transaction(['data', 'note'], 'readwrite');
    w.objectStore('data').put(value, full);
    w.objectStore('note').put({ t: Date.now(), bytes: bytesOf(value) } satisfies Note, full);
  })().catch(() => {});
}
