import { describe, expect, it } from 'vitest';
import {
  CRASH_LOOP_MS,
  MAX_SESSIONS,
  STALE_HIDDEN_MS,
  STALE_MS,
  STARTUP_GRACE_MS,
  assessPrevious,
  isCrashLoop,
  newSessionId,
  parseSessionMap,
  pruneSessions,
  withGoodbyes,
  type SessionMap,
  type SessionRecord,
} from '../session';

const NOW = 1_800_000_000_000;
const ME = 's-me0000';

function s(id: string, patch: Partial<SessionRecord> = {}): SessionRecord {
  return { id, startedAt: NOW - 600_000, lastBeat: NOW - 1_000, state: 'running', ...patch };
}

function map(...list: SessionRecord[]): SessionMap {
  return Object.fromEntries(list.map((x) => [x.id, x]));
}

describe('assessPrevious (heartbeat only: no Web Locks)', () => {
  it('a normal close is not a crash', () => {
    const a = assessPrevious(map(s(ME), s('s-a', { state: 'closed', lastBeat: NOW - 3_600_000 })), NOW, ME);
    expect(a.crash).toBeNull();
    expect(a.sessions['s-a'].state).toBe('closed');
  });

  it('running with no heartbeat for more than 20 s is a crash; a fresh heartbeat is another open tab', () => {
    const a = assessPrevious(map(s(ME), s('s-dead', { lastBeat: NOW - STALE_MS - 1 }), s('s-tab', { lastBeat: NOW - STALE_MS + 1000 })), NOW, ME);
    expect(a.crash?.session.id).toBe('s-dead');
    expect(a.crash?.stoppedAt).toBe(NOW - STALE_MS - 1);
    expect(a.sessions['s-dead']).toMatchObject({ state: 'crashed', reviewed: true });
    expect(a.alive).toEqual(['s-tab']);
    expect(a.sessions['s-tab']).toEqual(s('s-tab', { lastBeat: NOW - STALE_MS + 1000 }));
  });

  it('a hidden tab (throttled timers) gets 90 s before it counts as stopped', () => {
    const a = assessPrevious(map(s(ME), s('s-bg', { hidden: true, lastBeat: NOW - 60_000 })), NOW, ME);
    expect(a.crash).toBeNull();
    expect(a.alive).toEqual(['s-bg']);
    const b = assessPrevious(map(s(ME), s('s-bg', { hidden: true, lastBeat: NOW - STALE_HIDDEN_MS - 1 })), NOW, ME);
    expect(b.crash?.session.id).toBe('s-bg');
  });

  it('a session the error boundary marked crashed is reported with its reason and time', () => {
    const a = assessPrevious(map(s(ME), s('s-c', { state: 'crashed', crashReason: 'TypeError: boom', crashedAt: NOW - 5000, lastBeat: NOW - 6000 })), NOW, ME);
    expect(a.crash).toMatchObject({ reason: 'TypeError: boom', stoppedAt: NOW - 5000, loop: false, others: 0 });
  });

  it('reports only the most recent crash, once; all found crashes are marked reviewed', () => {
    const m = map(
      s(ME),
      s('s-old', { state: 'crashed', crashedAt: NOW - 90_000_000, startedAt: NOW - 90_100_000 }),
      s('s-new', { lastBeat: NOW - 120_000, startedAt: NOW - 200_000 }),
      s('s-seen', { state: 'crashed', reviewed: true, crashedAt: NOW - 10_000 }),
    );
    const a = assessPrevious(m, NOW, ME);
    expect(a.crash?.session.id).toBe('s-new');
    expect(a.crash?.others).toBe(1);
    expect(a.sessions['s-old'].reviewed).toBe(true);
    // the next start: nothing new to report
    const b = assessPrevious(a.sessions, NOW + 10_000, 's-next');
    expect(b.crash).toBeNull();
  });

  it('never reports the current session', () => {
    const a = assessPrevious(map(s(ME, { lastBeat: NOW - 999_999 })), NOW, ME);
    expect(a.crash).toBeNull();
    expect(a.sessions[ME].state).toBe('running');
  });
});

