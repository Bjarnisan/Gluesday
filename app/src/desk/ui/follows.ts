/**
 * May what this change does to the desk be seen one picture after the card (util/oneLater.ts)? What falls on it, and offcuts whose piece was cut
 * anew: a press or a key need not wait for them to be worked out and drawn. Not what is taken from the desk, which would lie there and on the
 * card at once, nor a tidy-up, nor another card.
 */
import type { Project } from '../../model/types';

type Carded = Pick<Project, 'id' | 'desk'>;
export function deskMayFollow(was: Carded, now: Carded): boolean {
  if (was === now || was.id !== now.id) return false;
  const a = was.desk?.events ?? [], b = now.desk?.events ?? [], there = new Set(b.map((e) => e.id));
  return (now.desk?.tidy ?? 0) === (was.desk?.tidy ?? 0) && a.every((e) => there.has(e.id));
}
