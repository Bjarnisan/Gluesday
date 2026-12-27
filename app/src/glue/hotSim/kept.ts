/**
 * The slow shapes and pressed glue of hot glue, kept on this computer from one opening to the next, so that a card does not
 * wait for them again (IndexedDB; nothing goes into the card file). What is kept is found by a SHA-256 of the whole job the
 * worker is given (markOf: every point, number and array byte, not the short key used in memory), and only by the very
 * build of the program that made it: a changed solver starts afresh. Each entry carries the SHA-256 of what it holds; one
 * that no longer fits it is thrown away. Where there is no database, or no built program (tests, the development server),
 * nothing is kept and nothing changes. Every failure is silent: the shape is then worked out as before.
 */
import type { PressedGroup } from './pressed';
import type { StrokeShape } from './stroke';

export interface Kept { shape?: StrokeShape; pressed?: PressedGroup }
/** A kept thing as it lies in the database: `mark` is markOf(v) as it was when put. */
export interface Entry { v: Kept; mark: string }
interface Note { t: number; bytes: number }

/** Most bytes kept; the longest unused go first. */
export const KEPT_ROOM = 192 * 1024 * 1024;
const NAME = 'gluesday-hot-glue';

/** The build: the program's own file name carries a mark of its contents (and of the solver worker's name inside it). */
const build = /-[\w-]{8}\.js$/.exec(import.meta.url)?.[0] ?? null;
export const keeps = (): boolean => build !== null && typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;

/** SHA-256 of everything in a value: its names, its numbers and the bytes of its arrays. */
export async function markOf(value: unknown): Promise<string> {
  const parts: Uint8Array[] = [], enc = new TextEncoder();
  let words = '';
  const flush = (): void => { if (words) { parts.push(enc.encode(words)); words = ''; } };
  const walk = (x: unknown): void => {
    if (ArrayBuffer.isView(x)) {
      words += `<${x.constructor.name}:${x.byteLength}>`;
      flush();
      parts.push(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
    } else if (x === null || typeof x !== 'object') {
      words += typeof x === 'string' ? `s${x.length}:${x}` : `${Object.is(x, -0) ? '-0' : String(x)};`;
    } else if (Array.isArray(x) || x instanceof Map || x instanceof Set) {
      words += '[';
      for (const y of x) walk(y);
      words += ']';
    } else {
      words += '{';
      for (const k of Object.keys(x).sort()) { walk(k); walk((x as Record<string, unknown>)[k]); }
      words += '}';
    }
  };
  walk(value);
  flush();
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What an entry holds, if it is still what was put (undefined: damaged, or of a form no longer known). */
export async function sound(e: Entry | undefined): Promise<Kept | undefined> {
  return e?.v && (await markOf(e.v)) === e.mark ? e.v : undefined;
}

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
    await trim(d); // (what another build made, and what there is no room for)
    return d;
  })().catch(() => null));
}

async function trim(d: IDBDatabase): Promise<void> {
  const t = d.transaction('note', 'readonly').objectStore('note');
  const [keys, notes] = await Promise.all([done(t.getAllKeys()), done(t.getAll() as IDBRequest<Note[]>)]);
  drop(d, toDrop(keys.map((k, i) => [String(k), notes[i]] as const), `${build}|`));
}

function drop(d: IDBDatabase, keys: readonly string[]): void {
  if (!keys.length) return;
  const w = d.transaction(['data', 'note'], 'readwrite');
  for (const k of keys) { w.objectStore('data').delete(k); w.objectStore('note').delete(k); }
}

/** What was kept under this key, if anything (never waits more than two seconds). */
export function keptGet(key: string): Promise<Kept | undefined> {
  const look = (async () => {
    const d = await db();
    if (!d) return undefined;
    const full = `${build}|${key}`;
    const found = await done(d.transaction('data', 'readonly').objectStore('data').get(full) as IDBRequest<Entry | undefined>);
    const hit = await sound(found);
    if (hit) d.transaction('note', 'readwrite').objectStore('note').put({ t: Date.now(), bytes: bytesOf(hit) } satisfies Note, full);
    else if (found) drop(d, [full]);
    return hit;
  })().catch(() => undefined);
  return Promise.race([look, new Promise<undefined>((r) => setTimeout(r, 2000, undefined))]);
}

export function keptPut(key: string, value: Kept): void {
  if (!keeps()) return;
  void (async () => {
    const d = await db();
    if (!d) return;
    const full = `${build}|${key}`, mark = await markOf(value), w = d.transaction(['data', 'note'], 'readwrite');
    w.objectStore('data').put({ v: value, mark } satisfies Entry, full);
    w.objectStore('note').put({ t: Date.now(), bytes: bytesOf(value) } satisfies Note, full);
    await trim(d);
  })().catch(() => {});
}
