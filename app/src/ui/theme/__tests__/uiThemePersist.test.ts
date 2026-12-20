/**
 * UI-19 (UI side): setUiTheme stores the theme through the store into localStorage 'ui-theme', an unknown id falls back to
 * a known theme (never a blank one), and a fresh module load starts on the stored theme.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

beforeEach(() => {
  storage.data.clear();
  vi.resetModules();
});

describe('UI theme persistence', () => {
  it('switching the theme stores it, and a reload (fresh modules) starts on it', async () => {
    const a = await import('../useUiTheme');
    a.setUiTheme('midnight');
    expect(storage.data.get('ui-theme')).toBe('midnight');
    vi.resetModules();
    const store = await import('../../../state/store');
    expect(store.useStore.getState().ui.theme).toBe('midnight');
  });

  it('an unknown id never stores a blank theme', async () => {
    const a = await import('../useUiTheme');
    a.setUiTheme('no-such-theme');
    const { getUiTheme } = await import('../themes');
    const stored = storage.data.get('ui-theme');
    expect(stored).toBe(getUiTheme('no-such-theme').id);
    expect(getUiTheme(stored!).id).toBe(stored);
  });
});
