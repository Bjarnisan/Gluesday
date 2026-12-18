/**
 * The stored form of the choice and how a session picks its first level (docs/SIMPLE_INTERFACE.md section 2, A6, A12):
 * normalization of anything stored, the order ?level > stored > Simple, blocked and missing storage, and that reading never writes.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEVEL,
  LEVEL_PREFS_VERSION,
  LEVEL_STORAGE_KEY,
  levelFromSearch,
  normalizeLevelPrefs,
  readStoredLevel,
  resolveInitialLevel,
  serializeLevelPrefs,
  writeStoredLevel,
  type LevelStorage,
} from '../levelPrefs';

/** A storage that remembers what was read and written. */
function fake(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const log = { reads: [] as string[], writes: [] as [string, string][] };
  const s: LevelStorage = {
    getItem: (k) => {
      log.reads.push(k);
      return data.has(k) ? data.get(k)! : null;
    },
    setItem: (k, v) => {
      log.writes.push([k, v]);
      data.set(k, v);
    },
  };
  return { s, log, data };
}
const blocked: LevelStorage = {
  getItem: () => {
    throw new Error('SecurityError: storage is blocked');
  },
  setItem: () => {
    throw new Error('SecurityError: storage is blocked');
  },
};

describe('normalizeLevelPrefs', () => {
  it('keeps a good stored value (text or already parsed)', () => {
    expect(normalizeLevelPrefs('{"v":1,"level":"all"}')).toEqual({ v: 1, level: 'all' });
    expect(normalizeLevelPrefs('{"v":1,"level":"simple"}')).toEqual({ v: 1, level: 'simple' });
    expect(normalizeLevelPrefs({ v: 1, level: 'all' })).toEqual({ v: 1, level: 'all' });
  });

  it('garbage, a wrong version and a missing field all become Simple', () => {
    const bad: unknown[] = [undefined, null, '', 'all', 'simple', '{', '[]', 'null', '42', 7, true, [], ['all'], {}, { v: 1 }, { level: 'all' }, { v: 2, level: 'all' }, { v: '1', level: 'all' }, { v: 1, level: 'ALL' }, { v: 1, level: 'more' }, { v: 1, level: 3 }, '{"v":0,"level":"all"}', '{"v":2,"level":"all"}'];
    for (const b of bad) expect(normalizeLevelPrefs(b), JSON.stringify(b)).toEqual({ v: LEVEL_PREFS_VERSION, level: 'simple' });
  });

  it('always returns the current version, and the default is Simple', () => {
    expect(LEVEL_PREFS_VERSION).toBe(1);
    expect(DEFAULT_LEVEL).toBe('simple');
    expect(normalizeLevelPrefs('{"v":1,"level":"all","extra":1}')).toEqual({ v: 1, level: 'all' });
  });

  it('serialize and normalize round-trip, in the documented shape', () => {
    expect(serializeLevelPrefs('all')).toBe('{"v":1,"level":"all"}');
    expect(serializeLevelPrefs('simple')).toBe('{"v":1,"level":"simple"}');
    for (const l of ['simple', 'all'] as const) expect(normalizeLevelPrefs(serializeLevelPrefs(l)).level).toBe(l);
    expect(LEVEL_STORAGE_KEY).toBe('gluesday.ui.level');
  });
});

describe('levelFromSearch', () => {
  it('reads ?level=simple|all, any case, with other parameters around it', () => {
    expect(levelFromSearch('?level=all')).toBe('all');
    expect(levelFromSearch('level=simple')).toBe('simple');
    expect(levelFromSearch('?demo=1&level=ALL&ids=fixed')).toBe('all');
    expect(levelFromSearch('?level=%20Simple%20')).toBe('simple');
  });

  it('anything else is no choice', () => {
    for (const q of ['', '?', '?level=', '?level=more', '?level=1', '?lvl=all', '?demo=1']) expect(levelFromSearch(q), q).toBeNull();
  });
});

describe('resolveInitialLevel: ?level, then the stored value, then Simple', () => {
  it('?level wins over what is stored', () => {
    const { s } = fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('all') });
    expect(resolveInitialLevel('?level=simple', s)).toBe('simple');
    const f2 = fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('simple') });
    expect(resolveInitialLevel('?level=all', f2.s)).toBe('all');
  });

  it('then the stored value', () => {
    expect(resolveInitialLevel('', fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('all') }).s)).toBe('all');
    expect(resolveInitialLevel('?demo=1', fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('simple') }).s)).toBe('simple');
  });

  it('then Simple: a first run, garbage, a wrong version', () => {
    expect(resolveInitialLevel('', fake().s)).toBe('simple');
    expect(resolveInitialLevel('', fake({ [LEVEL_STORAGE_KEY]: 'nonsense' }).s)).toBe('simple');
    expect(resolveInitialLevel('', fake({ [LEVEL_STORAGE_KEY]: '{"v":9,"level":"all"}' }).s)).toBe('simple');
  });

  it('?ids=fixed implies nothing (A6: product code never looks at it)', () => {
    expect(resolveInitialLevel('?demo=1&ids=fixed', fake().s)).toBe('simple');
    expect(resolveInitialLevel('?ids=fixed', fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('simple') }).s)).toBe('simple');
  });

  it('blocked storage (reads throw) falls back to Simple, and ?level still works', () => {
    expect(resolveInitialLevel('', blocked)).toBe('simple');
    expect(readStoredLevel(blocked)).toBe('simple');
    expect(resolveInitialLevel('?level=all', blocked)).toBe('all');
  });

  it('no storage at all (null) is Simple', () => {
    expect(resolveInitialLevel('', null)).toBe('simple');
    expect(readStoredLevel(null)).toBe('simple');
    expect(resolveInitialLevel('?level=all', null)).toBe('all');
  });

  it('never writes: not for ?level, not for a stored value, not for a first run', () => {
    for (const q of ['?level=all', '?level=simple', '', '?ids=fixed']) {
      const f = fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('all') });
      resolveInitialLevel(q, f.s);
      expect(f.log.writes, q).toEqual([]);
    }
    const first = fake();
    resolveInitialLevel('?level=all', first.s);
    expect(first.data.size).toBe(0);
  });

  it('reads only its own key', () => {
    const f = fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('all'), 'ui-theme': 'kraft' });
    resolveInitialLevel('', f.s);
    expect(f.log.reads).toEqual([LEVEL_STORAGE_KEY]);
  });
});

describe('writeStoredLevel', () => {
  it('writes the one key in the versioned shape', () => {
    const f = fake();
    expect(writeStoredLevel('all', f.s)).toBe(true);
    expect(f.log.writes).toEqual([[LEVEL_STORAGE_KEY, '{"v":1,"level":"all"}']]);
    expect(readStoredLevel(f.s)).toBe('all');
  });

  it('a refused write is swallowed (returns false), and so is missing storage', () => {
    expect(writeStoredLevel('all', blocked)).toBe(false);
    expect(writeStoredLevel('all', null)).toBe(false);
  });
});
