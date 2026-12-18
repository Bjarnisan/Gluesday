/**
 * Where the log viewer gets its lines: the backend's log file (GET /api/log?session=…) merged with
 * the browser's own copy (this session's ring, or an earlier session's localStorage mirror), so it
 * works when the backend is down or never got a crash's last lines. Parsing/merging is pure (tested).
 */
import { formatLog, getLogger, readMirror, webStorage, type LogEntry } from './log';

export type RecordLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL' | 'HEADER' | 'OTHER';

export interface LogRecord {
  /** Dedupe key (time + level + source + start of the message). */
  key: string;
  /** 2026-12-18 21:42:03.123 ('' when unknown). */
  ts: string;
  level: RecordLevel;
  session: string;
  source: string;
  /** The first line as written. */
  head: string;
  /** Indented continuation lines (stack), as written. */
  rest: string[];
  /** Where it came from: the log file, the browser's copy, or both. */
  origin: 'file' | 'browser' | 'both';
}

const LINE_RE = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3})\s+(DEBUG|INFO|WARN(?:ING)?|ERROR|CRITICAL)\s+(\S+)\s+(\S+)\s+(.*)$/;
const HEADER_RE = /^=====\s.*\bsession\s+(\S+).*?(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)?/;

function normLevel(l: string): RecordLevel {
  const u = l.toUpperCase();
  if (u === 'WARNING') return 'WARN';
  return (['DEBUG', 'INFO', 'WARN', 'ERROR', 'CRITICAL'] as const).includes(u as 'INFO') ? (u as RecordLevel) : 'OTHER';
}

/** Groups log-file lines into records (a record = a first line + its indented lines). */
export function parseLogLines(lines: readonly string[], origin: LogRecord['origin'] = 'file'): LogRecord[] {
  const out: LogRecord[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (/^\s/.test(line) && out.length) {
      out[out.length - 1].rest.push(line);
      continue;
    }
    const m = LINE_RE.exec(line);
    if (m) {
      const [, ts, lvl, session, source, msg] = m;
      const level = normLevel(lvl);
      // the whole line: two different lines in the same millisecond must both show
      out.push({ key: `${ts}|${level}|${source}|${msg.trimEnd()}`, ts, level, session, source, head: line, rest: [], origin });
      continue;
    }
    const h = HEADER_RE.exec(line);
    if (h) {
      const sess = h[1];
      const ts = /(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/.exec(line)?.[1];
      out.push({ key: `header|${sess}`, ts: ts ? `${ts}.000` : '', level: 'HEADER', session: sess, source: '', head: line, rest: [], origin });
      continue;
    }
    out.push({ key: `other|${out.length}|${line.slice(0, 60)}`, ts: out.length ? out[out.length - 1].ts : '', level: 'OTHER', session: '', source: '', head: line, rest: [], origin });
  }
  return out;
}

/** The browser's entries as records (formatted exactly like the backend writes them). */
export function entriesToRecords(entries: readonly LogEntry[], session: string): LogRecord[] {
  if (!entries.length) return [];
  return parseLogLines(formatLog(entries, session).split('\n'), 'browser');
}

/**
 * File records + the browser records the file doesn't have, in time order. Only the file and the
 * browser's copy are matched against each other, one for one: the same line logged twice (in the
 * same millisecond) shows twice.
 */
export function mergeLogRecords(file: readonly LogRecord[], browser: readonly LogRecord[]): LogRecord[] {
  const unmatched = new Map<string, LogRecord[]>();
  const out: LogRecord[] = [];
  for (const r of file) {
    const c = { ...r, rest: [...r.rest] };
    const l = unmatched.get(r.key);
    if (l) l.push(c);
    else unmatched.set(r.key, [c]);
    out.push(c);
  }
  for (const r of browser) {
    const hit = unmatched.get(r.key)?.shift();
    if (hit) {
      hit.origin = 'both';
      continue;
    }
    out.push({ ...r, rest: [...r.rest] });
  }
  // stable: same-time records keep file order, header first
  return out
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.level === 'HEADER' ? -1 : 0) - (b.r.level === 'HEADER' ? -1 : 0) || (a.r.ts < b.r.ts ? -1 : a.r.ts > b.r.ts ? 1 : a.i - b.i))
    .map((x) => x.r);
}

export type LevelFilter = 'all' | 'warn' | 'error';

