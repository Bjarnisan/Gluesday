/**
 * Session markers and crash detection (crash-safe autosave brief, section A).
 *
 * Every page load is a "session" with a short random id (s-7f3k2a). A small map of sessions lives
 * in localStorage under `gluesday.sessions`: localStorage writes are synchronous, so the marker
 * survives a renderer crash (IndexedDB writes may not land in time).
 *
 *   running  the page is (or was, when it stopped without saying goodbye) open
 *   closed   `pagehide` fired: a normal close or reload (it does NOT fire when the renderer crashes)
 *   crashed  the error boundary called markCrashed(), or a later start found the page gone
 *
 * The goodbye is also written under a key of the session's own (`gluesday.sessions.<id>`): windows that close at the same
 * moment each write the whole map, and the last one can put back a map in which the other was still running. The next
 * start then reported a crash that never was. It reads these keys, and clears them.
 *
 * The browser writes localStorage to the disk some seconds later: when all of it is killed before that, this marker is lost with the
 * page. For that there is a mark of its own (startMark.ts).
 *
 * Liveness of another tab: each session holds a Web Lock named `gluesday.session.<id>` for its whole
 * life. The browser drops the lock when the page dies (crash, out of memory, killed), so a 'running'
 * session WITHOUT its lock is a crash even if its heartbeat is only a second old, and a session WITH
 * its lock is another open tab even if its (throttled) heartbeat is old. Without Web Locks the
 * heartbeat decides: no beat for 20 s (90 s for a hidden tab, whose timers the browser throttles).
 *
 * A tab that is closed while its page stands still never says goodbye: the browser ends it after half a second. diag/still.ts leaves a
 * note then, and such a session was closed, not crashed, unless something else speaks for a crash (`crashedAllTheSame`).
 *
 * assessPrevious() is pure (tests); the runtime part below only reads/writes the map.
 */
import type { MarkerStep } from '../project/history/format';
import { stoodStill } from './still';

export const SESSIONS_KEY = 'gluesday.sessions';
export const LOCK_PREFIX = 'gluesday.session.';
/** One key for each session that said goodbye: its time. */
export const CLOSED_PREFIX = 'gluesday.sessions.';
export const HEARTBEAT_MS = 5_000;
/** A 'running' session with no heartbeat for this long has stopped (when Web Locks can't tell). */
export const STALE_MS = 20_000;
/** The same for a session that was hidden at its last beat (background timers are throttled). */
export const STALE_HIDDEN_MS = 90_000;
/** A session that crashed less than this after restoring an autosave is a crash loop. */
export const CRASH_LOOP_MS = 90_000;
/** A session younger than this may not have registered its lock yet: never call it crashed. */
export const STARTUP_GRACE_MS = 3_000;
export const MAX_SESSIONS = 10;

export type SessionState = 'running' | 'closed' | 'crashed';

export interface SessionProjectInfo {
  name: string;
  layers: number;
  savedName: string | null;
  dirty: boolean;
}

export interface SessionRecord {
  id: string;
  startedAt: number;
  lastBeat: number;
  state: SessionState;
  crashReason?: string;
  crashedAt?: number;
  project?: SessionProjectInfo;
  lastAutosaveAt?: number;
  restoredAt?: number;
  /** The session that wrote the autosave restored then (until this one has written it anew, it still stands under that name). */
  restoredFrom?: string;
  lastError?: { msg: string; at: number };
  /** Set once a later session has reported this crash (it is reported only once). */
  reviewed?: boolean;
  /** document.visibilityState was 'hidden' at the last beat. */
  hidden?: boolean;
  /** The browser froze the page (a background tab): if it is gone later, it was discarded, not crashed. */
  frozen?: boolean;
  /** It was closed while its page stood still, without a goodbye. */
  still?: boolean;
  /** The page used most of the memory it may have (install.ts): if it is gone later, that is the likely cause. */
  lowMemory?: boolean;
  build?: string;
  /** The card's last history step / load (diag/stepMarker.ts): what the crash note's plan reads. */
  step?: MarkerStep;
}

export type SessionMap = Record<string, SessionRecord>;

export interface CrashReport {
  session: SessionRecord;
  /** When it stopped: markCrashed() time, else its last heartbeat. */
  stoppedAt: number;
  reason: string;
  /** It crashed less than 90 s after restoring an autosave: the card itself may be the cause. */
  loop: boolean;
  /** How many other unreported crashed sessions were found (only the most recent is reported). */
  others: number;
}

export interface Assessment {
  crash: CrashReport | null;
  /** The updated, pruned map to write back. */
  sessions: SessionMap;
  /** Other sessions that are still open (other tabs / windows). */
  alive: string[];
}

