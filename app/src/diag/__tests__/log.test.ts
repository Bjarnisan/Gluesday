import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LIMITS,
  Logger,
  MIRROR_PREFIX,
  boundedData,
  cleanText,
  formatEntry,
  formatLog,
  log,
  nextBackoff,
  parseMirror,
  pruneMirrors,
  readMirror,
  sanitizeData,
  type KeyValueStore,
  type LogEntry,
  type LogTransport,
} from '../log';

function memStorage(opts: { onSet?: (k: string, v: string) => void } = {}): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      opts.onSet?.(k, v);
      map.set(k, v);
    },
    removeItem: (k) => void map.delete(k),
    keys: () => [...map.keys()],
  };
}

function fakeTransport() {
  const calls: { session: string; entries: LogEntry[]; keepalive: boolean }[] = [];
  const t = {
    calls,
    fail: false,
    acked: undefined as number | undefined,
    send: vi.fn(async (session: string, entries: LogEntry[], opts?: { keepalive?: boolean }) => {
      calls.push({ session, entries, keepalive: !!opts?.keepalive });
      if (t.fail) throw new Error('backend down');
      return t.acked;
    }),
  };
  return t as typeof t & LogTransport;
}

let clock = 1_800_000_000_000;
const now = () => clock;

beforeEach(() => {
  vi.useFakeTimers();
  clock = 1_800_000_000_000;
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('ring and mirror caps', () => {
  it('keeps the last 1000 entries in memory', () => {
    const l = new Logger('s-ring', { now });
    for (let i = 0; i < 1100; i++) {
      clock += 5000; // no repeat-collapsing
      l.info('app', `message ${i}`);
    }
    const e = l.entries();
    expect(e).toHaveLength(LIMITS.ring);
    expect(e[0].msg).toBe('message 100');
    expect(e[999].seq).toBe(1100);
  });

  it('the localStorage mirror keeps ≤ 300 entries and ≤ ~150 KB', () => {
    const st = memStorage();
    const l = new Logger('s-mir', { now, storage: st });
    for (let i = 0; i < 400; i++) {
      clock += 5000;
      l.info('app', `entry ${i}`, { blob: 'x'.repeat(1500) });
    }
    l.flushMirror();
    const raw = st.getItem(`${MIRROR_PREFIX}s-mir`)!;
    expect(raw.length).toBeLessThanOrEqual(LIMITS.mirrorBytes);
    const m = parseMirror(raw)!;
    expect(m.entries.length).toBeLessThanOrEqual(LIMITS.mirrorEntries);
    expect(m.entries.length).toBeGreaterThan(50);
    expect(m.entries[m.entries.length - 1].msg).toBe('entry 399');
  });

  it('warn and error flush the mirror right away; info waits for the timer', () => {
    const st = memStorage();
    const l = new Logger('s-now', { now, storage: st });
    l.info('app', 'quiet');
    expect(st.getItem(`${MIRROR_PREFIX}s-now`)).toBeNull();
    l.error('render', 'loud');
    expect(readMirror(st, 's-now')?.entries.map((e) => e.msg)).toEqual(['quiet', 'loud']);
  });

  it('a full storage never throws (smaller mirror, else silently nothing)', () => {
    const st = memStorage({
      onSet: () => {
        throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      },
    });
    const l = new Logger('s-full', { now, storage: st });
    expect(() => l.error('app', 'still fine')).not.toThrow();
    expect(l.entries()).toHaveLength(1);
  });

  it('keeps the 3 most recent session mirrors, plus the protected ones (critic F5)', () => {
    const st = memStorage();
    for (let i = 0; i < 6; i++) st.setItem(`${MIRROR_PREFIX}s-${i}`, JSON.stringify({ v: 1, session: `s-${i}`, startedAt: i * 1000, acked: 0, entries: [] }));
    st.setItem(`${MIRROR_PREFIX}broken`, '{');
    st.setItem('other.key', 'kept');
    // s-0: the crashed session, s-5: this one; other open windows would be protected as well
    pruneMirrors(st, 3, ['s-0', 's-5']);
    expect(st.keys().sort()).toEqual([`${MIRROR_PREFIX}s-0`, `${MIRROR_PREFIX}s-2`, `${MIRROR_PREFIX}s-3`, `${MIRROR_PREFIX}s-4`, `${MIRROR_PREFIX}s-5`, 'other.key']);
  });

  it('the mirror keeps the header and the first errors of a long cascade (critic E2E-4)', () => {
    const st = memStorage();
    const l = new Logger('s-cascade', { now, storage: st });
    l.write('info', 'app', 'Gluesday session s-cascade', undefined, { kind: 'header' });
    clock += 3000;
    l.error('render', 'the root cause');
    for (let i = 0; i < 1500; i++) {
      clock += 3000;
      l.info('app', `noise ${i}`);
    }
    l.flushMirror();
    const m = readMirror(st, 's-cascade')!;
    expect(m.entries[0].kind).toBe('header');
    expect(m.entries[1].msg).toBe('the root cause');
    expect(m.entries[m.entries.length - 1].msg).toBe('noise 1499');
    expect(m.entries.length).toBeLessThanOrEqual(LIMITS.mirrorEntries);
    // and the ring too
    expect(l.entries()[1].msg).toBe('the root cause');
    expect(l.entries()).toHaveLength(LIMITS.ring);
  });
});

describe('truncation and safe data', () => {
  it('strings ≤ 4 KB, data: URLs and blobs dropped, no project JSON', () => {
    expect(cleanText('a'.repeat(5000)).length).toBeLessThan(4200);
    const d = sanitizeData({
      long: 'b'.repeat(10_000),
      url: `data:image/png;base64,${'A'.repeat(500)}`,
      blob: new Blob(['12345'], { type: 'image/png' }),
      bytes: new Uint8Array(1234),
      fn: () => 1,
      project: { name: 'Card', layers: [1, 2, 3], canvas: { w: 1 }, assets: {} },
    }) as Record<string, unknown>;
    expect((d.long as string).length).toBeLessThan(4200);
    expect(d.url).toBe('[data URL, 522 chars]');
    expect(d.blob).toBe('[blob image/png, 5 bytes]');
    expect(d.bytes).toBe('[1234 bytes]');
    expect('fn' in d).toBe(false);
    expect(d.project).toBe('[project “Card”, 3 pieces]');
  });

  it('data URLs inside messages are cut out', () => {
    const m = cleanText(`img failed: data:image/jpeg;base64,${'Q'.repeat(3000)} end`);
    expect(m).toBe('img failed: [data URL, 3023 chars] end');
  });

  it('deep, wide and circular data stays small', () => {
    const o: Record<string, unknown> = { a: { b: { c: { d: { e: { f: 1 } } } } } };
    o.self = o;
    o.wide = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]));
    o.list = Array.from({ length: 100 }, (_, i) => i);
    const d = sanitizeData(o) as Record<string, Record<string, unknown>>;
    expect(d.self).toBe('[circular]');
    expect(Object.keys(d.wide)).toHaveLength(31);
    expect((d.list as unknown as unknown[]).length).toBe(21);
    expect(JSON.stringify(boundedData({ x: 'y'.repeat(3000), z: 'w'.repeat(3000) })).length).toBeLessThan(LIMITS.dataBytes + 100);
  });

  it('an Error as data keeps its stack on the entry', () => {
    const l = new Logger('s-err', { now });
    const e = new Error('boom');
    l.error('app', 'failed', e);
    const [x] = l.entries();
    expect(x.stack).toContain('boom');
    expect(x.data).toEqual({ error: 'Error: boom' });
  });
});

