/**
 * The level store (docs/SIMPLE_INTERFACE.md section 2): persists once per change, a peek never persists, a level change
 * clears the peeks, a failed write is swallowed, it announces on request, and it imports neither state/store nor model/skill.
 */
import { describe, expect, it } from 'vitest';
import { LEVEL_STORAGE_KEY, serializeLevelPrefs, type LevelStorage } from '../levelPrefs';
import { createLevelStore, levelAnnouncement } from '../levelStore';
import { readFolder, readSrc } from './nodeFs';

function fake(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: [string, string][] = [];
  const s: LevelStorage = {
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      writes.push([k, v]);
      data.set(k, v);
    },
  };
  return { s, writes, data };
}

describe('level store', () => {
  it('starts from the stored value, else Simple', () => {
    expect(createLevelStore({ storage: fake().s, initial: undefined }).getState().level).toBe('simple');
    expect(createLevelStore({ storage: fake({ [LEVEL_STORAGE_KEY]: serializeLevelPrefs('all') }).s }).getState().level).toBe('all');
    expect(createLevelStore({ storage: null }).getState().level).toBe('simple');
    expect(createLevelStore({ initial: 'all', storage: null }).getState().level).toBe('all');
  });

  it('persists once per change, under the one key, and not at start-up', () => {
    const f = fake();
    const st = createLevelStore({ storage: f.s });
    expect(f.writes).toEqual([]);
    st.getState().setLevel('all');
    expect(f.writes).toEqual([[LEVEL_STORAGE_KEY, '{"v":1,"level":"all"}']]);
    st.getState().setLevel('all'); // no change: no second write
    expect(f.writes).toHaveLength(1);
    st.getState().toggleLevel();
    expect(st.getState().level).toBe('simple');
    expect(f.writes).toHaveLength(2);
    expect(f.writes.every(([k]) => k === LEVEL_STORAGE_KEY)).toBe(true);
  });

  it('a peek does not persist', () => {
    const f = fake();
    const st = createLevelStore({ storage: f.s });
    st.getState().peek('props:paper', true);
    st.getState().peek('props:paper', false);
    st.getState().peek('render:mood', true);
    expect(f.writes).toEqual([]);
    expect(f.data.size).toBe(0);
  });

  it('peeks are per scope, idempotent, and a no-op peek keeps the same set object', () => {
    const st = createLevelStore({ storage: null });
    const empty = st.getState().peeked;
    st.getState().peek('a', true);
    const one = st.getState().peeked;
    expect([...one]).toEqual(['a']);
    st.getState().peek('a', true);
    expect(st.getState().peeked).toBe(one);
    st.getState().peek('b', true);
    expect([...st.getState().peeked].sort()).toEqual(['a', 'b']);
    st.getState().peek('a', false);
    expect([...st.getState().peeked]).toEqual(['b']);
    st.getState().peek('zzz', false); // closing one that is not open changes nothing
    expect([...st.getState().peeked]).toEqual(['b']);
    expect(empty.size).toBe(0);
  });

  it('a level change clears every peek (both directions); setting the same level keeps them', () => {
    const st = createLevelStore({ storage: null });
    st.getState().peek('props:paper', true);
    st.getState().peek('render:mood', true);
    st.getState().setLevel('simple'); // same level
    expect(st.getState().peeked.size).toBe(2);
    st.getState().setLevel('all');
    expect(st.getState().peeked.size).toBe(0);
    st.getState().peek('props:cut', true);
    st.getState().toggleLevel();
    expect(st.getState().level).toBe('simple');
    expect(st.getState().peeked.size).toBe(0);
  });

  it('a failed write is swallowed and the level still works for the session', () => {
    const st = createLevelStore({
      storage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(st.getState().level).toBe('simple');
    expect(() => st.getState().setLevel('all')).not.toThrow();
    expect(st.getState().level).toBe('all');
    expect(() => st.getState().toggleLevel()).not.toThrow();
    expect(st.getState().level).toBe('simple');
  });

  it('announces only when asked, in plain words', () => {
    const said: string[] = [];
    const st = createLevelStore({ storage: null, announce: (t) => said.push(t) });
    st.getState().setLevel('all'); // the switch announces itself
    expect(said).toEqual([]);
    st.getState().setLevel('simple', { announce: true });
    st.getState().toggleLevel({ announce: true });
    expect(said).toEqual(['Simple: showing the main settings.', 'All settings: showing every setting.']);
    st.getState().setLevel('all', { announce: true }); // no change: nothing to say
    expect(said).toHaveLength(2);
    expect(levelAnnouncement('simple')).toBe('Simple: showing the main settings.');
    expect(levelAnnouncement('all')).toBe('All settings: showing every setting.');
  });

  it('two stores do not share state (the app has one, tests make their own)', () => {
    const a = createLevelStore({ storage: null });
    const b = createLevelStore({ storage: null });
    a.getState().setLevel('all');
    expect(b.getState().level).toBe('simple');
  });
});

describe('the store file stays small and clean (source scan)', () => {
  const importsOf = (text: string) => [...text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1] ?? m[2]);

  it('levelStore.ts imports neither state/store nor model/skill (nor anything of the app but its own prefs and levels)', async () => {
    const text = await readSrc('ui/level/levelStore.ts');
    expect(importsOf(text).sort()).toEqual(['./levelPrefs', './levels', 'zustand']);
    // (the file's own comment says it imports neither: look at the code)
    expect(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')).not.toMatch(/state\/store|model\/skill/);
  });

  it('levelPrefs.ts and levels.ts import nothing from the app but each other', async () => {
    expect(importsOf(await readSrc('ui/level/levelPrefs.ts'))).toEqual(['./levels']);
    expect(importsOf(await readSrc('ui/level/levels.ts'))).toEqual([]);
  });

  it('only levelStore.ts writes storage (through levelPrefs.writeStoredLevel); nothing else in the kit calls setItem', async () => {
    const files = await readFolder('ui/level');
    const writers = files.filter(([, t]) => /\.setItem\(/.test(t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''))).map(([p]) => p);
    expect(writers).toEqual(['ui/level/levelPrefs.ts']);
    const store = files.find(([p]) => p.endsWith('/levelStore.ts'))![1];
    expect(store).toContain('writeStoredLevel(');
    // and the only writer in the store is setLevel
    expect((store.match(/writeStoredLevel\(/g) ?? []).length).toBe(1);
  });
});
