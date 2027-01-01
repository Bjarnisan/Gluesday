/**
 * A start that was cut short in its first seconds, noticed at the next one.
 *
 * The session marker (session.ts) lies in localStorage. The browser writes that to the disk about 5 s later: a page that crashes leaves
 * it, but when the whole browser is killed or crashes before that, the next start knows nothing of the start before it, and a card that
 * brings the browser down at once is opened again and again. So a copy of the marker stands in a small database of its own, on the disk
 * BEFORE a card is loaded, and is taken away once the card has been drawn and the ordinary marker has had the time to reach the disk.
 *
 *   beginStartMark()   the page starts (install.ts)
 *   cardComing()       a card is about to be loaded (restored, or opened: autosave.ts, io.ts): waited for
 *   watchStart()       it has been drawn: the mark goes (program.tsx)
 *   pagehide           closed or loaded anew by hand: the mark goes too. Where that write came too late, the session said goodbye all the
 *                      same, and that counts
 *   lastStarts()       the next start asks (startup.ts). One such start is only noted: the computer may have been switched off. Two in a
 *                      row are told as a crash, with the crash note and all it offers, and as one that comes again (loop)
 */
import type { MarkerStep } from '../project/history/format';
import { log } from './log';
import { aliveSessionIds, currentSession, isCrashLoop, isSessionRecord, listSessions, updateSession, type CrashReport, type SessionRecord, type SessionState } from './session';

const NAME = 'gluesday-start';
const STORE = 'marks';
/** The starts that were cut short, the last ones; every other key is a session that is starting. */
const FAILED = 'failed';
/** So many in a row are told. */
export const IN_A_ROW = 2;
/** The ordinary marker is on the disk by then, ms (Chromium: 5 s after it was written). */
export const SETTLED_MS = 7000;
/** A database that does not answer holds nobody up for longer than this, ms. */
const WAIT_MS = 1500;

const REASON = 'Gluesday was stopped in the first seconds of its last two starts, before the card was drawn (the browser crashed or was ended).';

export interface StartMark {
  /** The session as it was, with the card that was being loaded as its last step. */
  session: SessionRecord;
  /** When it was set. */
  at: number;
  /** project.id of the card being loaded; null: the start itself. */
  card: string | null;
}

const isMark = (x: unknown): x is StartMark => !!x && typeof x === 'object' && isSessionRecord((x as StartMark).session) && typeof (x as StartMark).at === 'number';

/**
 * What the marks of other sessions say (pure). A session that the ordinary markers know was seen to there: it said goodbye, or is told as
 * a crash. One that they do not know was cut short. However many went together (several windows of one browser), it is one failed start.
 */
export function readStartMarks(marks: readonly (readonly [string, unknown])[], failed: unknown, me: string, alive: readonly string[], states: ReadonlyMap<string, SessionState>): { over: string[]; failed: StartMark[]; report: StartMark | null; known: StartMark[] } {
  const gone = marks.filter(([id]) => id !== me && id !== FAILED && !alive.includes(id));
  const whole = gone.map(([, m]) => m).filter(isMark);
  const cut = whole.filter((m) => !states.has(m.session.id)).sort((a, b) => b.at - a.at)[0];
  const before = Array.isArray(failed) ? failed.filter(isMark) : [];
  const now = cut ? [...before, cut].slice(-IN_A_ROW) : before;
  const report = cut && now.length >= IN_A_ROW ? cut : null;
  // (told once: from here on it is counted anew)
  return { over: gone.map(([id]) => id), failed: report ? [] : now, report, known: whole.filter((m) => states.get(m.session.id) === 'crashed') };
}

/** The failed starts that still count after one went well (pure): a card that was drawn ends the row, an empty start only one of its own kind. */
export const afterGoodStart = (failed: unknown, card: string | null): StartMark[] => (card || !Array.isArray(failed) ? [] : failed.filter(isMark).filter((m) => m.card));