describe('recursion guard', () => {
  it('logging from inside the logger is dropped, never loops', () => {
    const l = new Logger('s-rec', { now });
    let calls = 0;
    l.subscribe(() => {
      calls++;
      l.error('app', 'from a listener'); // re-entrant
    });
    l.warn('app', 'outer');
    expect(calls).toBe(1);
    expect(l.entries().map((e) => e.msg)).toEqual(['outer']);
  });

  it('a storage that logs while writing cannot loop', () => {
    let l: Logger;
    const st = memStorage({ onSet: () => l.warn('app', 'storage complains') });
    l = new Logger('s-rec2', { now, storage: st });
    l.error('app', 'first');
    expect(l.entries().map((e) => e.msg)).toEqual(['first']);
  });

  it('the inert app-wide log never throws', () => {
    expect(() => log.error('app', 'before install', { a: 1 })).not.toThrow();
    expect(log.entries().some((e) => e.msg === 'before install')).toBe(true);
  });
});

describe('shipping: batching, backoff, drops, acks, re-ship', () => {
  it('backoff doubles from 2 s up to 60 s', () => {
    const seq: number[] = [];
    let b = 0;
    for (let i = 0; i < 8; i++) seq.push((b = nextBackoff(b)));
    expect(seq).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
  });

  it('sends in order, ≤ 200 per request, and the backend acknowledges', async () => {
    const t = fakeTransport();
    const st = memStorage();
    const l = new Logger('s-ship', { now, storage: st, transport: t });
    for (let i = 0; i < 450; i++) {
      clock += 3000;
      l.info('app', `n${i}`);
    }
    await l.ship();
    expect(t.calls.map((c) => c.entries.length)).toEqual([200, 200, 50]);
    expect(t.calls.flatMap((c) => c.entries.map((e) => e.seq))).toEqual(Array.from({ length: 450 }, (_, i) => i + 1));
    expect(l.pendingCount()).toBe(0);
    expect(l.ackedSeq()).toBe(450);
    l.flushMirror();
    expect(readMirror(st, 's-ship')?.acked).toBe(450);
  });

  it('while the backend is down: keeps ≤ 500, backs off, then reports the dropped ones', async () => {
    const t = fakeTransport();
    t.fail = true;
    const l = new Logger('s-down', { now, transport: t });
    l.info('app', 'first');
    await l.ship();
    expect(l.backoff()).toBe(2000);
    // backed off: no request until the backoff has passed
    await l.ship();
    expect(t.calls).toHaveLength(1);
    clock += 2000;
    await l.ship();
    expect(l.backoff()).toBe(4000);
    for (let i = 0; i < 600; i++) {
      clock += 3000;
      l.info('app', `queued ${i}`);
    }
    expect(l.pendingCount()).toBe(LIMITS.queue);
    expect(l.droppedCount()).toBe(101);
    t.fail = false;
    clock += 60_000;
    t.calls.length = 0;
    await l.ship();
    const sent = t.calls.flatMap((c) => c.entries);
    expect(sent[0].msg).toBe('queued 100');
    expect(sent[sent.length - 1].msg).toMatch(/^101 earlier log entries were dropped/);
    expect(l.backoff()).toBe(0);
    expect(l.pendingCount()).toBe(0);
  });

  it('a synchronous burst while the backend answers: nothing lost up to 2000, the header and first errors always kept (critic E2E-4)', async () => {
    const t = fakeTransport();
    const l = new Logger('s-burst', { now, transport: t });
    l.write('info', 'app', 'Gluesday session s-burst', undefined, { kind: 'header' });
    l.error('render', 'first error: the root cause');
    for (let i = 0; i < 2500; i++) l.warn('render', `cascade ${i}`);
    await l.ship();
    const sent = t.calls.flatMap((c) => c.entries);
    expect(sent[0].kind).toBe('header');
    expect(sent[1].msg).toBe('first error: the root cause');
    // the first 30 warnings/errors are pinned (the error + cascade 0-28); the 502 oldest of the rest went
    expect(sent.some((e) => e.msg === 'cascade 28')).toBe(true);
    expect(sent.some((e) => e.msg === 'cascade 29')).toBe(false);
    expect(sent.some((e) => e.msg === 'cascade 530')).toBe(false);
    expect(sent.some((e) => e.msg === 'cascade 531')).toBe(true);
    expect(sent.some((e) => e.msg === 'cascade 2499')).toBe(true);
    expect(sent[sent.length - 1].msg).toBe('502 earlier log entries were dropped during a burst of messages (the first warnings and errors were kept)');
    expect(sent.length).toBeGreaterThanOrEqual(LIMITS.queueBurst);
  });

  it('batches and the keepalive tail are sized in UTF-8 bytes (critic F6)', () => {
    const t = fakeTransport();
    t.fail = true;
    const l = new Logger('s-utf8', { now, transport: t });
    for (let i = 0; i < 100; i++) {
      clock += 3000;
      l.info('app', `wide ${i}`, { pad: 'æøå☃'.repeat(500) }); // 2-3 bytes each
    }
    l.onHide();
    const c = t.calls[t.calls.length - 1];
    expect(new TextEncoder().encode(JSON.stringify(c.entries)).length).toBeLessThanOrEqual(LIMITS.keepaliveBytes);
    expect(c.entries[c.entries.length - 1].msg).toBe('wide 99');
  });

  it('a batch the backend refuses (413) is split, and a single refused entry is left out with a note (critic F6)', async () => {
    const t = fakeTransport();
    const sizes: number[] = [];
    t.send.mockImplementation(async (session: string, entries: LogEntry[]) => {
      t.calls.push({ session, entries, keepalive: false });
      sizes.push(entries.length);
      if (entries.length > 2 || entries.some((e) => e.msg === 'poison')) throw Object.assign(new Error('log upload failed (413)'), { status: 413 });
      return undefined;
    });
    const l = new Logger('s-413', { now, transport: t });
    for (let i = 0; i < 4; i++) l.info('app', `ok ${i}`);
    l.info('app', 'poison');
    l.info('app', 'after');
    await l.ship();
    expect(l.pendingCount()).toBe(0);
    expect(l.backoff()).toBe(0);
    const delivered = t.calls.filter((c) => c.entries.length <= 2 && !c.entries.some((e) => e.msg === 'poison')).flatMap((c) => c.entries.map((e) => e.msg));
    expect(delivered.slice(0, 4)).toEqual(['ok 0', 'ok 1', 'ok 2', 'ok 3']);
    expect(delivered).toContain('after');
    expect(delivered.some((m) => /^1 earlier log entry was left out because the log file would not take it/.test(m))).toBe(true);
  });

  it('an error ships right away (when not backed off)', async () => {
    const t = fakeTransport();
    const l = new Logger('s-urgent', { now, transport: t });
    l.error('render', 'crash!');
    await vi.advanceTimersByTimeAsync(0);
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].entries[0].msg).toBe('crash!');
  });

  it('the next start re-ships what the crashed session never delivered, once', async () => {
    const st = memStorage();
    const down = fakeTransport();
    const a = new Logger('s-crashed', { now, storage: st, transport: down, startedAt: clock });
    a.info('app', 'delivered 1');
    clock += 3000;
    a.info('app', 'delivered 2');
    await a.ship();
    clock += 3000;
    down.fail = true;
    a.warn('render', 'the last moments');
    clock += 3000;
    a.error('render', 'it broke');
    await a.ship();
    a.flushMirror();
    a.stop();
    expect(readMirror(st, 's-crashed')?.acked).toBe(2);
    // a new page load
    const up = fakeTransport();
    const b = new Logger('s-next', { now, storage: st, transport: up });
    expect(b.queueReship(['s-next'])).toBe(2);
    await b.ship();
    const re = up.calls.find((c) => c.session === 's-crashed');
    expect(re?.entries.map((e) => e.msg)).toEqual(['the last moments', 'it broke']);
    expect(readMirror(st, 's-crashed')?.acked).toBe(4);
    expect(b.queueReship(['s-next'])).toBe(0);
  });

  it('does not re-ship sessions that are still open in another tab', () => {
    const st = memStorage();
    st.setItem(`${MIRROR_PREFIX}s-tab`, JSON.stringify({ v: 1, session: 's-tab', startedAt: 1, acked: 0, entries: [{ seq: 1, t: 1, level: 'info', source: 'app', msg: 'x' }] }));
    const b = new Logger('s-me', { now, storage: st, transport: fakeTransport() });
    expect(b.queueReship(['s-me', 's-tab'])).toBe(0);
  });

  it('pagehide sends the newest entries that fit a keepalive request (≤ 60 KB)', () => {
    const t = fakeTransport();
    t.fail = true;
    const l = new Logger('s-hide', { now, transport: t });
    for (let i = 0; i < 100; i++) {
      clock += 3000;
      l.info('app', `big ${i}`, { pad: 'p'.repeat(2000) });
    }
    l.onHide();
    const c = t.calls[t.calls.length - 1];
    expect(c.keepalive).toBe(true);
    expect(JSON.stringify(c.entries).length).toBeLessThanOrEqual(LIMITS.keepaliveBytes);
    expect(c.entries[c.entries.length - 1].msg).toBe('big 99');
    expect(c.entries.length).toBeGreaterThan(10);
  });
});

