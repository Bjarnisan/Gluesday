/**
 * Frontend log (crash-safe autosave brief, section B).
 *
 *   log.debug / info / warn / error(source, message, data?)
 *
 * - An in-memory ring of the last 1000 entries of this session.
 * - A crash-surviving mirror of the last ~300 entries in localStorage (`gluesday.log.<session>`,
 *   ≤ ~150 KB, the last 3 sessions), flushed every 2 s and right away on warn/error: after a
 *   renderer crash the viewer still shows what happened, even if the backend never got it.
 * - Shipping to the backend's log file: POST /api/log every 2 s (right away after an error), a
 *   keepalive POST on pagehide, a queue of ≤ 500 entries with exponential backoff while the backend
 *   is down (≤ 2000 in a burst while it is up), and, on the next start, a re-ship of the previous
 *   sessions' unacknowledged entries from their mirrors (so the file holds a crash's last moments).
 * - The session header and the first 30 warnings and errors are PINNED: when the ring, the queue or
 *   the mirror is full, entries go from the middle, never these (a cascade of errors that ends in a
 *   crash keeps its root cause). Sizes are counted in UTF-8 bytes, like the backend counts them.
 *
 * Until installDiagnostics() swaps in the real logger, `log` writes to an inert in-memory ring
 * (vitest, node, the test bench page): calling it is always safe and never throws.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
/** Short tag: app, autosave, render, gl, worker, ai, io, ui, perf. */
export type LogSource = 'app' | 'autosave' | 'render' | 'gl' | 'worker' | 'ai' | 'io' | 'ui' | 'perf' | (string & {});

export interface LogEntry {
  /** Per-session sequence number (1, 2, ...): the backend acknowledges by it. */
  seq: number;
  /** Client time, ms since the epoch. */
  t: number;
  level: LogLevel;
  source: string;
  msg: string;
  stack?: string;
  /** Small JSON (sanitised: strings ≤ 4 KB, no data: URLs, no blobs, no project JSON). */
  data?: unknown;
  /** 'header': the session header (first entry), formatted as a ===== line. */
  kind?: 'header';
}

export const LIMITS = {
  ring: 1000,
  mirrorEntries: 300,
  mirrorBytes: 150_000,
  mirrorSessions: 3,
  queue: 500,
  /** The queue while the backend answers (a synchronous burst of messages ships in batches). */
  queueBurst: 2000,
  /** The header and this many first warnings/errors are never dropped. */
  pinAlerts: 30,
  batchEntries: 200,
  batchBytes: 400_000,
  keepaliveBytes: 60_000,
  str: 4096,
  msg: 4096,
  stack: 8000,
  dataBytes: 4096,
  /** Same message again within this window: counted, not stored again. */
  repeatMs: 2000,
  shipMs: 2000,
  mirrorMs: 2000,
  /** Minimum gap between two immediate (warn/error) mirror flushes. */
  mirrorUrgentGapMs: 200,
  backoffMinMs: 2000,
  backoffMaxMs: 60_000,
} as const;

export const MIRROR_PREFIX = 'gluesday.log.';

const LEVEL_RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export function levelAtLeast(l: LogLevel, min: LogLevel): boolean {
  return LEVEL_RANK[l] >= LEVEL_RANK[min];
}

// ---------------------------------------------------------------------------
// Sanitising
// ---------------------------------------------------------------------------

const DATA_URL_RE = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+[^\s"'`)]{32,}/gi;

export function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}… [${s.length - max} more chars]` : s;
}

/** Message text: a string, data: URLs cut out, ≤ 4 KB. */
export function cleanText(s: unknown, max: number = LIMITS.str): string {
  let t: string;
  try {
    t = typeof s === 'string' ? s : s instanceof Error ? `${s.name}: ${s.message}` : String(s);
  } catch {
    t = '[unprintable]';
  }
  if (t.length > 64 && t.includes('data:')) t = t.replace(DATA_URL_RE, (m) => `[data URL, ${m.length} chars]`);
  return truncate(t, max);
}

function looksLikeProject(o: Record<string, unknown>): boolean {
  return Array.isArray(o.layers) && !!o.canvas && typeof o.canvas === 'object' && !!o.assets && typeof o.assets === 'object';
}

function describeNode(n: { nodeName?: string; id?: string; className?: unknown }): string {
  const tag = String(n.nodeName ?? 'node').toLowerCase();
  const id = n.id ? `#${n.id}` : '';
  const cls = typeof n.className === 'string' && n.className ? `.${n.className.trim().split(/\s+/).slice(0, 3).join('.')}` : '';
  return `<${tag}${id}${cls}>`;
}