const DEFAULT_REASON = 'Gluesday stopped without closing normally (the page crashed, ran out of memory, or the browser or computer was shut down).';

function stoppedAtOf(s: SessionRecord): number {
  return s.state === 'crashed' && typeof s.crashedAt === 'number' ? s.crashedAt : s.lastBeat;
}

/** Whether a session crashed less than CRASH_LOOP_MS after restoring an autosave. */
export function isCrashLoop(s: SessionRecord): boolean {
  if (typeof s.restoredAt !== 'number') return false;
  const d = stoppedAtOf(s) - s.restoredAt;
  return d >= 0 && d < CRASH_LOOP_MS;
}

/**
 * A page that stood still when it went was closed by somebody who had waited long enough, or it broke down over what it was busy with.
 * The second, when it was short of memory, when it had just restored a card (the card itself may be the cause), and when the same tab
 * was loaded again: one that is closed does not come back.
 */
function crashedAllTheSame(s: SessionRecord, sameTab: string | null): boolean {
  return s.id === sameTab || !!s.lowMemory || isCrashLoop(s);
}

/** Keeps the `max` most recent sessions (by start), plus every id in `protect`. */
export function pruneSessions(map: SessionMap, max = MAX_SESSIONS, protect: Iterable<string> = []): SessionMap {
  const keep = new Set(protect);
  const list = Object.values(map).sort((a, b) => b.startedAt - a.startedAt);
  const out: SessionMap = {};
  let n = 0;
  for (const s of list) {
    if (keep.has(s.id) || n < max) {
      out[s.id] = s;
      if (!keep.has(s.id)) n++;
    }
  }
  return out;
}

/**
 * The startup check. Pure: returns the updated map (crashed sessions marked crashed + reviewed,
 * pruned to the last 10) and the most recent crash to report, if any.
 *
 * @param liveIds  ids whose Web Lock is held or pending (other open pages), or null when the
 *                 browser can't tell (then only the heartbeat decides).
 * @param still    sessions whose page stood still when it was last heard of (diag/still.ts), and since when.
 * @param sameTab  the session this very tab had before it was loaded again.
 */
export function assessPrevious(sessions: SessionMap, now: number, mySessionId: string, opts: { liveIds?: ReadonlySet<string> | null; still?: ReadonlyMap<string, number>; sameTab?: string | null } = {}): Assessment {
  const live = opts.liveIds ?? null;
  const out: SessionMap = {};
  const alive: string[] = [];
  const found: SessionRecord[] = [];
  for (const [id, s0] of Object.entries(sessions)) {
    if (!isSessionRecord(s0) || s0.id !== id) continue;
    let s = s0;
    if (id !== mySessionId) {
      if (s.state === 'running') {
        let dead: boolean;
        if (live) dead = !live.has(id) && now - s.startedAt >= STARTUP_GRACE_MS;
        else dead = now - s.lastBeat > (s.hidden ? STALE_HIDDEN_MS : STALE_MS);
        // frozen in the background and then gone: the browser discarded the tab to save memory
        // (no pagehide, no lock) - a close, not a crash (its unsaved work is offered as usual)
        if (dead && s.frozen) s = { ...s, state: 'closed', lastBeat: s.lastBeat };
        else if (dead && opts.still?.has(id) && !crashedAllTheSame(s, opts.sameTab ?? null)) s = { ...s, state: 'closed', lastBeat: Math.max(s.lastBeat, opts.still.get(id)!), still: true };
        else if (dead) s = { ...s, state: 'crashed' };
        else alive.push(id);
      } else if (s.state === 'crashed' && !s.reviewed && live?.has(id)) {
        // its window is still open, showing the crash screen: it reports itself after its Reload
        alive.push(id);
        out[id] = s;
        continue;
      }
      if (s.state === 'crashed' && !s.reviewed) {
        s = { ...s, reviewed: true };
        found.push(s);
      }
    }
    out[id] = s;
  }
  found.sort((a, b) => stoppedAtOf(b) - stoppedAtOf(a));
  const last = found[0];
  const crash: CrashReport | null = last
    ? { session: last, stoppedAt: stoppedAtOf(last), reason: last.crashReason || DEFAULT_REASON, loop: isCrashLoop(last), others: found.length - 1 }
    : null;
  return { crash, sessions: pruneSessions(out, MAX_SESSIONS, [mySessionId, ...alive]), alive };
}

/** The map with every session that said goodbye as closed, whatever the map itself says of it. A crash stays one. */
export function withGoodbyes(sessions: SessionMap, closed: ReadonlyMap<string, number>): SessionMap {
  const out: SessionMap = { ...sessions };
  for (const [id, at] of closed) if (isSessionRecord(out[id]) && out[id].state === 'running') out[id] = { ...out[id], state: 'closed', lastBeat: Math.max(at, out[id].lastBeat) };
  return out;
}