describe('repeats and formatting', () => {
  it('the same message again within 2 s is counted, not stored again', () => {
    const l = new Logger('s-rep', { now });
    for (let i = 0; i < 50; i++) {
      clock += 10;
      l.error('gl', 'shader failed');
    }
    clock += 10;
    l.info('app', 'something else');
    expect(l.entries().map((e) => e.msg)).toEqual(['shader failed', '(the message above repeated 49 more times)', 'something else']);
  });

  it('formatEntry: time, level, session, source, message, data, indented stack', () => {
    const t = new Date(2026, 11, 18, 21, 42, 3, 123).getTime();
    const e: LogEntry = { seq: 7, t, level: 'error', source: 'render', msg: 'It broke\nsecond line', data: { a: 1 }, stack: 'Error: It broke\n    at f (x.js:1:2)' };
    expect(formatEntry(e, 's-7f3k2a')).toBe(['2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  It broke  {"a":1}', '    second line', '    Error: It broke', '    at f (x.js:1:2)'].join('\n'));
    expect(formatEntry({ seq: 1, t, level: 'info', source: 'ui', msg: 'hi' }, 's-1')).toBe('2026-12-18 21:42:03.123  INFO   s-1  ui  hi');
    expect(formatEntry({ seq: 1, t, level: 'info', source: 'app', msg: 'session s-1 started · build x', kind: 'header' }, 's-1')).toBe('===== session s-1 started · build x =====');
    expect(formatLog([{ seq: 1, t, level: 'warn', source: 'io', msg: 'a' }, { seq: 2, t, level: 'debug', source: 'io', msg: 'b' }], 's-1').split('\n')).toHaveLength(2);
  });
});