/** The crash report of a start that left nothing but its mark (pure). */
export const reportOf = (m: StartMark): CrashReport => ({
  session: { ...m.session, state: 'crashed', lastBeat: Math.max(m.session.lastBeat, m.at), reviewed: true },
  stoppedAt: m.at,
  reason: REASON,
  loop: !!m.card,
  others: 0,
});

/** A crash that is told the ordinary way, with the card that was being loaded where the ordinary marker is from before that (pure). */
export function withMark(crash: CrashReport, known: readonly StartMark[]): CrashReport {
  const m = known.find((k) => k.session.id === crash.session.id && k.card), s = crash.session;
  if (!m || (s.step?.did.t ?? 0) >= m.at) return crash;
  const { step, project, restoredAt, restoredFrom } = m.session, session = { ...s, step, project, restoredAt, restoredFrom }, stoppedAt = Math.max(crash.stoppedAt, m.at);
  return { ...crash, session, stoppedAt, loop: isCrashLoop({ ...session, state: 'crashed', crashedAt: stoppedAt }) };
}

// ---- the database ----------------------------------------------------------------------------

let opened: Promise<IDBDatabase> | null = null;
/** The same, once it is open: for the write while the page goes away. */
let handle: IDBDatabase | null = null;

function db(): Promise<IDBDatabase> {
  opened ??= new Promise((yes, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => yes((handle = r.result));
    r.onerror = () => no(r.error ?? new Error('no database'));
  });
  return opened;
}

const ended = (tx: IDBTransaction): Promise<void> => new Promise((yes, no) => {
  tx.oncomplete = () => yes();
  tx.onabort = tx.onerror = () => no(tx.error ?? new Error('not written'));
});

/** Never later than WAIT_MS, never an error: without the mark all goes as it did before there was one. */
const inTime = <T>(p: Promise<T>, or: T): Promise<T> => Promise.race([p.catch(() => or), new Promise<T>((r) => setTimeout(() => r(or), WAIT_MS))]);

const usable = (): boolean => typeof indexedDB !== 'undefined' && !!currentSession();

async function put(m: StartMark): Promise<void> {
  // ('strict': it is on the disk when this resolves, not only with the system)
  const tx = (await db()).transaction(STORE, 'readwrite', { durability: 'strict' });
  tx.objectStore(STORE).put(m, m.session.id);
  await ended(tx);
}

// ---- this start ------------------------------------------------------------------------------

/** The mark that stands now, and a number for it: a later one is not taken away by what was waited for on behalf of an earlier. */
let standing: { card: string | null; since: number; nr: number } | null = null;
let nr = 0;

function stand(card: string | null, patch: Partial<SessionRecord>): Promise<void> {
  if (!usable()) return Promise.resolve();
  const s = currentSession()!;
  standing = { card, since: performance.now(), nr: ++nr };
  return inTime(put({ session: { ...s, ...patch, id: s.id }, at: Date.now(), card }), undefined);
}

export function beginStartMark(): void {
  if (!usable()) return;
  void stand(null, {});
  window.addEventListener('pagehide', () => {
    if (!standing) return;
    standing = null;
    takeAway();
  });
}

export interface ComingCard {
  id: string;
  name: string;
  layers: number;
  savedName: string | null;
  fileName: string | null;
  kind: 'open' | 'restore';
  offset: number;
  past: readonly { id?: string; label: string; at?: number }[];
  future: readonly unknown[];
  /** The session that wrote the autosave which is being restored. */
  from?: string;
}