export function isSessionRecord(x: unknown): x is SessionRecord {
  if (!x || typeof x !== 'object') return false;
  const s = x as SessionRecord;
  return typeof s.id === 'string' && typeof s.startedAt === 'number' && typeof s.lastBeat === 'number' && (s.state === 'running' || s.state === 'closed' || s.state === 'crashed');
}

export function parseSessionMap(raw: string | null): SessionMap {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw);
    if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
    const out: SessionMap = {};
    for (const [k, v] of Object.entries(j)) if (isSessionRecord(v) && v.id === k) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** Short random session id: s-7f3k2a. */
export function newSessionId(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(6);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let s = 's-';
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}

// ---------------------------------------------------------------------------
// Runtime (browser only; started by installDiagnostics)
// ---------------------------------------------------------------------------

export interface SessionStart {
  id: string;
  /** false: localStorage is not usable; the app runs without crash detection. */
  persistent: boolean;
  /** Whether Web Locks tell live tabs apart (else the heartbeat does). */
  locks: boolean;
}

let current: SessionRecord | null = null;
let store: Storage | null = null;
let beatTimer: ReturnType<typeof setInterval> | null = null;
let assessed: Promise<Assessment | null> = Promise.resolve(null);
let lastAssessment: Assessment | null = null;

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const k = 'gluesday.probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}

function readMap(): SessionMap {
  if (!store) return {};
  try {
    return parseSessionMap(store.getItem(SESSIONS_KEY));
  } catch {
    return {};
  }
}

function writeMap(map: SessionMap): void {
  if (!store) return;
  try {
    store.setItem(SESSIONS_KEY, JSON.stringify(map));
  } catch {
    /* quota: the marker is best effort */
  }
}

function readGoodbyes(): Map<string, number> {
  const out = new Map<string, number>();
  try {
    for (const k of store ? Object.keys(store) : []) if (k.startsWith(CLOSED_PREFIX)) out.set(k.slice(CLOSED_PREFIX.length), Number(store!.getItem(k)) || 0);
  } catch {
    /* no storage: the map decides alone */
  }
  return out;
}

function goodbye(on: boolean): void {
  if (!current) return;
  try {
    if (on) store?.setItem(CLOSED_PREFIX + current.id, String(Date.now()));
    else store?.removeItem(CLOSED_PREFIX + current.id);
  } catch {
    /* quota: the map has it */
  }
}

/** Read-modify-write of this session's marker (re-read every time: other tabs write the map too). */
function touch(patch: Partial<SessionRecord>): void {
  if (!current) return;
  current = { ...current, ...patch, id: current.id };
  if (!store) return;
  const map = readMap();
  map[current.id] = current;
  writeMap(map);
}

type LockManagerLike = {
  request(name: string, opts: { mode: 'exclusive' }, cb: () => Promise<void>): Promise<unknown>;
  query(): Promise<{ held?: { name?: string }[]; pending?: { name?: string }[] }>;
};

function lockManager(): LockManagerLike | null {
  const l = typeof navigator !== 'undefined' ? (navigator as unknown as { locks?: LockManagerLike }).locks : undefined;
  return l && typeof l.request === 'function' && typeof l.query === 'function' ? l : null;
}

/** The session this tab had when it was loaded before, and from now on this one. (sessionStorage goes with the tab, also through a crash.) */
function tabHad(now: string): string | null {
  try {
    const k = 'gluesday.tab', had = sessionStorage.getItem(k), nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    sessionStorage.setItem(k, now);
    // (a closed tab that is opened again brings its storage back, but is not loaded by "reload")
    return nav?.type === 'reload' ? had : null;
  } catch {
    return null;
  }
}

async function liveSessionIds(): Promise<Set<string> | null> {
  const locks = lockManager();
  if (!locks) return null;
  try {
    const q = await locks.query();
    const ids = new Set<string>();
    for (const l of [...(q.held ?? []), ...(q.pending ?? [])]) if (l.name?.startsWith(LOCK_PREFIX)) ids.add(l.name.slice(LOCK_PREFIX.length));
    return ids;
  } catch {
    return null;
  }
}

/**
 * Starts this page's session: writes the 'running' marker, holds the session lock, beats every 5 s,
 * marks 'closed' on pagehide, and assesses the previous sessions (see previousCrash()). Idempotent.
 */