describe('assessPrevious with Web Locks (liveIds)', () => {
  it('a running session without its lock crashed even with a fresh heartbeat (renderer crash, reopened at once)', () => {
    const a = assessPrevious(map(s(ME), s('s-x', { lastBeat: NOW - 1500, startedAt: NOW - 60_000 })), NOW, ME, { liveIds: new Set([ME]) });
    expect(a.crash?.session.id).toBe('s-x');
  });

  it('a session holding its lock is another open tab even with an old (throttled) heartbeat', () => {
    const a = assessPrevious(map(s(ME), s('s-tab', { lastBeat: NOW - 10 * 60_000 })), NOW, ME, { liveIds: new Set([ME, 's-tab']) });
    expect(a.crash).toBeNull();
    expect(a.alive).toEqual(['s-tab']);
  });

  it('F9: a window still open on its crash screen is not reported (nor marked reviewed) by another window', () => {
    const a = assessPrevious(map(s(ME), s('s-cs', { state: 'crashed', crashedAt: NOW - 5000 })), NOW, ME, { liveIds: new Set([ME, 's-cs']) });
    expect(a.crash).toBeNull();
    expect(a.alive).toEqual(['s-cs']);
    expect(a.sessions['s-cs'].reviewed).toBeUndefined();
    // after its Reload (lock gone) the next start reports it
    const b = assessPrevious(a.sessions, NOW + 1000, 's-next', { liveIds: new Set(['s-next', ME]) });
    expect(b.crash?.session.id).toBe('s-cs');
  });

  it('F12: a frozen background tab that is gone was discarded by the browser: closed, not crashed', () => {
    const a = assessPrevious(map(s(ME), s('s-frozen', { frozen: true, hidden: true })), NOW, ME, { liveIds: new Set([ME]) });
    expect(a.crash).toBeNull();
    expect(a.sessions['s-frozen'].state).toBe('closed');
  });

  it('a session that only just started (lock maybe not registered yet) is given the benefit of the doubt', () => {
    const a = assessPrevious(map(s(ME), s('s-young', { startedAt: NOW - STARTUP_GRACE_MS + 500, lastBeat: NOW - 100 })), NOW, ME, { liveIds: new Set([ME]) });
    expect(a.crash).toBeNull();
    expect(a.alive).toEqual(['s-young']);
  });
});

describe('a tab closed while its page stood still (it never says goodbye)', () => {
  const live = new Set([ME]), still = new Map([['s-x', NOW - 700]]);
  const at = (patch: Partial<SessionRecord> = {}, opts: Parameters<typeof assessPrevious>[3] = {}) => assessPrevious(map(s(ME), s('s-x', patch)), NOW, ME, { liveIds: live, ...opts });

  it('was closed, not crashed; the same page without that note crashed', () => {
    const a = at({}, { still });
    expect(a.crash).toBeNull();
    expect(a.sessions['s-x']).toMatchObject({ state: 'closed', still: true, lastBeat: NOW - 700 });
    expect(at().crash?.session.id).toBe('s-x');
    expect(at({}, { still: new Map([['s-other', NOW]]) }).crash?.session.id).toBe('s-x');
  });

  it('without Web Locks too, once its heartbeat is old', () => {
    expect(at({ lastBeat: NOW - STALE_MS - 1 }, { still, liveIds: null }).crash).toBeNull();
    expect(at({ lastBeat: NOW - 1000 }, { still, liveIds: null }).alive).toEqual(['s-x']);
  });

  it('is a crash all the same when the tab came back, was short of memory, or had just restored a card', () => {
    expect(at({}, { still, sameTab: 's-x' }).crash?.session.id).toBe('s-x');
    expect(at({ lowMemory: true }, { still }).crash?.session.id).toBe('s-x');
    expect(at({ restoredAt: NOW - 20_000 }, { still }).crash).toMatchObject({ loop: true });
    expect(at({ state: 'crashed', crashReason: 'TypeError: boom', crashedAt: NOW - 5000 }, { still }).crash?.reason).toBe('TypeError: boom');
  });
});

