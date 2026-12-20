/** UI-19: the chosen UI theme is written to localStorage and a fresh start (a reload) reads it back. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('the UI theme persists between sessions', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    vi.resetModules();
  });

  it('starts on the kraft theme when nothing was chosen', async () => {
    const { useStore } = await import('../store');
    expect(useStore.getState().ui.theme).toBe('kraft');
  });

  it('switching theme stores it, and a reload (fresh module load) starts on it', async () => {
    const first = await import('../store');
    first.useStore.getState().setUi({ theme: 'holiday-craft' });
    expect(mem.get('ui-theme')).toBe('holiday-craft');
    vi.resetModules();
    const second = await import('../store');
    expect(second.useStore.getState().ui.theme).toBe('holiday-craft');
  });
});
