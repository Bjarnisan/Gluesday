import { describe, expect, it } from 'vitest';
import { entriesToRecords, filterRecords, mergeLogRecords, parseLogLines, recordsToText } from '../logSource';
import type { LogEntry } from '../log';

const t = (s: number) => new Date(2026, 11, 18, 21, 42, s, 0).getTime();
const S = 's-7f3k2a';

describe('log viewer: file + browser copy', () => {
  it('parses the file format into records (stacks belong to their line)', () => {
    const r = parseLogLines([
      `===== session ${S} started 2026-12-18 21:42:00 · build 0.1.0 · Edge 143 · 1920x1080@1.25 =====`,
      `2026-12-18 21:42:01.000  INFO   ${S}  io  opened “Card”`,
      `2026-12-18 21:42:02.000  ERROR  ${S}  render  It broke`,
      '    Error: It broke',
      '    at f (x.js:1:2)',
      `2026-12-18 21:42:03.000  WARNING  ${S}  app  python-style level`,
    ]);
    expect(r.map((x) => x.level)).toEqual(['HEADER', 'INFO', 'ERROR', 'WARN']);
    expect(r[0].session).toBe(S);
    expect(r[2].rest).toEqual(['    Error: It broke', '    at f (x.js:1:2)']);
    expect(r[2].source).toBe('render');
  });

  it('merges: the file first, plus the lines only the browser had (a crash the backend never heard of), in time order', () => {
    const file = parseLogLines([`===== session ${S} started 2026-12-18 21:42:00 · build x =====`, `2026-12-18 21:42:01.000  INFO   ${S}  io  opened “Card”`]);
    const entries: LogEntry[] = [
      { seq: 1, t: t(0), level: 'info', source: 'app', msg: `session ${S} started 2026-12-18 21:42:00 · build x`, kind: 'header' },
      { seq: 2, t: t(1), level: 'info', source: 'io', msg: 'opened “Card”' },
      { seq: 3, t: t(5), level: 'error', source: 'render', msg: 'last words', stack: 'Error: last words\n  at g (y.js:3:4)' },
    ];
    const merged = mergeLogRecords(file, entriesToRecords(entries, S));
    expect(merged.map((r) => r.level)).toEqual(['HEADER', 'INFO', 'ERROR']);
    expect(merged.map((r) => r.origin)).toEqual(['both', 'both', 'browser']);
    expect(merged[2].rest).toEqual(['    Error: last words', '    at g (y.js:3:4)']);
    expect(recordsToText(merged).split('\n')).toHaveLength(5);
  });

  it('the same line twice in one millisecond shows twice; lines that share a long prefix are not merged (critic E2E-5)', () => {
    const entries: LogEntry[] = [
      { seq: 1, t: t(1), level: 'warn', source: 'render', msg: 'A texture could not be loaded: photo-1.png' },
      { seq: 2, t: t(1), level: 'warn', source: 'render', msg: 'A texture could not be loaded: photo-2.png' },
      { seq: 3, t: t(1), level: 'info', source: 'app', msg: 'tick' },
      { seq: 4, t: t(1), level: 'info', source: 'app', msg: 'tick' },
    ];
    // browser only
    expect(mergeLogRecords([], entriesToRecords(entries, S))).toHaveLength(4);
    // the file has the first three; the browser all four: the second "tick" is browser-only
    const fileLines = entriesToRecords(entries.slice(0, 3), S).map((r) => r.head);
    const m = mergeLogRecords(parseLogLines(fileLines), entriesToRecords(entries, S));
    expect(m).toHaveLength(4);
    expect(m.map((r) => r.origin)).toEqual(['both', 'both', 'both', 'browser']);
  });

  it('works with no file at all (backend down)', () => {
    const entries: LogEntry[] = [{ seq: 1, t: t(1), level: 'warn', source: 'gl', msg: 'WebGL context lost' }];
    const m = mergeLogRecords([], entriesToRecords(entries, S));
    expect(m).toHaveLength(1);
    expect(m[0].head).toBe(`2026-12-18 21:42:01.000  WARN   ${S}  gl  WebGL context lost`);
  });

  it('level filter keeps the header', () => {
    const r = parseLogLines([
      `===== session ${S} started 2026-12-18 21:42:00 =====`,
      `2026-12-18 21:42:01.000  DEBUG  ${S}  perf  memory`,
      `2026-12-18 21:42:02.000  WARN   ${S}  perf  slow`,
      `2026-12-18 21:42:03.000  ERROR  ${S}  app  bad`,
    ]);
    expect(filterRecords(r, 'all')).toHaveLength(4);
    expect(filterRecords(r, 'warn').map((x) => x.level)).toEqual(['HEADER', 'WARN', 'ERROR']);
    expect(filterRecords(r, 'error').map((x) => x.level)).toEqual(['HEADER', 'ERROR']);
  });
});