/**
 * Makes `v` small, safe JSON: strings ≤ 4 KB, data: URLs and blobs/bytes replaced by a note,
 * a whole project replaced by its name and size, depth ≤ 4, ≤ 30 keys / 20 items per level.
 * Never throws (getters may).
 */
export function sanitizeData(v: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  try {
    if (v == null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
    if (typeof v === 'bigint') return String(v);
    if (typeof v === 'string') {
      if (/^data:/i.test(v)) return `[data URL, ${v.length} chars]`;
      return cleanText(v, LIMITS.str);
    }
    if (typeof v === 'function' || typeof v === 'symbol') return undefined;
    if (typeof v !== 'object') return String(v);
    if (typeof Blob !== 'undefined' && v instanceof Blob) return `[blob ${v.type || 'binary'}, ${v.size} bytes]`;
    if (v instanceof ArrayBuffer) return `[${v.byteLength} bytes]`;
    if (ArrayBuffer.isView(v)) return `[${v.byteLength} bytes]`;
    if (v instanceof Error) {
      const o: Record<string, unknown> = { name: v.name, message: cleanText(v.message, 1000) };
      return o;
    }
    if (typeof Node !== 'undefined' && v instanceof Node) return describeNode(v as unknown as { nodeName?: string });
    if (typeof Event !== 'undefined' && v instanceof Event) {
      const tgt = v.target as unknown as { nodeName?: string } | null;
      return { type: v.type, target: tgt && typeof tgt === 'object' && 'nodeName' in tgt ? describeNode(tgt) : undefined };
    }
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (depth >= 4) return Array.isArray(v) ? `[array of ${v.length}]` : '{…}';
    if (Array.isArray(v)) {
      const out = v.slice(0, 20).map((x) => sanitizeData(x, depth + 1, seen));
      if (v.length > 20) out.push(`… ${v.length - 20} more`);
      return out;
    }
    if (v instanceof Map) return { map: v.size };
    if (v instanceof Set) return { set: v.size };
    const o = v as Record<string, unknown>;
    if (looksLikeProject(o)) return `[project “${cleanText(o.name, 80)}”, ${(o.layers as unknown[]).length} pieces]`;
    const out: Record<string, unknown> = {};
    const keys = Object.keys(o);
    for (const k of keys.slice(0, 30)) {
      const x = sanitizeData(o[k], depth + 1, seen);
      if (x !== undefined) out[k] = x;
    }
    if (keys.length > 30) out['…'] = `${keys.length - 30} more keys`;
    return out;
  } catch {
    return '[unreadable]';
  }
}

/** sanitizeData + a total size cap (≤ 4 KB of JSON; larger becomes a truncated JSON string). */
export function boundedData(v: unknown): unknown {
  if (v === undefined) return undefined;
  const s = sanitizeData(v);
  if (s === undefined) return undefined;
  let json: string;
  try {
    json = JSON.stringify(s);
  } catch {
    return '[unserialisable]';
  }
  if (json === undefined) return undefined;
  return json.length > LIMITS.dataBytes ? truncate(json, LIMITS.dataBytes) : s;
}

export function stackOf(x: unknown): string | undefined {
  if (x && typeof x === 'object' && 'stack' in x) {
    const st = (x as { stack?: unknown }).stack;
    if (typeof st === 'string' && st) return truncate(st, LIMITS.stack);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Formatting (shared with the log viewer; the backend writes the same line format)
// ---------------------------------------------------------------------------

const p2 = (n: number) => String(n).padStart(2, '0');

/** 2026-12-18 21:42:03.123 in local time. */
export function formatTs(t: number): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '0000-00-00 00:00:00.000';
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

/**
 * One entry as text:
 *   2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  message  {"data":1}
 *       stack line 1
 *       stack line 2
 * The session header entry becomes `===== <msg> =====`.
 */
export function formatEntry(e: LogEntry, session: string): string {
  if (e.kind === 'header') return `===== ${e.msg.replace(/\s*\n\s*/g, ' ')} =====`;
  const [first, ...more] = String(e.msg).split(/\r?\n/);
  let line = `${formatTs(e.t)}  ${e.level.toUpperCase().padEnd(5)}  ${session}  ${e.source}  ${first}`;
  if (e.data !== undefined) {
    try {
      line += `  ${JSON.stringify(e.data)}`;
    } catch {
      /* ignore */
    }
  }
  const extra = [...more, ...(e.stack ? e.stack.split(/\r?\n/) : [])].map((l) => l.trim()).filter(Boolean);
  if (extra.length) line += `\n${extra.map((l) => `    ${l}`).join('\n')}`;
  return line;
}

export function formatLog(entries: readonly LogEntry[], session: string): string {
  return entries.map((e) => formatEntry(e, session)).join('\n');
}

/** Exponential backoff for shipping: 2, 4, 8, … 60 s. */
export function nextBackoff(prevMs: number): number {
  if (!(prevMs > 0)) return LIMITS.backoffMinMs;
  return Math.min(LIMITS.backoffMaxMs, prevMs * 2);
}

/** Length of `s` in UTF-8 bytes (what the backend's and keepalive's size limits count). */
export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

/**
 * Removes the oldest entries that are not pinned until `list` holds at most `max` (in place).
 * Returns how many were removed.
 */
export function trimKeepingPinned(list: LogEntry[], max: number, pinned: ReadonlySet<LogEntry>): number {
  let excess = list.length - max;
  if (excess <= 0) return 0;
  let w = 0;
  let removed = 0;
  for (let r = 0; r < list.length; r++) {
    const e = list[r];
    if (excess > 0 && !pinned.has(e)) {
      excess--;
      removed++;
      continue;
    }
    list[w++] = e;
  }
  list.length = w;
  return removed;
}

// ---------------------------------------------------------------------------
// Storage / transport interfaces (injected: tests use fakes)
// ---------------------------------------------------------------------------

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
  keys(): string[];
}

export function webStorage(s: Storage | null | undefined): KeyValueStore | null {
  if (!s) return null;
  return {
    getItem: (k) => s.getItem(k),
    setItem: (k, v) => s.setItem(k, v),
    removeItem: (k) => s.removeItem(k),
    keys: () => {
      const out: string[] = [];
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (k != null) out.push(k);
      }
      return out;
    },
  };
}

export interface LogTransport {
  /**
   * Sends entries of `session`. Resolves with the highest sequence number the backend stored
   * (`acked`), or undefined when it doesn't say; rejects when the entries were not delivered.
   */
  send(session: string, entries: LogEntry[], opts?: { keepalive?: boolean }): Promise<number | undefined>;
}

/** POST /api/log  {session, entries}  →  {ok, acked}. */
export const httpTransport: LogTransport = {
  async send(session, entries, opts) {
    const r = await fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, entries }),
      keepalive: !!opts?.keepalive,
      cache: 'no-store',
    });
    if (!r.ok) throw Object.assign(new Error(`log upload failed (${r.status})`), { status: r.status });
    if (opts?.keepalive) return undefined;
    const j = (await r.json().catch(() => null)) as { acked?: unknown } | null;
    return typeof j?.acked === 'number' ? j.acked : undefined;
  },
};

