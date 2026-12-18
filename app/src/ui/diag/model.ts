/** Pure helpers for the Crash log viewer and the crash screen's inline log (tested). */
import type { LogRecord } from '../../diag/logSource';
import type { SessionRecord } from '../../diag/session';
import { clockTime } from './text';

export interface LineParts {
  /** "21:42:03.123" ('' when the line has no time). */
  time: string;
  /** Full date and time, for the tooltip. */
  stamp: string;
  level: string;
  source: string;
  msg: string;
}

const HEAD_RE = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3})\s+(DEBUG|INFO|WARN(?:ING)?|ERROR|CRITICAL)\s+(\S+)\s+(\S+)\s+(.*)$/;

/** Splits a record's first line into columns for display (the raw line is kept for copying). */
export function splitHead(head: string): LineParts | null {
  const m = HEAD_RE.exec(head);
  if (!m) return null;
  const [, date, time, level, , source, msg] = m;
  return { time, stamp: `${date} ${time}`, level: level === 'WARNING' ? 'WARN' : level, source, msg };
}

/** CSS class for a record's level. */
export function levelClass(level: string): string {
  switch (level) {
    case 'ERROR':
    case 'CRITICAL':
      return 'is-error';
    case 'WARN':
    case 'WARNING':
      return 'is-warn';
    case 'DEBUG':
      return 'is-debug';
    case 'HEADER':
      return 'is-header';
    default:
      return '';
  }
}

/** A raw (AI helper) log line's class: Python levels and tracebacks. */
export function rawLineClass(line: string): string {
  if (/^=====/.test(line)) return 'is-header';
  if (/\b(ERROR|CRITICAL|Traceback|Fatal Python error|Windows fatal exception)\b/.test(line)) return 'is-error';
  if (/\bWARN(ING)?\b/.test(line)) return 'is-warn';
  if (/\bDEBUG\b/.test(line)) return 'is-debug';
  return '';
}

export interface LogCounts {
  lines: number;
  errors: number;
  warnings: number;
}

export function countRecords(records: readonly LogRecord[]): LogCounts {
  let errors = 0;
  let warnings = 0;
  for (const r of records) {
    if (r.level === 'ERROR' || r.level === 'CRITICAL') errors++;
    else if (r.level === 'WARN') warnings++;
  }
  return { lines: records.length, errors, warnings };
}

/** "312 lines · 2 errors · 4 warnings" */
export function countsText(c: LogCounts): string {
  const n = (k: number, w: string) => `${k.toLocaleString('en-GB')} ${w}${k === 1 ? '' : 's'}`;
  return [n(c.lines, 'line'), c.errors ? n(c.errors, 'error') : null, c.warnings ? n(c.warnings, 'warning') : null].filter(Boolean).join(' · ');
}

/** Session picker label. */
export function sessionLabel(s: Pick<SessionRecord, 'id' | 'startedAt' | 'state'>, me: string | null, crashed: string | null | undefined, now: number = Date.now()): string {
  if (s.id === me) return 'This session';
  if (s.id === crashed) return 'Last session (closed unexpectedly)';
  const how = s.state === 'crashed' ? 'closed unexpectedly' : s.state === 'closed' ? 'closed normally' : 'still open';
  return `Started ${clockTime(s.startedAt, now)} (${how})`;
}

/** Index of the last error record, or -1. */
export function lastErrorIndex(records: readonly LogRecord[]): number {
  for (let i = records.length - 1; i >= 0; i--) if (records[i].level === 'ERROR' || records[i].level === 'CRITICAL') return i;
  return -1;
}

/** The records to draw: the last `cap` of them (the viewer never draws more than that at once). */
export function visibleSlice<T>(items: readonly T[], cap: number): { shown: T[]; hidden: number } {
  const start = Math.max(0, items.length - cap);
  return { shown: items.slice(start), hidden: start };
}
