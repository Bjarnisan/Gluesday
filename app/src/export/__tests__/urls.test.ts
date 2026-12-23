/** The object URLs of a send dialog: all revoked on closing, and none made (so none left behind) after it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { urlList } from '../urls';

let live: Set<string>;
beforeEach(() => {
  live = new Set();
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const u = `blob:test/${++n}`;
    live.add(u);
    return u;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void live.delete(u));
});
afterEach(() => vi.restoreAllMocks());

describe('urlList', () => {
  it('gives a URL while open and revokes every one on closing', () => {
    const l = urlList();
    const a = l.add(new Blob(['a']));
    const b = l.add(new Blob(['b']));
    expect([a, b].every((u) => u !== null && live.has(u))).toBe(true);
    l.close();
    expect(live.size).toBe(0);
  });

  it('a file finished after closing gets no URL: nothing to leak, nothing to download', () => {
    const l = urlList();
    l.close();
    expect(l.add(new Blob(['late']))).toBeNull();
    expect(live.size).toBe(0);
  });

  it('opens again (a remount)', () => {
    const l = urlList();
    l.close();
    l.open();
    expect(live.has(l.add(new Blob(['c']))!)).toBe(true);
    l.close();
    expect(live.size).toBe(0);
  });
});
