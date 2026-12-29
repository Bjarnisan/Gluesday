/** The graphics chip is woken when the hand comes to the card after a pause (NFR-196). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLKit } from '../../render/glkit';
import { AWAKE_MS, ChipAwake, DOZED_MS, KEEP_MS, WAKE_MS } from '../chipAwake';

/** A chip that does `fast` steps a ms awake and an eighth of it asleep; it wakes after 180 ms without a gap in its work, and dozes off after 1.2 s of rest. */
function chip(fast: number) {
  const s = { awake: false, through: 0, solid: 0, pieces: [] as { at: number; ms: number }[], n: 0, free: true, battery: false };
  const now = () => performance.now();
  const gl = {
    SYNC_STATUS: 1, SIGNALED: 2, isContextLost: () => false, isEnabled: () => false, disable: () => {}, enable: () => {}, bindFramebuffer: () => {}, flush: () => {}, deleteSync: () => {},
    fenceSync: () => {
      if (now() - s.through > 1200) s.awake = false;
      if (now() - s.through > 1) s.solid = 0;
      const ms = s.n / (s.awake ? fast : fast / 8), at = Math.max(now(), s.through);
      s.through = at + ms;
      if ((s.solid += ms) > 180) s.awake = true;
      s.pieces.push({ at: now(), ms });
      return { done: s.through };
    },
    getSyncParameter: (x: { done: number }) => (now() >= x.done ? 2 : 0),
  };
  const kit = { gl, programAsync: async () => ({ use: () => ({ i: (_: string, n: number) => (s.n = n) }) }), target: () => ({ bind: () => {}, dispose: () => {} }), drawQuad: () => {} };
  return { s, awake: new ChipAwake(kit as unknown as GLKit, () => s.free, () => s.battery) };
}

describe('work for a chip that has dozed off', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());
  /** The hand moves for so long. */
  const move = async (c: ReturnType<typeof chip>, ms: number): Promise<void> => {
    for (let t = 0; t < ms; t += 8) {
      c.awake.moved(-Infinity);
      await vi.advanceTimersByTimeAsync(8);
    }
  };
  const work = (c: ReturnType<typeof chip>): number => c.s.pieces.reduce((a, p) => a + p.ms, 0);

  for (const fast of [40, 400, 4000]) {
    it(`wakes it, whatever its speed (${fast} steps a ms), with pieces no picture has to wait long for`, async () => {
      const c = chip(fast);
      await vi.advanceTimersByTimeAsync(5000);
      await move(c, 600);
      expect(c.s.awake).toBe(true);
      await vi.advanceTimersByTimeAsync(5000);
      c.s.pieces.length = 0;
      await move(c, 300);
      expect(c.s.awake).toBe(true);
      expect(Math.max(...c.s.pieces.map((p) => p.ms))).toBeLessThan(30);
      expect(work(c)).toBeLessThan(WAKE_MS + 60);
    });
  }
  it('on the battery wakes it once when the hand comes after a rest, and gives it nothing more while the hand moves about', async () => {
    const c = chip(400);
    c.s.battery = true;
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 600);
    expect(c.s.awake).toBe(true);
    c.s.pieces.length = 0;
    await move(c, 4000);
    expect(c.s.pieces.length).toBe(0);
    c.s.battery = false;
    await move(c, 4000);
    expect(c.s.awake).toBe(true);
    expect(c.s.pieces.length).toBeGreaterThan(0);
  });
  it('keeps it awake with little while the hand goes on, and gives it nothing once the hand rests', async () => {
    const c = chip(400);
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 800);
    c.s.pieces.length = 0;
    await move(c, 4000);
    expect(c.s.awake).toBe(true);
    expect(work(c)).toBeLessThan((4000 / AWAKE_MS) * (KEEP_MS + 30));
    await vi.advanceTimersByTimeAsync(200);
    c.s.pieces.length = 0;
    await vi.advanceTimersByTimeAsync(10000);
    expect(c.s.pieces.length).toBe(0);
  });
  it('wakes it anew when the little it got was not enough', async () => {
    const c = chip(400);
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 800);
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 500);
    // (it slowed down all the same)
    c.s.awake = false;
    c.s.solid = 0;
    await move(c, 1200);
    expect(c.s.awake).toBe(true);
  });
  it('stops at once when something is held or drawn, and wakes it properly the next time', async () => {
    const c = chip(400);
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 600);
    await vi.advanceTimersByTimeAsync(5000);
    await move(c, 80);
    c.s.free = false;
    c.s.pieces.length = 0;
    await move(c, 500);
    expect(c.s.pieces.length).toBe(0);
    c.s.free = true;
    await vi.advanceTimersByTimeAsync(DOZED_MS);
    await move(c, 400);
    expect(c.s.awake).toBe(true);
  });
});
