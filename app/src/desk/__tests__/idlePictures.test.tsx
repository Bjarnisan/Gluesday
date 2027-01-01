/** Nothing that waits on the desk has the browser make pictures of the page meanwhile (desk/ui/lookLater.ts, useTiltedDesk.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engine } from '../../engine/Engine';
import { mountCounted } from '../../ui/panels/__tests__/standInPage';
import { lookLater } from '../ui/lookLater';
import { useTiltedDesk } from '../ui/useTiltedDesk';
import type { DeskScene } from '../types';

describe('work that waits for a quiet page', () => {
  const frame = vi.fn((f: () => void) => (f(), 7));
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', frame);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    frame.mockClear();
  });

  it('asks for no frame while something is going on, and for one as soon as it is over', () => {
    let calm = false;
    const go = vi.fn(), job: Parameters<typeof lookLater>[0] = { raf: 0 };
    lookLater(job, () => calm, go);
    vi.advanceTimersByTime(3000);
    expect(frame).not.toHaveBeenCalled();
    calm = true;
    vi.advanceTimersByTime(60);
    expect([frame.mock.calls.length, go.mock.calls.length, job.raf]).toEqual([1, 1, 7]);
    vi.advanceTimersByTime(3000);
    expect(frame).toHaveBeenCalledTimes(1);
  });

  it('let go of, it does not come back', () => {
    const job: Parameters<typeof lookLater>[0] = { raf: 0 };
    lookLater(job, () => false, () => {});
    vi.advanceTimersByTime(200);
    clearTimeout(job.timer);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('a desk that is not seen tilted is no reason to draw the card again when its scraps change', async () => {
  const told = vi.spyOn(engine, 'setView').mockImplementation(() => {}), view = vi.spyOn(engine, 'getView');
  let set: (n: number) => void = () => {};
  const { useState } = await import('react');
  const Desk = () => {
    const [n, to] = useState(0);
    set = to;
    useTiltedDesk(false, { scraps: [], n } as unknown as DeskScene, undefined);
    return null;
  };
  const page = await mountCounted(async () => <Desk />);
  for (let i = 1; i < 5; i++) await page.act(() => set(i));
  expect(told).not.toHaveBeenCalled();
  // (one that was there is taken away, as ever)
  view.mockReturnValue({ ...engine.getView(), desk: {} } as never);
  await page.act(() => set(9));
  expect(told).toHaveBeenCalledWith({ desk: undefined });
  await page.unmount();
  vi.restoreAllMocks();
});