export interface LogMirror {
  v: 1;
  session: string;
  startedAt: number;
  /** Highest sequence number the backend acknowledged. */
  acked: number;
  entries: LogEntry[];
}

export function parseMirror(raw: string | null): LogMirror | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as LogMirror;
    if (!j || j.v !== 1 || typeof j.session !== 'string' || !Array.isArray(j.entries)) return null;
    return { v: 1, session: j.session, startedAt: typeof j.startedAt === 'number' ? j.startedAt : 0, acked: typeof j.acked === 'number' ? j.acked : 0, entries: j.entries.filter((e) => e && typeof e.seq === 'number' && typeof e.msg === 'string') };
  } catch {
    return null;
  }
}

/**
 * Serialises a mirror, dropping the oldest entries until it fits `maxBytes` (localStorage counts
 * characters). The first `pinned` entries (the header and the first errors) are kept, unless they
 * alone do not fit.
 */
export function serializeMirror(m: LogMirror, maxEntries: number = LIMITS.mirrorEntries, maxBytes: number = LIMITS.mirrorBytes, pinned = 0): string {
  let head = m.entries.slice(0, pinned);
  let entries = m.entries.slice(pinned).slice(-Math.max(1, maxEntries - head.length));
  for (;;) {
    const s = JSON.stringify({ ...m, entries: [...head, ...entries] });
    if (s.length <= maxBytes) return s;
    if (entries.length > 1) entries = entries.slice(Math.max(1, Math.floor(entries.length / 4)));
    else if (head.length > 1) head = head.slice(0, Math.floor(head.length / 2));
    else return s;
  }
}

