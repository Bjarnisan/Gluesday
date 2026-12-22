/** How long it waits: still for 25 s, long pauses between visits, half an hour after "Not now", never while busy. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VisitOptions } from '../../cat/visit';
import { notNow, NOT_NOW_MS, useSibling } from '../choice';
import { createSiblingDoor, PICKED_MS, SIBLING_TIMES, stillOnIt } from '../door';

const S = 1000, MIN = 60 * S;
let busy = false;
let came: VisitOptions[] = [];

/** A door whose visits each make one thing and leave at once. `random` 0 = the shortest times. */
function door() {
  const d = createSiblingDoor({
    now: () => Date.now(),
    random: () => 0,
    busy: () => busy,
    visit: async (o) => {
      came.push(o);
      useSibling.setState((s) => ({ fresh: [...s.fresh, `made${came.length}`] }));
      setTimeout(o.onGone, S);
      return { leave: () => {}, vanish: () => {} };
    },
  });
  d.arm();
  return d;
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  busy = false;
  came = [];
  useSibling.setState({ on: true, fresh: [], awayUntil: 0 });
});
afterEach(() => vi.useRealTimers());

describe('little sibling: waiting', () => {
  it('comes only once you have been still for 25 seconds', async () => {
    const d = door();
    for (let i = 0; i < 6; i++) {
      await pass(10 * S);
      d.input();
    }
    await pass(24 * S);
    expect(came).toHaveLength(0);
    await pass(4 * S);
    expect(came).toHaveLength(1);
    d.dispose();
  });

  it('then waits at least three minutes, and until you have done something', async () => {
    const d = door();
    await pass(SIBLING_TIMES.firstMs[0] + S);
    expect(came).toHaveLength(1);
    await pass(30 * MIN);
    expect(came).toHaveLength(1);
    d.input();
    await pass(24 * S);
    expect(came).toHaveLength(1);
    // (still for 25 s; it looks every 3 s)
    await pass(5 * S);
    expect(came).toHaveLength(2);
    d.input();
    await pass(SIBLING_TIMES.againMs[0] - 5 * S);
    expect(came).toHaveLength(2);
    await pass(10 * S);
    expect(came).toHaveLength(3);
    d.dispose();
  });

  it('stays away half an hour after Not now', async () => {
    const d = door();
    notNow();
    d.input();
    await pass(NOT_NOW_MS - 10 * S);
    expect(came).toHaveLength(0);
    expect(await d.callNow()).toBe('busy');
    await pass(20 * S);
    expect(came).toHaveLength(1);
    d.dispose();
  });

  it('does nothing while something is going on, and nothing at all when switched off', async () => {
    busy = true;
    const d = door();
    await pass(20 * MIN);
    expect(came).toHaveLength(0);
    busy = false;
    useSibling.setState({ on: false });
    await pass(20 * MIN);
    expect(came).toHaveLength(0);
    d.dispose();
  });

  it('counts a picked piece as in hand for a minute after you touched it', () => {
    expect(stillOnIt(['a'], 1000, 1000 + PICKED_MS - 1)).toBe(true);
    expect(stillOnIt(['a'], 1000, 1000 + PICKED_MS)).toBe(false);
    expect(stillOnIt([], 1000, 1001)).toBe(false);
  });
});
