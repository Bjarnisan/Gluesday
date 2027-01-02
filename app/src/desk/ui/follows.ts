/**
 * May what this change does to the desk be seen one picture after the card (util/oneLater.ts)? What falls on it, and offcuts whose piece was cut
 * anew: a press or a key need not wait for them to be worked out and drawn. Not what is taken from the desk, which would lie there and on the
 * card at once, nor a tidy-up, nor another card.
 */
import type { Project } from '../../model/types';
import { afterPaint } from '../../util/afterPaint';
import type { Wait } from '../../util/oneLater';
import { lookLater } from './lookLater';

type Carded = Pick<Project, 'id' | 'desk'>;
export function deskMayFollow(was: Carded, now: Carded): boolean {
  if (was === now || was.id !== now.id) return false;
  const a = was.desk?.events ?? [], b = now.desk?.events ?? [], there = new Set(b.map((e) => e.id));
  return (now.desk?.tidy ?? 0) === (was.desk?.tidy ?? 0) && a.every((e) => there.has(e.id));
}

/** Did only such things fall as a piece leaves behind that is cut anew and still on the card: its offcuts, and what it was before? */
export function onlyLeftovers(was: Carded, now: Carded & Pick<Project, 'layers'>): boolean {
  const there = new Set((was.desk?.events ?? []).map((e) => e.id)), fell = (now.desk?.events ?? []).filter((e) => !there.has(e.id)), on = new Set(now.layers.map((l) => l.id));
  return fell.length > 0 && fell.every((e) => (e.k === 'cut' || e.k === 'liner' || e.k === 'discard') && on.has(e.of));
}

/** So long nothing is cut and the hand rests: longer than from one key to the next. And at the latest so long after the change, for a hand that never does. */
export const REST_MS = 350, MOST_MS = 5000;
/**
 * They fall once the piece they come from is cut and the hand rests, and not before: to work them out and to draw the scraps three times as they
 * land took the page longer than the whole letter did, and the letter stood in line behind it. Every piece that is picked up anew drops some at
 * its first change.
 */
export function afterTheCut(at: { building: () => boolean; handRestsFor: () => number }): Wait {
  return (fn) => {
    const job: { raf: number; timer?: ReturnType<typeof setTimeout> } = { raf: 0 }, from = performance.now();
    let built = from;
    const quiet = (): boolean => {
      const now = performance.now();
      if (at.building()) built = now;
      return (now - built >= REST_MS && at.handRestsFor() >= REST_MS) || now - from > MOST_MS;
    };
    const stop = afterPaint(() => {
      // (nothing is cut anew: it falls now)
      if (!at.building()) return fn();
      lookLater(job, quiet, fn);
    });
    return () => {
      stop();
      clearTimeout(job.timer);
      cancelAnimationFrame(job.raf);
    };
  };
}