/** Reads a mirror from storage (any session). */
export function readMirror(store: KeyValueStore | null, session: string): LogMirror | null {
  if (!store) return null;
  try {
    return parseMirror(store.getItem(MIRROR_PREFIX + session));
  } catch {
    return null;
  }
}

/**
 * Removes all but the `keep` most recent session mirrors. The `protect`ed ones (this session, other
 * open windows, the crashed session) are always kept, on top of `keep`.
 */
export function pruneMirrors(store: KeyValueStore, keep: number = LIMITS.mirrorSessions, protect: string[] = []): void {
  try {
    const found: { key: string; session: string; startedAt: number }[] = [];
    for (const k of store.keys()) {
      if (!k.startsWith(MIRROR_PREFIX)) continue;
      const m = parseMirror(store.getItem(k));
      if (!m) {
        store.removeItem(k);
        continue;
      }
      found.push({ key: k, session: m.session, startedAt: m.startedAt });
    }
    found.sort((a, b) => b.startedAt - a.startedAt);
    let n = 0;
    for (const f of found) {
      if (protect.includes(f.session)) continue;
      if (n < keep) n++;
      else store.removeItem(f.key);
    }
  } catch {
    /* best effort */
  }
}

// ---------------------------------------------------------------------------
// Logger
// ---------------------------------------------------------------------------

export interface LoggerOptions {
  storage?: KeyValueStore | null;
  transport?: LogTransport | null;
  now?: () => number;
  startedAt?: number;
}

type Timer = ReturnType<typeof setTimeout>;

export class Logger {
  readonly session: string;
  readonly startedAt: number;
  private readonly storage: KeyValueStore | null;
  private readonly transport: LogTransport | null;
  private readonly now: () => number;
  private ring: LogEntry[] = [];
  private seq = 0;
  /** Entries of this session not yet acknowledged by the backend (≤ LIMITS.queue, ≤ queueBurst while it answers). */
  private queue: LogEntry[] = [];
  private dropped = 0;
  /** Of `dropped`: left out while the backend answered (a burst), not while it was unreachable. */
  private droppedBurst = 0;
  /** Entries the backend refused (too large, malformed) and that were left out. */
  private refused = 0;
  /** The header and the first warnings/errors: never trimmed from the ring, the queue or the mirror. */
  private pinned = new Set<LogEntry>();
  private pinnedAlerts = 0;
  private acked = 0;
  /** Unacknowledged entries of earlier sessions (from their mirrors), shipped first. */
  private reship: { session: string; entries: LogEntry[] }[] = [];
  private inWrite = false;
  private shipping: Promise<void> | null = null;
  private backoffMs = 0;
  private nextShipAt = 0;
  private mirrorDirty = false;
  private lastMirrorAt = 0;
  private mirrorTimer: Timer | null = null;
  private shipTimer: Timer | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private repeat: { key: string; t: number; count: number; level: LogLevel; source: string } | null = null;
  private listeners = new Set<(e: LogEntry) => void>();
  /** Failures in a row (diagnostics for tests / the viewer). */
  shipFailures = 0;

