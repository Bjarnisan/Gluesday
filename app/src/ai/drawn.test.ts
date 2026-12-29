import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tellWhenDrawn } from './drawn';

const said = vi.fn((_url: string, _o?: { method?: string }) => Promise.reject(new Error('no helper')));
const frames = new Set<() => void>();
const frame = () => [...frames].forEach((f) => f());
let warming = false, warm: Promise<void>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', said);
  said.mockClear();
  frames.clear();
  warm = Promise.resolve();
  tellWhenDrawn({ whenWarm: () => warm, onFrame: (f) => (frames.add(f), () => frames.delete(f)), getStatus: () => ({ warming }) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const once = () => {
  expect(said.mock.calls.map(([u, o]) => [u, o?.method])).toEqual([['/api/drawn', 'POST']]);
  expect(frames.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
};

it('tells the helper once, after the first real picture, and a helper that is away does no harm', async () => {
  warming = true;
  frame();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(said).not.toHaveBeenCalled(); // (still preparing: nothing of the card is seen yet)
  warming = false;
  frame();
  frame();
  expect(said).not.toHaveBeenCalled(); // (not within the frame itself)
  await vi.advanceTimersByTimeAsync(20_000);
  once();
});

it('waits for the drawing programs that are still being made behind the first picture', async () => {
  let done!: () => void;
  warm = new Promise((r) => (done = r));
  warming = false;
  frame();
  await vi.advanceTimersByTimeAsync(12_000);
  expect(said).not.toHaveBeenCalled();
  done();
  await vi.advanceTimersByTimeAsync(1);
  once();
});

it('a page with no card to draw says so when it has been still for a while', async () => {
  warming = false;
  await vi.advanceTimersByTimeAsync(2000);
  warming = true; // (the card was chosen after all)
  await vi.advanceTimersByTimeAsync(5000);
  warming = false;
  await vi.advanceTimersByTimeAsync(2400);
  expect(said).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  once();
});
