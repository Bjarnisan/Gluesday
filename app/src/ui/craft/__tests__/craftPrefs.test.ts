/** The app-look preference (SKL-51, 52, 68): stored apart from the card, safe against garbage and blocked storage. */
import { describe, expect, it } from 'vitest';
import { CRAFT_SOURCES, CRAFT_STORAGE_KEY, DEFAULT_CRAFT_PREFS, createCraftPrefs, normalizeCraftPrefs, sameSource, serializeCraftPrefs, type CraftPrefs } from '../craftPrefs';

const memory = (start?: string) => {
  const m = new Map<string, string>(start === undefined ? [] : [[CRAFT_STORAGE_KEY, start]]);
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('app look preference', () => {
  it('out of the box: made by the card maker, hand-made pointers on, normal size', () => {
    expect(createCraftPrefs(memory()).getState()).toMatchObject({ source: { by: 'card' }, pointer: true, pointerSize: 'normal', lastCard: null });
  });
  it('a pinned level, the pointer switch and size survive a reload', () => {
    const s = memory();
    createCraftPrefs(s).getState().set({ source: { by: 'fixed', skill: 0 }, pointer: false, pointerSize: 'xlarge' });
    expect(createCraftPrefs(s).getState()).toMatchObject({ source: { by: 'fixed', skill: 0 }, pointer: false, pointerSize: 'xlarge' });
    expect([...s.m.keys()]).toEqual(['gluesday.ui.look']);
  });
  it('round-trips', () => {
    const p: CraftPrefs = { source: { by: 'fixed', skill: 0.25 }, pointer: false, pointerSize: 'large', lastCard: 0.61 };
    expect(normalizeCraftPrefs(serializeCraftPrefs(p))).toEqual(p);
  });
  it('garbage becomes the default, field by field', () => {
    for (const bad of [null, '', '{', '[]', 'null', '7', '{"v":2,"fixed":1}']) expect(normalizeCraftPrefs(bad)).toEqual(DEFAULT_CRAFT_PREFS);
    expect(normalizeCraftPrefs('{"v":1,"fixed":9,"pointer":"x","pointerSize":"huge","lastCard":"a"}')).toEqual(DEFAULT_CRAFT_PREFS);
    expect(normalizeCraftPrefs('{"v":1,"fixed":0.5,"pointerSize":"huge"}').source).toEqual({ by: 'fixed', skill: 0.5 });
  });
  it('storage that throws: the choice still works for the session', () => {
    const boom = () => {
      throw new Error('blocked');
    };
    const store = createCraftPrefs({ getItem: boom, setItem: boom });
    store.getState().set({ pointerSize: 'large' });
    expect(store.getState().pointerSize).toBe('large');
  });
  it('writes only when something changes', () => {
    const s = memory();
    const store = createCraftPrefs(s);
    store.getState().set({ pointer: true });
    expect(s.m.size).toBe(0);
  });
  it('offers the card maker and all five levels', () => {
    expect(CRAFT_SOURCES.map((c) => c.name)).toEqual(["The card's maker", 'Always Daycare', 'Always Kindergarten', 'Always Weekend crafter', 'Always Master paper artist', 'Always God-like']);
    expect(sameSource({ by: 'fixed', skill: 0 }, CRAFT_SOURCES[1].source)).toBe(true);
    expect(sameSource({ by: 'card' }, CRAFT_SOURCES[1].source)).toBe(false);
  });
});
