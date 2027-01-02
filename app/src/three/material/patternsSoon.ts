/**
 * The patterns of papers and foil that 3D paper needs, made beside the page before a card's sheets get their looks. Each takes 0.3 to 0.9 s on a slow
 * computer and is made once a session: on the page that was one stop, wherever the hand was just then, in the middle of a zoom too.
 */
import { heavy } from '../../raytrace/photo/heavy';
import { keepPattern, patternsToMake, type PatternAsk } from './textures';

/** So many workers at once: a card of ten papers waits a third of the time, and the page keeps a processor. */
const AT_ONCE = 3;

/** Null: it is all there. What no worker makes the page makes when it is asked, as ever. */
export function patternsSoon(asks: Iterable<PatternAsk>): Promise<void> | null {
  const jobs = patternsToMake(asks);
  if (!jobs.length) return null;
  const one = async (): Promise<void> => {
    for (let job = jobs.shift(); job; job = jobs.shift()) keepPattern(job, await heavy('pattern', { of: job }));
  };
  return Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, one)).then(() => undefined, (e: unknown) => console.warn('patterns of paper: made on the page instead', e));
}
