import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_HISTORY_KEEP_REMOVED_PREF_KEY, FILE_HISTORY_PREF_KEY } from '../format';
import {
  getFileHistorySteps,
  getHistoryPrefs,
  getKeepRemovedPictures,
  parseFileHistorySteps,
  parseKeepRemovedPictures,
  setFileHistorySteps,
  setKeepRemovedPictures,
  subscribeHistoryPrefs,
} from '../prefs';

class MemStorage {
  data = new Map<string, string>();
  failWrites = false;
  getItem(k: string): string | null {
    return this.data.has(k) ? (this.data.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(k, String(v));
  }
  removeItem(k: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.delete(k);
  }
}

describe('preference parsing (contract D5, D5b)', () => {
  it('steps: missing or junk is 150, the choices pass', () => {
    expect(parseFileHistorySteps(null)).toBe(150);
    expect(parseFileHistorySteps(undefined)).toBe(150);
    expect(parseFileHistorySteps('')).toBe(150);
    expect(parseFileHistorySteps('0')).toBe(0);
    expect(parseFileHistorySteps('20')).toBe(20);
    expect(parseFileHistorySteps('150')).toBe(150);
    expect(parseFileHistorySteps('50')).toBe(50);
    expect(parseFileHistorySteps('33')).toBe(150);
    expect(parseFileHistorySteps('fifty')).toBe(150);
  });
  it('keep removed photos is off by default; only "1" turns it on', () => {
    expect(parseKeepRemovedPictures(null)).toBe(false);
    expect(parseKeepRemovedPictures('1')).toBe(true);
    expect(parseKeepRemovedPictures('yes')).toBe(false);
    expect(parseKeepRemovedPictures('0')).toBe(false);
  });
});

describe('prefs with localStorage', () => {
  let store: MemStorage;
  beforeEach(() => {
    store = new MemStorage();
    vi.stubGlobal('localStorage', store);
  });
  afterEach(() => {
    store.failWrites = false;
    setFileHistorySteps(150);
    setKeepRemovedPictures(false);
    vi.unstubAllGlobals();
  });

  it('reads and writes the documented keys', () => {
    expect(getFileHistorySteps()).toBe(150);
    expect(getKeepRemovedPictures()).toBe(false);
    setFileHistorySteps(50);
    expect(store.getItem(FILE_HISTORY_PREF_KEY)).toBe('50');
    expect(getFileHistorySteps()).toBe(50);
    setFileHistorySteps(0);
    expect(getFileHistorySteps()).toBe(0);
    setKeepRemovedPictures(true);
    expect(store.getItem(FILE_HISTORY_KEEP_REMOVED_PREF_KEY)).toBe('1');
    expect(getKeepRemovedPictures()).toBe(true);
    setKeepRemovedPictures(false);
    expect(store.getItem(FILE_HISTORY_KEEP_REMOVED_PREF_KEY)).toBeNull();
    expect(getKeepRemovedPictures()).toBe(false);
  });

  it('ignores values that are not a choice', () => {
    setFileHistorySteps(20);
    setFileHistorySteps(33);
    setFileHistorySteps(-1);
    expect(getFileHistorySteps()).toBe(20);
  });

  it('junk in storage reads as the defaults', () => {
    store.setItem(FILE_HISTORY_PREF_KEY, 'lots');
    store.setItem(FILE_HISTORY_KEEP_REMOVED_PREF_KEY, 'true');
    expect(getFileHistorySteps()).toBe(150);
    expect(getKeepRemovedPictures()).toBe(false);
  });

  it('subscribe: called on each change, not on a no-op, and unsubscribes', () => {
    const fn = vi.fn();
    const off = subscribeHistoryPrefs(fn);
    setFileHistorySteps(20);
    setKeepRemovedPictures(true);
    setKeepRemovedPictures(true);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    setFileHistorySteps(150);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('getHistoryPrefs keeps its identity until a value changes', () => {
    const a = getHistoryPrefs();
    expect(getHistoryPrefs()).toBe(a);
    setFileHistorySteps(50);
    const b = getHistoryPrefs();
    expect(b).not.toBe(a);
    expect(b).toEqual({ steps: 50, keepRemovedPictures: false });
  });

  it('a storage that refuses writes keeps the value for this session', () => {
    store.failWrites = true;
    setFileHistorySteps(50);
    expect(getFileHistorySteps()).toBe(50);
    expect(store.getItem(FILE_HISTORY_PREF_KEY)).toBeNull();
  });
});

describe('prefs without storage', () => {
  it('no localStorage means the defaults, and nothing throws', () => {
    vi.stubGlobal('localStorage', undefined);
    try {
      expect(getFileHistorySteps()).toBe(150);
      expect(getKeepRemovedPictures()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('a localStorage getter that throws means the defaults', () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      expect(getFileHistorySteps()).toBe(150);
      expect(getKeepRemovedPictures()).toBe(false);
    } finally {
      if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