  constructor(session: string, opts: LoggerOptions = {}) {
    this.session = session;
    this.storage = opts.storage ?? null;
    this.transport = opts.transport ?? null;
    this.now = opts.now ?? (() => Date.now());
    this.startedAt = opts.startedAt ?? this.now();
  }

  debug(source: LogSource, msg: unknown, data?: unknown): void {
    this.write('debug', source, msg, data);
  }
  info(source: LogSource, msg: unknown, data?: unknown): void {
    this.write('info', source, msg, data);
  }
  warn(source: LogSource, msg: unknown, data?: unknown): void {
    this.write('warn', source, msg, data);
  }
  error(source: LogSource, msg: unknown, data?: unknown): void {
    this.write('error', source, msg, data);
  }

  /**
   * Adds an entry. `data` may be an Error (its stack is kept) or `{ ...data, stack }`.
   * Re-entrant calls (a console.warn from inside the logger) are dropped, so a failing logger
   * can never loop. Never throws.
   */
  write(level: LogLevel, source: LogSource, msg: unknown, data?: unknown, opts: { stack?: string; kind?: 'header' } = {}): LogEntry | null {
    if (this.inWrite) return null;
    this.inWrite = true;
    try {
      const t = this.now();
      const text = cleanText(msg, LIMITS.msg);
      let stack = opts.stack ? truncate(opts.stack, LIMITS.stack) : undefined;
      let payload = data;
      if (payload instanceof Error) {
        stack ??= stackOf(payload);
        payload = { error: `${payload.name}: ${cleanText(payload.message, 1000)}` };
      } else if (payload && typeof payload === 'object' && 'stack' in (payload as object) && typeof (payload as { stack?: unknown }).stack === 'string') {
        stack ??= truncate((payload as { stack: string }).stack, LIMITS.stack);
        const { stack: _s, ...rest } = payload as Record<string, unknown>;
        payload = Object.keys(rest).length ? rest : undefined;
      }
      // the same message again right away: count it instead of storing it again
      const key = `${level}|${source}|${text}`;
      if (!opts.kind && this.repeat && this.repeat.key === key && t - this.repeat.t < LIMITS.repeatMs) {
        this.repeat.count++;
        this.repeat.t = t;
        return null;
      }
      this.flushRepeat();
      const e: LogEntry = { seq: ++this.seq, t, level, source: cleanText(source, 32) || 'app', msg: text };
      if (stack) e.stack = stack;
      const d = boundedData(payload);
      if (d !== undefined) e.data = d;
      if (opts.kind) e.kind = opts.kind;
      this.push(e);
      if (!opts.kind) this.repeat = { key, t, count: 0, level, source: e.source };
      if (levelAtLeast(level, 'warn')) this.flushMirrorSoon(true);
      else this.mirrorDirty = true;
      if (level === 'error') this.shipSoon(0);
      return e;
    } catch {
      return null;
    } finally {
      this.inWrite = false;
    }
  }

  private flushRepeat(): void {
    const r = this.repeat;
    this.repeat = null;
    if (!r || r.count <= 0) return;
    this.push({ seq: ++this.seq, t: r.t, level: r.level, source: r.source, msg: `(the message above repeated ${r.count} more time${r.count === 1 ? '' : 's'})` });
  }

  private push(e: LogEntry, opts: { uncapped?: boolean } = {}): void {
    if (e.kind === 'header' || ((e.level === 'warn' || e.level === 'error') && this.pinnedAlerts < LIMITS.pinAlerts && !opts.uncapped)) {
      this.pinned.add(e);
      if (e.kind !== 'header') this.pinnedAlerts++;
    }
    this.ring.push(e);
    if (this.ring.length > LIMITS.ring) trimKeepingPinned(this.ring, LIMITS.ring, this.pinned);
    if (this.transport) {
      this.queue.push(e);
      if (!opts.uncapped) this.capQueue();
    }
    for (const f of this.listeners) {
      try {
        f(e);
      } catch {
        /* a viewer must not break logging */
      }
    }
  }

