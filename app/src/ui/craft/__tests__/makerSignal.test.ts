/** When the interface may follow a change of skill (UI-37, UI-38, UI-40): gate M6. */
import { beforeEach, describe, expect, it } from 'vitest';
import { LIVE_EVERY_MS, SETTLE_MS, createMakerSignal, type CraftSignal, type MakerSignal } from '../makerSignal';

/** A clock that only moves when told to. */
function fakeClock() {
  let t = 0;
  let id = 0;
  const jobs = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    after(ms: number, fn: () => void) {
      const k = ++id;
      jobs.set(k, { at: t + ms, fn });
      return () => void jobs.delete(k);
    },
    tick(ms: number) {
      const end = t + ms;
      for (;;) {
        const next = [...jobs].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        jobs.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
    waiting: () => jobs.size,
  };
}

let clock: ReturnType<typeof fakeClock>;
let out: (CraftSignal & { t: number })[];
let sig: MakerSignal;
beforeEach(() => {
  clock = fakeClock();
  out = [];
  sig = createMakerSignal(0.5, clock, (s) => out.push({ ...s, t: clock.now() }));
});

describe('dragging the skill slider', () => {
  it('follows at most once per 50 ms and never with a wave', () => {
    sig.holding(true);
    for (let i = 1; i <= 100; i++) {
      sig.skill(0.5 + i / 250);
      clock.tick(8);
    }
    expect(out.every((s) => s.kind === 'live')).toBe(true);
    for (let i = 1; i < out.length; i++) expect(out[i].t - out[i - 1].t).toBeGreaterThanOrEqual(LIVE_EVERY_MS);
    expect(out.length).toBeGreaterThan(10);
    expect(out[out.length - 1].to).toBeCloseTo(0.9, 1); // the newest value is not dropped
  });
  it('one wave, 150 ms after letting go, from where the drag began', () => {
    sig.holding(true);
    sig.skill(0.7);
    clock.tick(100);
    sig.skill(0.9);
    sig.holding(false);
    const released = clock.now();
    clock.tick(SETTLE_MS - 1);
    expect(out.filter((s) => s.kind === 'wave')).toEqual([]);
    clock.tick(1000);
    expect(out.filter((s) => s.kind === 'wave')).toEqual([{ kind: 'wave', from: 0.5, to: 0.9, t: released + SETTLE_MS }]);
    expect(clock.waiting()).toBe(0);
  });
  it('grabbed again before it settled: still one change', () => {
    sig.holding(true);
    sig.skill(0.7);
    sig.holding(false);
    clock.tick(100);
    sig.holding(true);
    sig.skill(1);
    clock.tick(400);
    expect(out.some((s) => s.kind === 'wave')).toBe(false);
    sig.holding(false);
    clock.tick(400);
    expect(out.filter((s) => s.kind === 'wave').map((s) => [s.from, s.to])).toEqual([[0.5, 1]]);
  });
  it('dragged there and back: no wave, and the live looks return too', () => {
    sig.holding(true);
    sig.skill(0.8);
    clock.tick(60);
    sig.skill(0.5);
    sig.holding(false);
    clock.tick(1000);
    expect(out.map((s) => [s.kind, s.to])).toEqual([['live', 0.8], ['live', 0.5]]);
  });
  it('a press that changes nothing does nothing', () => {
    sig.holding(true);
    sig.holding(false);
    clock.tick(1000);
    expect(out).toEqual([]);
    expect(clock.waiting()).toBe(0);
  });
});

describe('finished changes', () => {
  it('a level button, preset, reset, style, new card, undo or redo is one wave at once', () => {
    sig.skill(1);
    sig.skill(1);
    expect(out).toEqual([{ kind: 'wave', from: 0.5, to: 1, t: 0 }]);
    sig.skill(0.5);
    expect(out[1]).toMatchObject({ kind: 'wave', from: 1, to: 0.5 });
  });
  it('a click straight after a drag joins the drag instead of making a second wave', () => {
    sig.holding(true);
    sig.skill(0.6);
    sig.holding(false);
    clock.tick(50);
    sig.skill(1);
    clock.tick(1000);
    expect(out.filter((s) => s.kind === 'wave').map((s) => [s.from, s.to])).toEqual([[0.5, 1]]);
  });
});

describe('opening a card', () => {
  it('takes the look at once, with no wave', () => {
    sig.skill(0, true);
    clock.tick(1000);
    expect(out).toEqual([{ kind: 'snap', from: 0.5, to: 0, t: 0 }]);
  });
  it('drops a drag that was still settling', () => {
    sig.holding(true);
    sig.skill(1);
    sig.holding(false);
    sig.skill(0.25, true);
    clock.tick(1000);
    expect(out[out.length - 1]).toMatchObject({ kind: 'snap', to: 0.25 });
    expect(out.some((s) => s.kind === 'wave')).toBe(false);
  });
  it('the same level: nothing to do', () => {
    sig.skill(0.5, true);
    expect(out).toEqual([]);
  });
});
