import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDoor, GAP_MS, WAIT_MS, type Act, type DoorDeps } from '../door';

function setup(over: Partial<DoorDeps> = {}) {
  const log: string[] = [];
  let next = 0;
  const show = {
    settle: vi.fn(async () => (log.push('settle'), true)),
    leave: vi.fn(async () => void log.push('leave')),
    vanish: vi.fn(() => void log.push('vanish')),
  };
  const act: Act = { show, keep: () => void log.push('keep') };
  const deps: DoorDeps = {
    now: () => Date.now(),
    welcome: () => true,
    reducedMotion: () => false,
    busy: () => false,
    notBefore: { get: () => next, set: (t) => void (next = t) },
    open: vi.fn(async () => act),
    onStage: (on) => void log.push(on ? 'on' : 'off'),
    ...over,
  };
  const door = createDoor(deps);
  door.arm();
  return { door, deps, log, show };
}

describe('when the card comes alive', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('only after ten quiet minutes, and then once a day at most', async () => {
    const { door, deps } = setup();
    await vi.advanceTimersByTimeAsync(WAIT_MS - 1000);
    expect(door.state()).toBe('idle');
    door.input();
    await vi.advanceTimersByTimeAsync(WAIT_MS - 1000);
    expect(deps.open).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(door.state()).toBe('playing');
    await door.wake();
    await vi.advanceTimersByTimeAsync(GAP_MS / 2);
    expect(deps.open).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(GAP_MS);
    expect(deps.open).toHaveBeenCalledTimes(2);
  });

  it('keeps the change only after the pieces have landed, and only when somebody came back', async () => {
    const { door, log } = setup();
    await vi.advanceTimersByTimeAsync(WAIT_MS + 1000);
    expect(log).toEqual(['on']);
    door.input();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['on', 'settle', 'keep', 'leave', 'off']);
  });

  it('changes nothing when something else takes over', async () => {
    const { door, log } = setup();
    await vi.advanceTimersByTimeAsync(WAIT_MS + 1000);
    door.abort();
    expect(log).toEqual(['on', 'vanish', 'off']);
  });

  it('never by itself with reduced motion, when turned off, or while busy', async () => {
    for (const over of [{ reducedMotion: () => true }, { welcome: () => false }, { busy: () => true }] as Partial<DoorDeps>[]) {
      const { deps } = setup(over);
      await vi.advanceTimersByTimeAsync(3 * WAIT_MS);
      expect(deps.open).not.toHaveBeenCalled();
    }
  });

  it('no timer runs when it is not to happen', () => {
    expect(setup({ welcome: () => false }).door.timed()).toBe(false);
    expect(setup({ reducedMotion: () => true }).door.timed()).toBe(false);
  });

  it('a person back while it is getting ready: it does not start', async () => {
    let done: (a: Act | null) => void = () => {};
    let wanted: () => boolean = () => true;
    const { door, log } = setup({ open: (_i, still) => new Promise((r) => ((done = r), (wanted = still))) });
    await vi.advanceTimersByTimeAsync(WAIT_MS + 1000);
    expect(door.state()).toBe('preparing');
    door.input();
    expect(wanted()).toBe(false);
    done(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(door.state()).toBe('idle');
    expect(log).toEqual([]);
  });

  it('called from the menu it comes at once, turned off or not', async () => {
    const { door } = setup({ welcome: () => false });
    expect(await door.callNow()).toBe('came');
    expect(door.state()).toBe('playing');
  });
});
