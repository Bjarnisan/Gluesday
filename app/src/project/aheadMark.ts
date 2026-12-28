/**
 * Which card this window is working on ahead (project/openAhead.ts), and the cards during which the program was killed at that:
 * they are not tried again, so that a card that kills the program does it once at most.
 *
 * In a small database of its own, and not in localStorage: what is written there reaches the disk seconds later, and is lost
 * when the browser is killed (seen in Edge). It is not in the autosave's database, which holds cards and nothing else.
 */
import { aliveSessionIds, currentSessionId, listSessions, type SessionRecord, type SessionState } from '../diag/session';

const NAME = 'gluesday-ahead';
const STORE = 'marks';
/** The list of the cards not to be tried again; every other key is a window (session) at work. */
const STOPPED = 'stopped';
const MOST = 50;

let opened: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opened ??= new Promise((yes, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error ?? new Error('no database'));
  });
  return opened;
}

/** Resolves when it is on the disk. */
async function write(work: (s: IDBObjectStore) => void, sure: boolean): Promise<void> {
  const tx = (await db()).transaction(STORE, 'readwrite', { durability: sure ? 'strict' : 'relaxed' });
  work(tx.objectStore(STORE));
  await new Promise<void>((yes, no) => {
    tx.oncomplete = () => yes();
    tx.onabort = tx.onerror = () => no(tx.error ?? new Error('not written'));
  });
}

/**
 * What the marks of other windows say. A window that is still open is at work; one that was closed only had no time to take its
 * mark away; one that is gone otherwise was killed, with the card of its mark.
 */
export function readMarks(marks: [string, string][], me: string, alive: readonly string[], states: ReadonlyMap<string, SessionState>): { killed: string[]; over: string[] } {
  const gone = marks.filter(([id]) => id !== me && !alive.includes(id));
  return { killed: gone.filter(([id]) => states.get(id) !== 'closed').map(([, card]) => card), over: gone.map(([id]) => id) };
}

/**
 * Did the last window that ended crash? It is told as a crash once, to one window: after a kill Edge opens the old page again by
 * itself, that one shows the crash note, and the window the user opened knows nothing of it.
 */
export function endedInCrash(sessions: readonly SessionRecord[], me: string, alive: readonly string[]): boolean {
  const end = (s: SessionRecord): number => s.crashedAt ?? s.lastBeat;
  const over = sessions.filter((s) => s.id !== me && !alive.includes(s.id) && s.state !== 'running');
  return over.sort((a, b) => end(b) - end(a))[0]?.state === 'crashed';
}

/** May this card be worked on ahead at this start? No after a crash, and no when the start before was killed at it, whatever the card. */
export async function mayWorkAhead(card: string): Promise<boolean> {
  const me = currentSessionId();
  if (!me) return false;
  const alive = await aliveSessionIds();
  const store = (await db()).transaction(STORE, 'readonly').objectStore(STORE), keys = store.getAllKeys(), values = store.getAll();
  await new Promise<void>((yes, no) => {
    values.onsuccess = () => yes();
    values.onerror = () => no(values.error);
  });
  const all = keys.result.map((k, i): [string, unknown] => [String(k), values.result[i]]);
  const list = all.find(([k]) => k === STOPPED)?.[1], stopped = Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string') : [];
  const { killed, over } = readMarks(all.filter((e): e is [string, string] => e[0] !== STOPPED && typeof e[1] === 'string'), me, alive, new Map(listSessions().map((s) => [s.id, s.state])));
  if (over.length)
    await write((s) => {
      if (killed.length) s.put([...new Set([...stopped, ...killed])].slice(-MOST), STOPPED);
      for (const id of over) s.delete(id);
    }, true);
  return !killed.length && !stopped.includes(card) && !endedInCrash(listSessions(), me, alive);
}

/** The work on `card` begins. False when that cannot be noted: then it must not. */
export async function setMark(card: string): Promise<boolean> {
  const me = currentSessionId();
  if (!me) return false;
  return write((s) => s.put(card, me), true).then(() => true, () => false);
}

/** It is done, or given up. */
export function clearMark(): void {
  const me = currentSessionId();
  if (me && opened) void write((s) => s.delete(me), false).catch(() => {});
}