export function filterRecords(records: readonly LogRecord[], f: LevelFilter): LogRecord[] {
  if (f === 'all') return records.slice();
  const ok = f === 'error' ? ['ERROR', 'CRITICAL', 'HEADER'] : ['WARN', 'ERROR', 'CRITICAL', 'HEADER'];
  return records.filter((r) => ok.includes(r.level));
}

export function recordsToText(records: readonly LogRecord[]): string {
  return records.map((r) => [r.head, ...r.rest].join('\n')).join('\n');
}

// ---------------------------------------------------------------------------
// Fetching (browser)
// ---------------------------------------------------------------------------

export type BackendLogState = 'ok' | 'offline' | 'old';

export interface SessionLog {
  session: string;
  records: LogRecord[];
  /** Absolute path of app.log as the backend reports it (null: backend offline). */
  path: string | null;
  folder: string | null;
  backend: BackendLogState;
  /** Records only the browser had (never reached the file). */
  browserOnly: number;
}

/** This session's ring, or an earlier session's localStorage mirror. */
export function browserEntries(session: string): LogEntry[] {
  const lg = getLogger();
  if (session === lg.session) return lg.entries();
  try {
    return readMirror(webStorage(typeof localStorage !== 'undefined' ? localStorage : null), session)?.entries ?? [];
  } catch {
    return [];
  }
}

async function getJson(url: string, timeoutMs = 8000): Promise<{ state: BackendLogState; json: unknown }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (r.status === 404 || r.status === 405) return { state: 'old', json: null };
    if (!r.ok) return { state: 'offline', json: null };
    return { state: 'ok', json: await r.json() };
  } catch {
    return { state: 'offline', json: null };
  } finally {
    clearTimeout(t);
  }
}

function linesOf(j: unknown): string[] {
  const l = j && typeof j === 'object' ? (j as { lines?: unknown }).lines : null;
  if (Array.isArray(l)) return l.map(String).flatMap((s) => s.split(/\r?\n/));
  if (typeof l === 'string') return l.split(/\r?\n/);
  return [];
}

function strOf(j: unknown, k: string): string | null {
  const v = j && typeof j === 'object' ? (j as Record<string, unknown>)[k] : null;
  return typeof v === 'string' && v ? v : null;
}

/** The log of one session: the file's lines merged with the browser's copy. */
export async function loadSessionLog(session: string, opts: { tail?: number } = {}): Promise<SessionLog> {
  const tail = opts.tail ?? 5000;
  const { state, json } = await getJson(`/api/log?session=${encodeURIComponent(session)}&tail=${tail}`);
  const file = state === 'ok' ? parseLogLines(linesOf(json)) : [];
  const browser = entriesToRecords(browserEntries(session), session);
  const records = mergeLogRecords(file, browser);
  return { session, records, path: strOf(json, 'path'), folder: strOf(json, 'folder'), backend: state, browserOnly: records.filter((r) => r.origin === 'browser').length };
}

/** The AI helper's own log tail (server.log, plus crash.log / console.err.log when present). */
export async function loadServerLog(tail = 2000): Promise<{ lines: string[]; path: string | null; folder: string | null; backend: BackendLogState }> {
  const { state, json } = await getJson(`/api/log?file=server&tail=${tail}`);
  return { lines: state === 'ok' ? linesOf(json) : [], path: strOf(json, 'path'), folder: strOf(json, 'folder'), backend: state };
}

/** Opens the log file / the AI helper's log / the folder on the computer (POST /api/log/open). */
export async function openLogFile(which: 'app' | 'server' | 'folder'): Promise<{ ok: boolean; message?: string }> {
  try {
    const r = await fetch('/api/log/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ which }), cache: 'no-store' });
    if (r.ok) return { ok: true };
    if (r.status === 404 || r.status === 405) return { ok: false, message: 'The AI helper is an older version that cannot open the log yet. Restart it with start.bat.' };
    if (r.status === 501) return { ok: false, message: 'Opening files is only possible on Windows.' };
    if (r.status >= 500 && r.status !== 501) return { ok: false, message: "The AI helper isn't running, so the log file can't be opened. Use “Save as .txt” instead." };
    return { ok: false, message: 'The AI helper would not open the log right now. Use “Save as .txt” instead.' };
  } catch {
    return { ok: false, message: "The AI helper isn't running, so the log file can't be opened. Use “Save as .txt” instead." };
  }
}

/** Download fallback (backend offline). */
export function downloadText(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
