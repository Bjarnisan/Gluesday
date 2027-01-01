/** A start that was killed in its first seconds is noticed at the next one (diag/startMark.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterGoodStart, readStartMarks, reportOf, withMark, type ComingCard, type StartMark } from '../startMark';
import type { CrashReport, SessionRecord, SessionState } from '../session';

const session = (id: string, more: Partial<SessionRecord> = {}): SessionRecord => ({ id, startedAt: 1000, lastBeat: 1000, state: 'running', ...more });
const mark = (id: string, at: number, card: string | null = null): StartMark => ({ session: session(id), at, card });
const states = (o: Record<string, SessionState> = {}) => new Map(Object.entries(o));

describe('what the marks say', () => {
  it('one start that was cut short is only noted; the second in a row is told, once', () => {
    const one = readStartMarks([['s-1', mark('s-1', 10)]], undefined, 's-me', [], states({ 's-me': 'running' }));
    expect(one).toMatchObject({ over: ['s-1'], report: null });
    expect(one.failed).toHaveLength(1);
    const two = readStartMarks([['failed', one.failed], ['s-2', mark('s-2', 20, 'p1')]], one.failed, 's-me', [], states());
    expect(two.report?.session.id).toBe('s-2');
    expect(two.failed).toEqual([]);
  });

  it('a start that said goodbye, or is told as a crash the ordinary way, does not count, nor does a window that is still open', () => {
    const all = [['s-closed', mark('s-closed', 1)], ['s-crashed', mark('s-crashed', 2, 'p')], ['s-open', mark('s-open', 3)], ['s-me', mark('s-me', 4)]] as const;
    const r = readStartMarks(all, [mark('s-0', 0)], 's-me', ['s-open'], states({ 's-closed': 'closed', 's-crashed': 'crashed', 's-open': 'running' }));
    expect(r.over).toEqual(['s-closed', 's-crashed']);
    expect(r.report).toBeNull();
    expect(r.failed).toHaveLength(1);
    expect(r.known.map((m) => m.session.id)).toEqual(['s-crashed']);
  });

  it('several windows of one browser that was killed are one failed start', () => {
    const r = readStartMarks([['s-1', mark('s-1', 1)], ['s-2', mark('s-2', 5)], ['s-3', mark('s-3', 3)]], undefined, 's-me', [], states());
    expect(r.over).toHaveLength(3);
    expect(r.report).toBeNull();
    expect(r.failed.map((m) => m.session.id)).toEqual(['s-2']);
  });

  it('what is not a mark is cleared away and does no harm', () => {
    expect(readStartMarks([['s-1', 'x'], ['s-2', null], ['s-3', { at: 1 }]], { a: 1 }, 's-me', [], states())).toEqual({ over: ['s-1', 's-2', 's-3'], failed: [], report: null, known: [] });
  });

  it('an empty page that came up well does not end the row of a card that failed; a card that was drawn does', () => {
    const failed = [mark('s-1', 1), mark('s-2', 2, 'p1')];
    expect(afterGoodStart(failed, null).map((m) => m.card)).toEqual(['p1']);
    expect(afterGoodStart(failed, 'p2')).toEqual([]);
    expect(afterGoodStart(undefined, null)).toEqual([]);
  });

  it('is told like any other crash, as one that comes again if a card was being loaded', () => {
    expect(reportOf(mark('s-1', 5000, 'p'))).toMatchObject({ stoppedAt: 5000, loop: true, session: { id: 's-1', state: 'crashed', lastBeat: 5000 } });
    expect(reportOf(mark('s-1', 5000)).loop).toBe(false);
  });

  it('a crash told the ordinary way gets the card that was being loaded, unless its own marker is newer', () => {
    const step = (name: string, t: number) => ({ card: name, name, savedName: null, fileName: null, head: { id: null, label: null, at: null, depth: 0, redo: 0 }, did: { action: 'load' as const, label: null, t }, load: null });
    const crash = (t: number): CrashReport => ({ session: session('s-1', { state: 'crashed', step: step('before', t) }), stoppedAt: 4000, reason: 'x', loop: false, others: 0 });
    const m: StartMark = { session: session('s-1', { step: step('loaded', 5000), restoredAt: 5000, restoredFrom: 's-0' }), at: 5000, card: 'loaded' };
    const told = withMark(crash(2000), [m]);
    expect(told).toMatchObject({ loop: true, stoppedAt: 5000, session: { step: { name: 'loaded' }, restoredFrom: 's-0' } });
    expect(withMark(crash(6000), [m]).session.step?.name).toBe('before');
    expect(withMark(crash(2000), [])).toEqual(crash(2000));
  });
});

// ---- the whole way, over several starts ----------------------------------------------------------

/** What is on the disk: marks and session markers. A database only so far as startMark.ts uses it. */
const disk = { marks: new Map<string, unknown>(), local: new Map<string, string>() };
function fakeDb() {
  const later = (f: () => void) => queueMicrotask(f);
  const db = {
    createObjectStore: () => {},
    transaction: () => {
      const tx = { oncomplete: null as null | (() => void), commit() {}, objectStore: () => store };
      const ask = <T>(get: () => T) => {
        const r = { result: undefined as T | undefined, onsuccess: null as null | (() => void) };
        later(() => ((r.result = get()), r.onsuccess?.()));
        return r;
      };
      const store = {
        put: (v: unknown, k: string) => ask(() => void disk.marks.set(k, structuredClone(v))),
        delete: (k: string) => ask(() => void disk.marks.delete(k)),
        get: (k: string) => ask(() => disk.marks.get(k)),
        getAllKeys: () => ask(() => [...disk.marks.keys()].sort()),
        getAll: () => ask(() => [...disk.marks.keys()].sort().map((k) => disk.marks.get(k))),
      };
      setTimeout(() => tx.oncomplete?.(), 5);
      return tx;
    },
  };
  return { open: () => { const r = { result: db, onsuccess: null as null | (() => void), onupgradeneeded: null as null | (() => void) }; later(() => (r.onupgradeneeded?.(), r.onsuccess?.())); return r; } };
}

