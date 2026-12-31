/** An edit that is still being worked out is written before anything that could come in between; only picking a piece may go on meanwhile. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anyUnfinished, finishNow, unfinished, whenFinished } from '../unfinished';

/** As much of a page as the presses need. */
class El {
  constructor(readonly marks: Record<string, string>, readonly inside: El | null = null, readonly is = '') {}
  getAttribute(k: string): string | null { return this.marks[k] ?? null; }
  closest(): El | null { return this.marks['data-unfinished-ok'] !== undefined ? this : (this.inside?.closest() ?? null); }
  matches(q: string): boolean { return !!this.is && q.includes(this.is); }
}
let heard: Map<string, (e: unknown) => void>;
beforeEach(() => {
  heard = new Map();
  vi.stubGlobal('Element', El);
  vi.stubGlobal('window', { addEventListener: (k: string, f: (e: unknown) => void) => heard.set(k, f), removeEventListener: (k: string) => heard.delete(k) });
  vi.stubGlobal('document', { visibilityState: 'visible' });
});
afterEach(() => (finishNow(), vi.unstubAllGlobals()));
const one = (log: string[], name: string) => { let end!: () => void; const over = unfinished(() => log.push(name), new Promise<void>((r) => (end = r))); return () => (over(), end()); };

describe('an edit that is still worked out', () => {
  it('is written at once by a press on anything but the card, a key, or leaving the page', () => {
    const card = new El({ 'data-unfinished-ok': 'card' }), match = new El({ 'data-unfinished-ok': 'all' });
    const waits: [string, object][] = [
      ['pointerdown', { target: new El({}, card, '.viewport-canvas') }], ['pointerdown', { target: card }], ['click', { target: new El({}, card, '[data-handle]') }],
      ['pointerdown', { target: new El({}, match) }], ['keydown', { key: 'Shift' }], ['visibilitychange', {}],
    ];
    const does: [string, object][] = [
      // (the strip of pages lies over the card too)
      ['pointerdown', { target: new El({}, card, 'button') }], ['pointerdown', { target: new El({}) }], ['click', { target: new El({}) }], ['keydown', { key: 'z' }], ['paste', { target: card }],
      ['beforeunload', {}], ['pagehide', {}],
    ];
    for (const [list, writes] of [[waits, 0], [does, 1]] as const)
      for (const [type, e] of list) {
        const log: string[] = [];
        one(log, 'burn');
        heard.get(type)!({ type, ...e });
        expect(log.length, `${type} ${JSON.stringify(e)}`).toBe(writes);
        finishNow();
      }
  });

  it('is written in the order the edits were made, once, and nothing listens when there is none', async () => {
    const log: string[] = [], first = one(log, 'first');
    one(log, 'second');
    expect(heard.size).toBeGreaterThan(5);
    first();
    expect(anyUnfinished()).toBe(true);
    one(log, 'third');
    finishNow();
    finishNow();
    expect(log).toEqual(['second', 'third']);
    expect([anyUnfinished(), heard.size]).toEqual([false, 0]);
    await whenFinished();
  });
});