describe('windows that close at the same moment', () => {
  it('one put the map back in which the other was still running: its own goodbye counts, so no crash is reported', () => {
    const m = map(s(ME), s('s-a'), s('s-b', { state: 'closed' }));
    expect(assessPrevious(m, NOW, ME, { liveIds: new Set([ME]) }).crash?.session.id).toBe('s-a');
    const a = assessPrevious(withGoodbyes(m, new Map([['s-a', NOW - 500], ['s-gone', NOW]])), NOW, ME, { liveIds: new Set([ME]) });
    expect(a.crash).toBeNull();
    expect(a.sessions['s-a']).toMatchObject({ state: 'closed', lastBeat: NOW - 500 });
    expect(a.sessions['s-gone']).toBeUndefined();
  });

  it('a window that showed its crash screen and was then closed is still a crash', () => {
    const m = withGoodbyes(map(s(ME), s('s-c', { state: 'crashed', crashedAt: NOW - 5000 })), new Map([['s-c', NOW]]));
    expect(assessPrevious(m, NOW, ME, { liveIds: new Set([ME]) }).crash?.session.id).toBe('s-c');
  });
});

describe('crash loop', () => {
  it('crashed less than 90 s after restoring an autosave', () => {
    expect(isCrashLoop(s('a', { state: 'crashed', restoredAt: NOW - 30_000, crashedAt: NOW }))).toBe(true);
    expect(isCrashLoop(s('a', { state: 'crashed', restoredAt: NOW - CRASH_LOOP_MS, crashedAt: NOW }))).toBe(false);
    expect(isCrashLoop(s('a', { state: 'crashed', crashedAt: NOW }))).toBe(false);
    // without markCrashed the last heartbeat is the stop time
    expect(isCrashLoop(s('a', { restoredAt: NOW - 20_000, lastBeat: NOW - 5_000 }))).toBe(true);
  });

  it('assessPrevious flags it', () => {
    const a = assessPrevious(map(s(ME), s('s-l', { lastBeat: NOW - 30_000, restoredAt: NOW - 70_000 })), NOW, ME);
    expect(a.crash?.loop).toBe(true);
    const b = assessPrevious(map(s(ME), s('s-l', { lastBeat: NOW - 30_000, restoredAt: NOW - 400_000 })), NOW, ME);
    expect(b.crash?.loop).toBe(false);
  });
});

describe('pruning and parsing', () => {
  it('keeps the last 10 sessions by start, plus this one and live ones', () => {
    const list = Array.from({ length: 15 }, (_, i) => s(`s-${i}`, { state: 'closed', startedAt: NOW - (15 - i) * 1000 }));
    const old = s('s-oldtab', { startedAt: NOW - 1e9, lastBeat: NOW - 100 });
    const a = assessPrevious(map(...list, old, s(ME, { startedAt: NOW })), NOW, ME, { liveIds: new Set([ME, 's-oldtab']) });
    const ids = Object.keys(a.sessions);
    expect(ids).toContain(ME);
    expect(ids).toContain('s-oldtab');
    expect(ids.filter((id) => id !== ME && id !== 's-oldtab')).toHaveLength(MAX_SESSIONS);
    expect(ids).not.toContain('s-0');
    expect(ids).toContain('s-14');
    expect(Object.keys(pruneSessions(map(...list), 3)).sort()).toEqual(['s-12', 's-13', 's-14']);
  });

  it('ignores broken localStorage content', () => {
    expect(parseSessionMap('not json')).toEqual({});
    expect(parseSessionMap('[1,2]')).toEqual({});
    expect(parseSessionMap(JSON.stringify({ a: { id: 'a' }, b: s('b'), c: s('x') }))).toEqual({ b: s('b') });
  });

  it('session ids are short and random', () => {
    const a = newSessionId();
    expect(a).toMatch(/^s-[a-z0-9]{6}$/);
    expect(new Set(Array.from({ length: 50 }, newSessionId)).size).toBe(50);
  });
});