/** One page of the program in a browser. `kill` ends the browser at once: localStorage is as it was `written` last. */
async function start() {
  vi.resetModules();
  const on = new Map<string, ((e: unknown) => void)[]>(), mem = new Map(disk.local);
  const add = (k: string, f: (e: unknown) => void) => void on.set(k, [...(on.get(k) ?? []), f]);
  vi.stubGlobal('window', { addEventListener: add });
  vi.stubGlobal('document', { addEventListener: add, visibilityState: 'visible' });
  vi.stubGlobal('indexedDB', fakeDb());
  const held = new Set<string>();
  vi.stubGlobal('navigator', { locks: { request: (n: string) => (held.add(n), new Promise(() => {})), query: async () => ({ held: [...held].map((name) => ({ name })) }) } });
  vi.stubGlobal('localStorage', new Proxy({ getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  const s = await import('../session'), m = await import('../startMark');
  s.startSession();
  m.beginStartMark();
  const frames = new Set<() => void>(), look = { warming: false, building: 0, project: null as { id: string } | null };
  m.watchStart({ onFrame: (f) => (frames.add(f), () => frames.delete(f)), hasDrawn: () => true, getStatus: () => look, getProject: () => look.project, chipRests: async () => {} });
  await vi.advanceTimersByTimeAsync(20);
  const flush = () => (disk.local = new Map(mem));
  return {
    look,
    frame: () => frames.forEach((f) => f()),
    said: async () => { const p = m.lastStarts(), q = s.previousCrash(); await vi.advanceTimersByTimeAsync(50); return (await q) ?? (await p).crash; },
    load: async (id: string, kind: ComingCard['kind'] = 'open') => { const p = m.cardComing({ id, name: `Card ${id}`, layers: 3, savedName: id, fileName: null, kind, offset: 0, past: [], future: [] }); await vi.advanceTimersByTimeAsync(20); await p; look.project = { id }; },
    /** Closed or loaded anew by hand; `late`: the write of the mark no longer gets through. */
    close: async (late = false) => { const was = new Map(disk.marks); on.get('pagehide')!.forEach((f) => f({})); await vi.advanceTimersByTimeAsync(20); if (late) disk.marks = was; flush(); },
    flush,
  };
}

describe('from start to start', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    disk.marks.clear();
    disk.local.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const next = async () => { await vi.advanceTimersByTimeAsync(5000); return start(); };

  it('killed twice right after opening the card: the third start tells it, names the card, and tells it once', async () => {
    let p = await start();
    await p.load('p1');
    // (killed: nothing of localStorage is on the disk)
    p = await next();
    expect(await p.said()).toBeNull();
    p.frame(); // the empty page comes up well in between, as it does each time
    await vi.advanceTimersByTimeAsync(8000);
    await p.load('p1');
    p = await next();
    expect(await p.said()).toMatchObject({ loop: true, session: { step: { name: 'Card p1', savedName: 'p1', did: { action: 'load' } } } });
    await p.close();
    expect(await (await next()).said()).toBeNull();
  });

  it('closed or loaded anew at once, ever so often: no crash, also where the mark could not be taken away in time', async () => {
    for (const late of [false, true, true, false, true]) {
      const p = await next();
      expect(await p.said()).toBeNull();
      await p.load('p1');
      await p.close(late);
    }
    expect(await (await next()).said()).toBeNull();
    expect(disk.marks.get('failed') ?? []).toEqual([]);
  });

  it('a card that was drawn in between: the row begins anew', async () => {
    let p = await start();
    await p.load('p1');
    p = await next();
    await p.said();
    await p.load('p1');
    p.look.building = 2;
    p.frame();
    await vi.advanceTimersByTimeAsync(9000);
    expect([...disk.marks.keys()]).toHaveLength(2); // (not drawn whole yet)
    p.look.building = 0;
    p.frame();
    await vi.advanceTimersByTimeAsync(100);
    expect(disk.marks).toEqual(new Map([['failed', []]]));
    p = await next();
    await p.said();
    await p.load('p1');
    expect(await (await next()).said()).toBeNull();
  });

  it('drawn at once, the mark still stands until the ordinary marker is on the disk', async () => {
    const p = await start();
    await p.load('p1');
    p.frame();
    await vi.advanceTimersByTimeAsync(5000);
    expect(disk.marks.size).toBe(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(disk.marks.size).toBe(0);
  });

  it('a page that crashed while the browser went on is told the ordinary way, at once and once', async () => {
    let p = await start();
    await p.load('p1', 'restore');
    p.flush();
    p = await next();
    expect(await p.said()).not.toBeNull();
    await p.close();
    expect(await (await next()).said()).toBeNull();
  });

  it('without a database the start goes on', async () => {
    const p = await start();
    vi.stubGlobal('indexedDB', { open: () => ({}) });
    vi.resetModules();
    const s = await import('../session'), m = await import('../startMark');
    s.startSession();
    m.beginStartMark();
    let loaded = false;
    void m.cardComing({ id: 'p', name: 'p', layers: 1, savedName: null, fileName: null, kind: 'open', offset: 0, past: [], future: [] }).then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(2000);
    expect(loaded).toBe(true);
    void p;
  });
});