/** Resolves when it is on the disk that this card is about to be loaded. */
export function cardComing(c: ComingCard): Promise<void> {
  const t = Date.now(), top = c.past[c.past.length - 1], restore = c.kind === 'restore';
  const step: MarkerStep = {
    card: c.id,
    name: c.name,
    savedName: c.savedName,
    fileName: c.savedName ? null : c.fileName,
    unsaved: restore,
    head: { id: top?.id ?? null, label: top?.label ?? null, at: top?.at || null, depth: c.past.length, redo: c.future.length },
    did: { action: 'load', label: null, t },
    load: { kind: c.kind, t, offset: c.offset, steps: c.past.length + c.future.length },
  };
  if (restore) updateSession({ restoredFrom: c.from });
  return stand(c.id, { step, project: { name: c.name, layers: c.layers, savedName: c.savedName, dirty: restore }, ...(restore ? { restoredAt: t, restoredFrom: c.from } : {}) });
}

/** The start went well, or was ended by hand. */
function takeAway(well?: { card: string | null }): void {
  const me = currentSession()?.id;
  if (!me || !handle) return;
  try {
    const tx = handle.transaction(STORE, 'readwrite', { durability: 'relaxed' }), s = tx.objectStore(STORE);
    s.delete(me);
    if (well) {
      const r = s.get(FAILED);
      r.onsuccess = () => void (r.result !== undefined && s.put(afterGoodStart(r.result, well.card), FAILED));
    } else tx.commit?.();
  } catch {
    // (the database is closing: the goodbye of the session counts)
  }
}

export interface Drawing {
  onFrame(fn: () => void): () => void;
  hasDrawn(): boolean;
  getStatus(): { warming: boolean; building: number };
  getProject(): { id: string } | null;
  /** Resolves when the graphics card has done all it was asked for. */
  chipRests(): Promise<void>;
}

/** Takes the mark away once the card it stands for has been drawn, whole and to the end, and SETTLED_MS have passed. */
export function watchStart(engine: Drawing): void {
  let asked = 0;
  engine.onFrame(() => {
    const m = standing;
    if (!m || asked === m.nr) return;
    const { warming, building } = engine.getStatus();
    if (warming || building || !engine.hasDrawn() || (m.card && engine.getProject()?.id !== m.card)) return;
    asked = m.nr;
    void engine.chipRests().then(() => setTimeout(() => {
      if (standing?.nr !== m.nr) return;
      standing = null;
      takeAway({ card: m.card });
    }, Math.max(0, m.since + SETTLED_MS - performance.now())));
  });
}

// ---- the next start --------------------------------------------------------------------------

/**
 * `crash`: two starts in a row were cut short. `known`: what the marks know of sessions that were told as a crash the ordinary way, for the
 * card that was being loaded when it happened (the ordinary marker may be from before it).
 */
export function lastStarts(): Promise<{ crash: CrashReport | null; known: StartMark[] }> {
  const none = { crash: null, known: [] };
  return inTime(ask(), none);
}

async function ask(): Promise<{ crash: CrashReport | null; known: StartMark[] }> {
  if (!usable()) return { crash: null, known: [] };
  const me = currentSession()!.id;
  const alive = await aliveSessionIds(); // (the assessment is through: the states are those of now)
  const states = new Map(listSessions().map((s) => [s.id, s.state]));
  // (read and written in one go: two windows that start together do not both count the same start)
  const tx = (await db()).transaction(STORE, 'readwrite', { durability: 'strict' }), s = tx.objectStore(STORE);
  const keys = s.getAllKeys(), values = s.getAll();
  let got: ReturnType<typeof readStartMarks> | null = null;
  values.onsuccess = () => {
    const all = keys.result.map((k, i): [string, unknown] => [String(k), values.result[i]]), failed = all.find(([k]) => k === FAILED)?.[1];
    got = readStartMarks(all, failed, me, alive, states);
    for (const id of got.over) s.delete(id);
    if (got.over.length) s.put(got.failed, FAILED);
  };
  await ended(tx);
  const { report, failed, over, known } = got!;
  if (!report && failed.length && over.length) log.warn('app', `The last start was cut short in its first seconds${failed.at(-1)!.card ? `, while “${failed.at(-1)!.session.step?.name}” was being loaded` : ''}: the browser crashed or was ended`);
  return { crash: report && reportOf(report), known };
}
