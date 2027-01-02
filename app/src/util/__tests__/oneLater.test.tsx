/** A value that may be shown later than the card (util/oneLater.ts): after the next picture, or when whoever it waits for says so. */
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { mountCounted } from '../../ui/panels/__tests__/standInPage';
import { useOneLater, type Wait } from '../oneLater';

afterEach(() => vi.restoreAllMocks());

async function shown(mayWait: (was: number, now: number) => boolean | Wait) {
  const seen: number[] = [];
  let set: (n: number) => void = () => {};
  const Show = () => {
    const [n, to] = useState(0);
    set = to;
    seen.push(useOneLater(n, mayWait).value);
    return null;
  };
  const page = await mountCounted(async () => <Show />);
  return { page, set: (n: number) => page.act(() => set(n)), now: () => seen.at(-1) };
}

it('waits for its own sign, however often the value changes meanwhile, and then shows the newest', async () => {
  const off = vi.fn(), begun = vi.fn();
  let come = () => {};
  const wait: Wait = (fn) => (begun(), (come = fn), off);
  const t = await shown(() => wait);
  await t.set(1);
  await t.set(2);
  await t.set(3);
  expect([t.now(), begun.mock.calls.length]).toEqual([0, 1]);
  await t.page.act(() => come());
  expect(t.now()).toBe(3);
  // (and waits anew for the next one)
  await t.set(4);
  expect([t.now(), begun.mock.calls.length]).toEqual([3, 2]);
  await t.page.unmount();
  expect(off).toHaveBeenCalled();
});

it('a change that may not wait takes the waiting one with it, and calls the wait off', async () => {
  const off = vi.fn();
  const wait: Wait = () => off;
  const t = await shown((_, now) => (now === 9 ? false : wait));
  await t.set(1);
  expect(t.now()).toBe(0);
  await t.set(9);
  expect([t.now(), off.mock.calls.length]).toEqual([9, 1]);
  await t.page.unmount();
});