  /**
   * Keeps the queue within its cap: ≤ 2000 while the backend answers (a burst ships in batches),
   * ≤ 500 while it does not. The oldest entries that are not pinned go first.
   */
  private capQueue(): void {
    const up = this.shipFailures === 0;
    const cap = up ? LIMITS.queueBurst : LIMITS.queue;
    if (this.queue.length <= cap) return;
    const n = trimKeepingPinned(this.queue, cap, this.pinned);
    this.dropped += n;
    if (up) this.droppedBurst += n;
  }

  /** The ring (oldest first). */
  entries(): LogEntry[] {
    return this.ring.slice();
  }

  /** Live updates (the viewer); returns the unsubscribe function. */
  subscribe(f: (e: LogEntry) => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  /** Entries waiting for the backend (tests / diagnostics). */
  pendingCount(): number {
    return this.queue.length + this.reship.reduce((n, r) => n + r.entries.length, 0);
  }

  droppedCount(): number {
    return this.dropped;
  }

  ackedSeq(): number {
    return this.acked;
  }

  /** Imports entries logged before this logger existed (the inert pre-install ring). */
  adopt(early: LogEntry[]): void {
    for (const e of early) this.push({ ...e, seq: ++this.seq });
    if (early.length) this.mirrorDirty = true;
  }

  // ------------------------------------------------------------------ mirror

  /** Writes the mirror to localStorage now. */
  flushMirror(): void {
    if (!this.storage) return;
    this.flushRepeat();
    this.mirrorDirty = false;
    this.lastMirrorAt = this.now();
    // the newest entries, after the pinned ones that are older than them (the root cause of a cascade)
    const tail = this.ring.slice(-LIMITS.mirrorEntries);
    const tailStart = tail.length ? tail[0].seq : Infinity;
    const head = this.ring.filter((e) => e.seq < tailStart && this.pinned.has(e));
    const m: LogMirror = { v: 1, session: this.session, startedAt: this.startedAt, acked: this.acked, entries: [...head, ...tail] };
    let s = serializeMirror(m, LIMITS.mirrorEntries, LIMITS.mirrorBytes, head.length);
    try {
      this.storage.setItem(MIRROR_PREFIX + this.session, s);
    } catch {
      // quota: try a smaller mirror once, then give up silently (never log from here)
      try {
        s = serializeMirror(m, Math.floor(LIMITS.mirrorEntries / 3), Math.floor(LIMITS.mirrorBytes / 3), Math.min(head.length, 10));
        this.storage.setItem(MIRROR_PREFIX + this.session, s);
      } catch {
        /* ignore */
      }
    }
  }

  private flushMirrorSoon(urgent: boolean): void {
    if (!this.storage) return;
    this.mirrorDirty = true;
    const gap = this.now() - this.lastMirrorAt;
    if (urgent && gap >= LIMITS.mirrorUrgentGapMs) {
      this.flushMirror();
      return;
    }
    if (this.mirrorTimer) return;
    this.mirrorTimer = setTimeout(() => {
      this.mirrorTimer = null;
      if (this.mirrorDirty) this.flushMirror();
    }, urgent ? LIMITS.mirrorUrgentGapMs : LIMITS.mirrorMs);
  }

  // ------------------------------------------------------------------ shipping

  /**
   * Queues the unacknowledged entries of earlier sessions (from their localStorage mirrors) for
   * shipping. `skip`: sessions not to touch (this one, other open tabs: they ship their own).
   */
  queueReship(skip: string[] = []): number {
    if (!this.storage || !this.transport) return 0;
    let n = 0;
    try {
      for (const k of this.storage.keys()) {
        if (!k.startsWith(MIRROR_PREFIX)) continue;
        const m = parseMirror(this.storage.getItem(k));
        if (!m || m.session === this.session || skip.includes(m.session)) continue;
        const entries = m.entries.filter((e) => e.seq > m.acked);
        if (!entries.length) continue;
        if (this.reship.some((r) => r.session === m.session)) continue;
        this.reship.push({ session: m.session, entries });
        n += entries.length;
      }
    } catch {
      /* best effort */
    }
    if (n) this.shipSoon(0);
    return n;
  }

  /** Sessions whose unacknowledged entries are being re-shipped. */
  reshipSessions(): string[] {
    return this.reship.map((r) => r.session);
  }

  private markMirrorAcked(session: string, seq: number): void {
    if (!this.storage) return;
    if (session === this.session) {
      this.mirrorDirty = true;
      return;
    }
    const m = readMirror(this.storage, session);
    if (!m || m.acked >= seq) return;
    m.acked = seq;
    try {
      this.storage.setItem(MIRROR_PREFIX + session, serializeMirror(m));
    } catch {
      /* ignore */
    }
  }

  /** Takes the next batch (≤ 200 entries, ≤ 400 KB of JSON in UTF-8) from the front of `list`. */
  private static batchOf(list: LogEntry[]): LogEntry[] {
    const out: LogEntry[] = [];
    let bytes = 64;
    for (const e of list) {
      const sz = utf8Length(JSON.stringify(e)) + 1;
      if (out.length && (out.length >= LIMITS.batchEntries || bytes + sz > LIMITS.batchBytes)) break;
      out.push(e);
      bytes += sz;
    }
    return out;
  }

  /**
   * Sends the next batch of `list` and returns the entries it is done with. A batch the backend
   * refuses outright (400 / 413 / 422: too large or malformed; retrying would never work) is
   * halved; a single refused entry is left out (counted). Other failures throw (backoff).
   */
  private async sendNext(transport: LogTransport, session: string, list: LogEntry[]): Promise<LogEntry[]> {
    let batch = Logger.batchOf(list);
    for (;;) {
      try {
        await transport.send(session, batch);
        return batch;
      } catch (e) {
        const st = e && typeof e === 'object' ? (e as { status?: unknown }).status : undefined;
        if (st !== 400 && st !== 413 && st !== 422) throw e;
        if (batch.length > 1) {
          batch = batch.slice(0, Math.ceil(batch.length / 2));
          continue;
        }
        this.refused++;
        return batch;
      }
    }
  }

  /** Ships soon (debounced); `delayMs` 0 = as soon as the backoff allows. */
  shipSoon(delayMs: number = LIMITS.shipMs): void {
    if (!this.transport) return;
    if (this.shipTimer) {
      if (delayMs > 0) return;
      clearTimeout(this.shipTimer);
    }
    const wait = Math.max(delayMs, this.nextShipAt - this.now(), 0);
    this.shipTimer = setTimeout(() => {
      this.shipTimer = null;
      void this.ship();
    }, wait);
  }

  /** Sends everything pending (earlier sessions first). Resolves when done or failed (never rejects). */
  ship(): Promise<void> {
    if (!this.transport) return Promise.resolve();
    if (this.shipping) return this.shipping;
    if (this.now() < this.nextShipAt) return Promise.resolve();
    this.flushRepeat();
    const transport = this.transport;
    this.shipping = (async () => {
      try {
        // Entries go out in sequence order and a batch is delivered whole or not at all, so "acked up
        // to the batch's last seq" is exact. The backend's own `acked` is not used to drop anything:
        // after a keepalive tail it may be ahead of a gap that still has to be filled.
        while (this.reship.length) {
          const r = this.reship[0];
          if (!r.entries.length) {
            this.reship.shift();
            continue;
          }
          const batch = await this.sendNext(transport, r.session, r.entries);
          r.entries = r.entries.slice(batch.length);
          this.markMirrorAcked(r.session, batch[batch.length - 1].seq);
          if (!r.entries.length) this.reship.shift();
        }
        this.noteLeftOut();
        while (this.queue.length) {
          const batch = await this.sendNext(transport, this.session, this.queue);
          // entries may have been added (or the oldest dropped) while the request ran
          const sent = new Set(batch);
          this.queue = this.queue.filter((e) => !sent.has(e));
          this.acked = Math.max(this.acked, batch[batch.length - 1].seq);
          this.markMirrorAcked(this.session, this.acked);
          // a refused entry while shipping: say so in this round
          if (this.refused) this.noteLeftOut();
        }
        this.backoffMs = 0;
        this.nextShipAt = 0;
        this.shipFailures = 0;
      } catch {
        this.shipFailures++;
        this.backoffMs = nextBackoff(this.backoffMs);
        this.nextShipAt = this.now() + this.backoffMs;
        this.capQueue(); // unreachable now: the smaller cap applies
        if (this.pendingCount()) this.shipSoon(this.backoffMs);
      } finally {
        this.shipping = null;
      }
    })();
    return this.shipping;
  }

  /** Adds a note for entries that were left out (uncapped: the note must not push out another). */
  private noteLeftOut(): void {
    const note = (msg: string) => this.push({ seq: ++this.seq, t: this.now(), level: 'warn', source: 'app', msg }, { uncapped: true });
    const were = (n: number) => `${n} earlier log entr${n === 1 ? 'y was' : 'ies were'}`;
    if (this.dropped > 0) {
      const burst = this.droppedBurst;
      const offline = this.dropped - burst;
      this.dropped = this.droppedBurst = 0;
      if (offline > 0) note(`${were(offline)} dropped while the log file could not be reached`);
      if (burst > 0) note(`${were(burst)} dropped during a burst of messages (the first warnings and errors were kept)`);
    }
    if (this.refused > 0) {
      const n = this.refused;
      this.refused = 0;
      note(`${were(n)} left out because the log file would not take ${n === 1 ? 'it' : 'them'} (too large)`);
    }
  }

  /** Current backoff (0 = none). */
  backoff(): number {
    return this.backoffMs;
  }

  /**
   * pagehide: flush the mirror, and send the newest unacknowledged entries that fit a keepalive
   * request (≤ 60 KB). Whatever is not acknowledged is re-shipped from the mirror next start.
   */
  onHide(): void {
    this.flushMirror();
    if (!this.transport || !this.queue.length) return;
    const tail: LogEntry[] = [];
    let bytes = 64;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const sz = utf8Length(JSON.stringify(this.queue[i])) + 1;
      if (bytes + sz > LIMITS.keepaliveBytes) break;
      tail.unshift(this.queue[i]);
      bytes += sz;
    }
    if (tail.length) void this.transport.send(this.session, tail, { keepalive: true }).catch(() => undefined);
  }