export function startSession(opts: { build?: string } = {}): SessionStart {
  if (current) return { id: current.id, persistent: !!store, locks: !!lockManager() };
  const now = Date.now();
  const id = newSessionId();
  store = getStorage();
  current = { id, startedAt: now, lastBeat: now, state: 'running', build: opts.build, hidden: typeof document !== 'undefined' && document.visibilityState === 'hidden' };
  const locks = lockManager();
  if (locks) {
    // held until the page goes away (never resolves)
    void locks.request(LOCK_PREFIX + id, { mode: 'exclusive' }, () => new Promise<void>(() => {})).catch(() => undefined);
  }
  const before = readMap(), sameTab = tabHad(id);
  touch({});
  assessed = (async () => {
    if (!store) return null;
    const liveIds = await liveSessionIds();
    // re-read: other tabs may have written meanwhile; keep this session's own current marker
    const closed = readGoodbyes();
    const map = withGoodbyes({ ...before, ...readMap() }, closed);
    if (current) map[current.id] = current;
    // (asked only when somebody seems to have crashed: every other start is as quick as it was)
    let a = assessPrevious(map, Date.now(), id, { liveIds });
    const { alive } = a;
    if (a.crash) a = assessPrevious(map, Date.now(), id, { liveIds, still: await stoodStill((x) => x !== id && !alive.includes(x)), sameTab });
    // write back only the other sessions' changes (ours stays as touch() keeps it)
    const fresh = readMap();
    const merged: SessionMap = { ...a.sessions };
    if (current) merged[current.id] = current;
    for (const aid of a.alive) if (fresh[aid]) merged[aid] = fresh[aid];
    writeMap(merged);
    // (now in the map; one that came meanwhile stays for the next start)
    for (const cid of closed.keys()) store.removeItem(CLOSED_PREFIX + cid);
    lastAssessment = a;
    return a;
  })().catch(() => null);

  if (typeof window !== 'undefined') {
    beatTimer = setInterval(() => beat(), HEARTBEAT_MS);
    window.addEventListener('pagehide', () => markClosed());
    window.addEventListener('pageshow', (e) => {
      // back from the back/forward cache: the page lives again
      if ((e as PageTransitionEvent).persisted && current && current.state === 'closed') {
        goodbye(false);
        touch({ state: 'running', lastBeat: Date.now() });
      }
    });
    document.addEventListener('visibilitychange', () => beat());
    // a frozen background tab may be discarded without pagehide (memory saver): not a crash
    document.addEventListener('freeze', () => {
      if (current?.state === 'running') touch({ frozen: true });
    });
    document.addEventListener('resume', () => {
      if (current?.frozen) touch({ frozen: false, lastBeat: Date.now() });
    });
  }
  return { id, persistent: !!store, locks: !!locks };
}

function beat(): void {
  if (!current || current.state !== 'running') return;
  touch({ lastBeat: Date.now(), hidden: typeof document !== 'undefined' && document.visibilityState === 'hidden' });
}

export function currentSessionId(): string | null {
  return current?.id ?? null;
}

export function currentSession(): SessionRecord | null {
  return current;
}

/** Merges fields into this session's marker (no-op before startSession, e.g. in tests or the bench page). */
export function updateSession(patch: Partial<Omit<SessionRecord, 'id' | 'state'>>): void {
  if (!current) return;
  touch({ ...patch, lastBeat: Math.max(current.lastBeat, Date.now()) });
}

/** The app is about to show its crash screen: the next start reports a crash. */
export function markCrashed(reason: string): void {
  if (!current) return;
  touch({ state: 'crashed', crashReason: reason.slice(0, 500), crashedAt: Date.now() });
}

/** Normal close or reload (pagehide). Never overrides 'crashed'. */
export function markClosed(): void {
  if (!current || current.state === 'crashed') return;
  goodbye(true);
  touch({ state: 'closed', lastBeat: Date.now() });
}

/** The previous session that crashed (reported once), or null. Null when diagnostics are not installed. */
export function previousCrash(): Promise<CrashReport | null> {
  return assessed.then((a) => a?.crash ?? null);
}

/** Ids of other sessions that are still open (known after the startup assessment). */
export function aliveSessionIds(): Promise<string[]> {
  return assessed.then((a) => a?.alive ?? []);
}

/** The startup assessment, once it ran (sync; null before). */
export function lastSessionAssessment(): Assessment | null {
  return lastAssessment;
}

/** All known sessions, newest first (for the log viewer's session picker). */
export function listSessions(): SessionRecord[] {
  const map = readMap();
  if (current) map[current.id] = current;
  return Object.values(map).sort((a, b) => b.startedAt - a.startedAt);
}

/** Test helper: forget the runtime state (vitest only). */
export function _resetSessionForTests(): void {
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = null;
  current = null;
  store = null;
  assessed = Promise.resolve(null);
  lastAssessment = null;
}
