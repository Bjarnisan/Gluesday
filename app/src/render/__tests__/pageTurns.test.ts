// In a new browser the page and the drawing programs take turns with the graphics process (pageTurns.ts).
import { describe, expect, it } from 'vitest';
import { PageTurns } from '../pageTurns';

/** A page and a graphics process that does one thing after the other, on a clock of their own. `cost`: ms for so many KB. */
function page(cost: (kb: number) => number, { frames = true } = {}) {
  let now = 0, busyUntil = 0, press: () => void = () => {};
  const due: { at: number; fn: () => void }[] = [], given: { at: number; kb: number; from: number; to: number }[] = [], seen: number[] = [];
  const after = (ms: number, fn: () => void): void => void due.push({ at: now + ms, fn });
  const turns = new PageTurns({
    now: () => now,
    after,
    // (a frame of the page is painted by the same process)
    frame: (cb) => frames && after(Math.max(16, busyUntil - now), () => (seen.push(now), cb())),
    mark: () => {
      const end = busyUntil;
      return () => now >= end;
    },
    onPress: (cb) => ((press = cb), () => (press = () => {})),
  });
  const give = (kb: number): void => {
    const from = Math.max(now, busyUntil);
    given.push({ at: now, kb, from, to: (busyUntil = from + cost(kb)) });
  };
  const run = async (until: number): Promise<void> => {
    for (;;) {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      due.sort((a, b) => a.at - b.at);
      if (!due.length || due[0].at > until) break;
      const d = due.shift()!;
      now = Math.max(now, d.at);
      d.fn();
    }
    now = until;
  };
  /** The longest stretch without a gap in which the page could paint. */
  const longest = (): number => {
    let most = 0, from = given[0]?.from ?? 0, to = from;
    for (const g of given) {
      if (g.from > to) from = g.from;
      to = g.to;
      most = Math.max(most, to - from);
    }
    return most;
  };
  return { turns, give, run, given, seen, longest, press: () => press(), now: () => now };
}
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

describe('the page and the programs take turns', () => {
  it('forty programs in a row leave the page its frames, and little time is lost', async () => {
    const p = page((kb) => kb * 5), list = Array.from({ length: 40 }, (_, i) => 4000 + (i % 5) * 6000);
    let over = 0;
    void p.turns.each(list, (c) => c, (some) => p.give(sum(some) / 1000), true).then(() => (over = p.now()));
    await p.run(20_000);
    const work = (sum(list) / 1000) * 5;
    expect(sum(p.given.map((g) => g.kb))).toBeCloseTo(sum(list) / 1000);
    expect(p.longest()).toBeLessThan(320); // (in one go: 3200)
    expect(p.seen.length).toBeGreaterThan(10);
    expect(over).toBeLessThan(work * 1.35);
  });

  it('a card that is quick gets more at a time', async () => {
    const shares = async (ms: number): Promise<number> => {
      const p = page((kb) => kb * ms);
      void p.turns.each(Array.from({ length: 60 }, () => 5000), (c) => c, (some) => p.give(sum(some) / 1000), true);
      await p.run(60_000);
      return p.given.length;
    };
    expect(await shares(0.2)).toBeLessThan((await shares(10)) / 3);
  });

  it('after a press nothing is given until the page has had three frames', async () => {
    const p = page((kb) => kb * 5);
    void p.turns.each(Array.from({ length: 30 }, () => 10_000), (c) => c, (some) => p.give(sum(some) / 1000), true);
    await p.run(500);
    p.press();
    const at = p.now(), before = p.given.length, frames = p.seen.length;
    await p.run(at + 2000);
    const next = p.given[before];
    expect(p.seen.filter((t, i) => i >= frames && t <= next.at).length).toBeGreaterThanOrEqual(3);
    expect(next.at - at).toBeLessThan(500);
  });

  it('a page out of sight, which has no frames, gets its programs all the same', async () => {
    const p = page((kb) => kb * 5, { frames: false });
    let over = false;
    void p.turns.each(Array.from({ length: 10 }, () => 10_000), (c) => c, (some) => p.give(sum(some) / 1000), true).then(() => (over = true));
    await p.run(100);
    p.press();
    await p.run(5000);
    expect(over).toBe(true);
  });

  it('what the first picture needs goes before the first drawings of all others', async () => {
    const p = page((kb) => kb), order: string[] = [];
    void p.turns.each(['other'], () => 5000, () => void order.push('other'));
    await p.run(200);
    expect(order).toEqual([]);
    void p.turns.each(['first'], () => 5000, () => void order.push('first'), true).then(() => p.turns.firstDone());
    await p.run(1000);
    expect(order).toEqual(['first', 'other']);
  });

  it('what asks nothing may stand behind a short share, but not behind a long one; a question never', async () => {
    for (const [ms, behind] of [[2, true], [30, false]] as const) {
      const p = page((kb) => kb * ms);
      const share = (): void => void (p.turns.room(10_000), p.give(10), p.turns.end());
      share();
      for (let t = 4; t < 500; t += 4) await p.run(t), p.turns.free(); // (looked at again and again, it learns how long one takes)
      await p.run(2000);
      expect(p.turns.free()).toBe(true);
      share();
      await p.run(2001);
      expect([p.turns.free(), p.turns.free(true)]).toEqual([false, behind]);
    }
  });
});
