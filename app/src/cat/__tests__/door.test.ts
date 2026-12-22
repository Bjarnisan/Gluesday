/** When the paper cat comes: not early, not often, not into anything, not at all when told to stay away. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGAIN_MS, createDoor, FIRST_MS, IDLE_MS, PREPARE_LEAD_MS, QUIET_MS, RETRY_MS, type DoorDeps } from '../door';
import type { VisitOptions } from '../visit';

const MIN = 60_000;

function house(over: Partial<DoorDeps> = {}) {
  const home = { welcome: true, calm: false, busy: false, last: 0, visits: [] as number[], options: [] as VisitOptions[], left: 0, prepared: [] as number[], quiet: (() => true) as () => boolean };
  const start = Date.now();
  const door = createDoor({
    now: () => Date.now(),
    random: () => 0,
    welcome: () => home.welcome,
    reducedMotion: () => home.calm,
    busy: () => home.busy,
    lastVisit: { get: () => home.last, set: (t) => void (home.last = t) },
    visit: async (o) => {
      home.visits.push(Date.now() - start);
      home.options.push(o);
      return { leave: () => (home.left++, o.onGone()), vanish: () => o.onGone() };
    },
    prepare: async (quiet) => {
      home.prepared.push(Date.now() - start);
      home.quiet = quiet;
    },
    ...over,
  });
  door.arm();
  return { home, door };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('the paper cat at the door', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000_000 }));
  afterEach(() => void vi.useRealTimers());

  it('never comes in the first minutes', async () => {
    const { home } = house();
    await pass(FIRST_MS[0] - 1);
    expect(home.visits).toHaveLength(0);
    await pass(1);
    expect(home.visits).toEqual([FIRST_MS[0]]);
    expect(FIRST_MS[0]).toBeGreaterThanOrEqual(3 * MIN);
  });

  it('comes at most every ten minutes, also across a restart', async () => {
    const a = house();
    await pass(FIRST_MS[0]);
    a.home.options[0].onGone();
    await pass(AGAIN_MS[0] - 1);
    expect(a.home.visits).toHaveLength(1);
    await pass(1);
    expect(a.home.visits).toHaveLength(2);
    expect(AGAIN_MS[0]).toBeGreaterThanOrEqual(10 * MIN);
    // the program is started again a minute after a visit
    const b = house();
    b.home.last = Date.now() - MIN;
    b.door.arm();
    await pass(9 * MIN - 1);
    expect(b.home.visits).toHaveLength(0);
    await pass(1);
    expect(b.home.visits).toHaveLength(1);
  });

  it('waits while a dialog is open or something is being exported, and while a button is held', async () => {
    const { home, door } = house();
    home.busy = true;
    await pass(FIRST_MS[0] + 5 * RETRY_MS);
    expect(home.visits).toHaveLength(0);
    home.busy = false;
    door.held(true); // a drag
    await pass(5 * RETRY_MS);
    expect(home.visits).toHaveLength(0);
    door.held(false);
    await pass(RETRY_MS);
    expect(home.visits).toHaveLength(1);
  });

  it('waits until the hands are still', async () => {
    const { home, door } = house();
    for (let t = 0; t < FIRST_MS[0] + 2 * RETRY_MS; t += QUIET_MS / 2) {
      await pass(QUIET_MS / 2);
      door.input();
    }
    expect(home.visits).toHaveLength(0);
    await pass(RETRY_MS);
    expect(home.visits).toHaveLength(1);
  });

  it('told to stay away: no timer at all, the cat that is there leaves, and the menu can still call it', async () => {
    const { home, door } = house();
    await pass(FIRST_MS[0]);
    home.welcome = false;
    door.sendAway();
    expect(home.left).toBe(1);
    expect(door.timed()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await pass(60 * MIN);
    expect(home.visits).toHaveLength(1);
    expect(await door.callNow()).toBe('came');
    expect(home.options[1].stillWanted()).toBe(true);
    home.options[1].onGone();
    expect(door.timed()).toBe(false);
  });

  it('reduced motion: it does not come by itself but can be called', async () => {
    const { home, door } = house();
    home.calm = true;
    door.arm();
    expect(vi.getTimerCount()).toBe(0);
    await pass(60 * MIN);
    expect(home.visits).toHaveLength(0);
    expect(await door.callNow()).toBe('came');
    expect(home.options[0].reducedMotion).toBe(true);
  });

  it('typing while it is being cut out keeps it away', async () => {
    const { home, door } = house();
    await pass(FIRST_MS[0]);
    expect(home.options[0].stillWanted()).toBe(true);
    await pass(10);
    door.input();
    expect(home.options[0].stillWanted()).toBe(false);
  });

  it('cuts its pieces ahead of the visit, and only while the hands are still', async () => {
    const { home, door } = house();
    await pass(FIRST_MS[0] - PREPARE_LEAD_MS - 1);
    expect(home.prepared).toHaveLength(0);
    await pass(1);
    expect(home.prepared).toEqual([FIRST_MS[0] - PREPARE_LEAD_MS]);
    expect(home.visits).toHaveLength(0);
    door.input();
    expect(home.quiet()).toBe(false);
    await pass(IDLE_MS);
    expect(home.quiet()).toBe(true);
    door.held(true);
    await pass(IDLE_MS);
    expect(home.quiet()).toBe(false);
  });

  it('cuts nothing when it is to stay away', async () => {
    const { home, door } = house();
    home.welcome = false;
    door.sendAway();
    await pass(60 * MIN);
    expect(home.prepared).toHaveLength(0);
  });

  it('while it is here nothing else is timed', async () => {
    const { door } = house();
    await pass(FIRST_MS[0]);
    expect(door.visiting()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(await door.callNow()).toBe('here');
  });
});