  /** Starts the periodic mirror flush + shipping. */
  start(): void {
    if (this.interval) return;
    this.interval = setInterval(() => {
      if (this.mirrorDirty || this.repeat?.count) this.flushMirror();
      if (this.queue.length || this.reship.length) {
        if (this.now() >= this.nextShipAt) void this.ship();
      }
    }, Math.min(LIMITS.shipMs, LIMITS.mirrorMs));
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    if (this.mirrorTimer) clearTimeout(this.mirrorTimer);
    if (this.shipTimer) clearTimeout(this.shipTimer);
    this.mirrorTimer = this.shipTimer = null;
  }
}

// ---------------------------------------------------------------------------
// The app-wide logger
// ---------------------------------------------------------------------------

let active = new Logger('s-early');

/** The logger in use (inert until installDiagnostics()). */
export function getLogger(): Logger {
  return active;
}

/** Installs the real logger (installDiagnostics); early entries move over. */
export function setActiveLogger(l: Logger): void {
  if (l === active) return;
  const early = active.entries();
  active.stop();
  active = l;
  l.adopt(early);
}

export const log = {
  debug: (source: LogSource, msg: unknown, data?: unknown) => void active.write('debug', source, msg, data),
  info: (source: LogSource, msg: unknown, data?: unknown) => void active.write('info', source, msg, data),
  warn: (source: LogSource, msg: unknown, data?: unknown) => void active.write('warn', source, msg, data),
  error: (source: LogSource, msg: unknown, data?: unknown) => void active.write('error', source, msg, data),
  /** This session's ring (oldest first). */
  entries: (): LogEntry[] => active.entries(),
  session: (): string => active.session,
};
