// The sheets of the page's first picture are measured together, when the page has been put together (sizeAtStart.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import main from '../../main.tsx?raw';

const flushed = vi.hoisted(() => ({ now: false }));
vi.mock('react-dom', () => ({ flushSync: (f: () => void) => ((flushed.now = true), f(), (flushed.now = false)) }));

let watchers: { tell: () => void; seen: unknown[]; over: boolean }[] = [];
const fresh = async () => (vi.resetModules(), import('./sizeAtStart'));
const el = (n: string) => ({ n }) as unknown as Element;

describe('the sheets of the first picture', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    watchers = [];
    vi.stubGlobal('ResizeObserver', class {
      me: (typeof watchers)[number];
      constructor(tell: () => void) { watchers.push((this.me = { tell, seen: [], over: false })); }
      observe(e: unknown) { this.me.seen.push(e); }
      disconnect() { this.me.over = true; }
    });
  });
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

  it('are measured in one go, in the turn after React has put the page together, and drawn to their size at once', async () => {
    const s = await fresh(), log: string[] = [];
    s.beginPage();
    s.soonAfter();
    await vi.advanceTimersToNextTimerAsync(); // (React has not had its turn yet: it waits for it)
    expect(s.notLaidOut()).toBe(true);
    expect(s.atPageStart(el('a'), () => log.push(`a ${flushed.now}`))).toBe(true);
    expect(s.atPageStart(el('b'), () => log.push(`b ${flushed.now}`))).toBe(true);
    expect(log).toEqual([]);
    await vi.runAllTimersAsync();
    expect(log).toEqual(['a true', 'b true']);
    expect(s.notLaidOut()).toBe(false);
    expect(watchers[0].over).toBe(true);
    // (one that comes later measures itself)
    expect(s.atPageStart(el('c'), () => log.push('c'))).toBe(false);
    watchers[0].tell();
    expect(log).toHaveLength(2);
  });

  it('before the browser paints, where that comes first; not one that is gone again', async () => {
    const s = await fresh(), log: string[] = [], gone = el('gone');
    s.beginPage();
    s.atPageStart(el('a'), () => log.push('a'));
    s.atPageStart(gone, () => log.push('gone'));
    s.notAnyMore(gone);
    expect(watchers[0].seen).toHaveLength(2);
    watchers[0].tell();
    expect(log).toEqual(['a']);
    s.soonAfter();
    await vi.runAllTimersAsync();
    expect(log).toEqual(['a']);
  });

  it('a page with none of them, and a browser that cannot tell: each measures itself as ever', async () => {
    const s = await fresh();
    expect(s.atPageStart(el('a'), () => {})).toBe(false); // (not the page's first picture: a test, a page of its own)
    s.beginPage();
    s.soonAfter();
    await vi.runAllTimersAsync();
    expect([s.notLaidOut(), s.atPageStart(el('a'), () => {})]).toEqual([false, false]);
    vi.stubGlobal('ResizeObserver', undefined);
    const old = await fresh();
    old.beginPage();
    expect(old.atPageStart(el('a'), () => {})).toBe(false);
  });

  it('the page says when it begins; where the drawing programs are kept the canvas is opened in the turn before', () => {
    expect(main).toMatch(/beginPage\(\);\n\s+root\.render\([\s\S]*?\);\n\s+soonAfter\(\);/);
    expect(main).toMatch(/programsKept\(\)\) \{\n\s+setTimeout\(\(\) => \(startEarly\(\), void setTimeout\(show, 0\)\), 0\);/);
  });
});
