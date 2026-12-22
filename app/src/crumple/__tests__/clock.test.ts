import { describe, expect, it } from 'vitest';
import { FilmClock, STEP_S, type Known } from '../show/clock';
import { mulberry } from '../sim';

/** A film as it comes out of the worker, on a wall clock: each part is worked out when `speed` (film s per s) and `late` let it. */
const BALL = 4.2, RELEASE = 4.6, STILL = 5.9, END = 12.8;
interface Shown { at: number; now: number; seen: number }
function play(o: { gap(i: number, now: number): number; speed: number; late?: number; sorted?: number }): Shown[] {
  const clock = new FilmClock();
  const out: Shown[] = [];
  let t = 0;
  for (let i = 0; i < 200_000; i++) {
    const ms = o.gap(i, clock.now);
    t += ms / 1000;
    // (the throw: its marks and all of its frames come `late` s after the ball)
    const made = Math.min(END, t * o.speed), ball = made >= BALL;
    const thrown = ball && t >= BALL / o.speed + (o.late ?? 0);
    const ready = ball && !thrown ? BALL : made;
    const known: Known = { ready, ball: ball ? BALL : null, still: thrown ? STILL : null, sorted: thrown && t >= BALL / o.speed + (o.sorted ?? 0), end: made >= END ? END : null };
    clock.tick(ms, known);
    out.push({ at: t, now: clock.now, seen: clock.seen });
    if (known.end !== null && clock.now >= END - 1e-3) return out;
  }
  throw new Error('the film never came to its end');
}
/** Every moment of the throw is there, in its order, no two pictures farther apart than a step. */
function throwIsWhole(shown: Shown[]): void {
  const from = shown.findIndex((s) => s.seen >= BALL + 1e-6);
  expect(shown[from].seen).toBeLessThanOrEqual(BALL + STEP_S + 1e-6);
  let pictures = 0;
  for (let i = from + 1; shown[i - 1].seen < STILL; i++) {
    const step = shown[i].seen - shown[i - 1].seen;
    expect(step).toBeGreaterThanOrEqual(0);
    expect(step).toBeLessThanOrEqual(STEP_S + 1e-6);
    if (shown[i].seen >= RELEASE) pictures++;
  }
  expect(pictures).toBeGreaterThanOrEqual(Math.floor((STILL - RELEASE) / STEP_S));
}
/** The longest time in which the picture hardly changes (less than 1/50 s of film), s. */
function stands(shown: Shown[]): number {
  let since = shown[0], most = 0;
  for (const s of shown) if (Math.abs(s.seen - since.seen) > 0.02) since = s;
  else most = Math.max(most, s.at - since.at);
  return most;
}

describe('the clock of the crumple film', () => {
  it('shows the throw from start to end, however late it is worked out', () => {
    for (const late of [0, 0.3, 2, 9, 40]) for (const sorted of [0, 1, 15]) for (const speed of [0.4, 1, 6]) throwIsWhole(play({ gap: () => 1000 / 60, speed, late, sorted }));
  });

  it('shows the throw from start to end, however long one picture takes', () => {
    for (const long of [120, 500, 3000, 20_000]) {
      // one long one, at every place of the throw in turn
      for (let at = BALL - 0.1; at < STILL; at += 0.1) {
        let had = false;
        throwIsWhole(play({ speed: 2, late: 1, gap: (_, now) => (!had && now >= at ? ((had = true), long) : 1000 / 60) }));
      }
      // all of them
      throwIsWhole(play({ speed: 2, late: 1, gap: () => long }));
    }
    const rnd = mulberry(5);
    for (let k = 0; k < 30; k++) throwIsWhole(play({ speed: 0.3 + 3 * rnd(), late: 6 * rnd(), sorted: 6 * rnd(), gap: () => (rnd() < 0.05 ? 3000 * rnd() : 8 + 40 * rnd()) }));
  });

  it('never lets the hands stand still while they wait for more', () => {
    for (const speed of [0.25, 0.5, 0.9, 3]) for (const late of [0, 5]) expect(stands(play({ gap: () => 1000 / 60, speed, late }).filter((s) => s.now > 0.4 && s.now < STILL))).toBeLessThan(0.3);
  });

  it('has the pace of the wall when nothing is late', () => {
    const shown = play({ gap: () => 1000 / 60, speed: 1000 });
    expect(shown[shown.length - 1].at).toBeCloseTo(END, 0);
  });
});
