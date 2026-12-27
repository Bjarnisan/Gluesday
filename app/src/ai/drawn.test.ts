import { afterEach, expect, it, vi } from 'vitest';
import { tellWhenDrawn } from './drawn';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('tells the helper once, after the first real picture, and a helper that is away does no harm', async () => {
  vi.useFakeTimers();
  const said = vi.fn((_url: string, _o?: { method?: string }) => Promise.reject(new Error('no helper')));
  vi.stubGlobal('fetch', said);
  let warming = true;
  const frames = new Set<() => void>();
  const frame = () => [...frames].forEach((f) => f());
  tellWhenDrawn({ onFrame: (f) => (frames.add(f), () => frames.delete(f)), getStatus: () => ({ warming }) });
  frame();
  await vi.runAllTimersAsync();
  expect(said).not.toHaveBeenCalled(); // (still preparing: nothing of the card is seen yet)
  warming = false;
  frame();
  frame();
  expect(said).not.toHaveBeenCalled(); // (not within the frame itself)
  await vi.runAllTimersAsync();
  frame();
  await vi.runAllTimersAsync();
  expect(said.mock.calls.map(([u, o]) => [u, o?.method])).toEqual([['/api/drawn', 'POST']]);
  expect(frames.size).toBe(0);
});
