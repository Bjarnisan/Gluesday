/**
 * Does this browser round as the ones the cards were made in?
 *
 * `sin`, `exp`, `atan2` and their like may differ in the last bit from one engine to another, and at one place that bit decides where the
 * first stroke of a cut starts (cut/path.ts rotateToStraight; docs/LESSONS.md, 31 Dec 2026): a saved piece cut with a knife, pinking shears
 * or a deckle edge could look different. Edge and Chromium 159 give the double nearest to the true value for each of these. When a browser
 * does not, that is written into the log and into an error report, for us: nobody using the program is told.
 *
 * `pow` is not judged: it differs between computers already (not even Chromium 159 rounds all of it exactly), and no cut hung on it.
 */
import { mulberry32 } from '../util/random';

const NAMES = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'log2', 'tanh', 'cbrt', 'hypot', 'pow'] as const;
export type Fn = (typeof NAMES)[number];

/** Of so many values each. Two engines that differ in a function do so in at least 3 of 100. */
const VALUES = 1500;

/** A number for each function, from the bits of its values. Some milliseconds in all. */
export function roundingSums(): Record<Fn, string> {
  const v = new Float64Array(1), bits = new Uint32Array(v.buffer), out = {} as Record<Fn, string>;
  for (const f of NAMES) {
    const r = mulberry32(1), of = Math[f] as (x: number, y: number) => number;
    let a = 0x811c9dc5, b = 0x1b873593;
    for (let i = 0; i < VALUES; i++) {
      const x = (r() - 0.5) * 20, y = (r() - 0.5) * 6;
      v[0] = of(f === 'asin' || f === 'acos' ? x / 10 : f === 'log' || f === 'log2' || f === 'pow' ? Math.abs(x) : x, y);
      a = Math.imul(a ^ bits[0], 0x01000193) ^ bits[1];
      b = Math.imul(b ^ bits[1] ^ (a >>> 13), 0x85ebca6b) + bits[0];
    }
    out[f] = ((a ^ (a >>> 15)) >>> 0).toString(16).padStart(8, '0') + ((b ^ (b >>> 13)) >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}

/** What the nearest doubles give, checked with 200 bits (`hypot`: what every engine tried gives). */
export const EXACT: Record<Exclude<Fn, 'pow'>, string> = {
  sin: '7d1bd0bbed933dca', cos: '44e4e71a67a49e10', tan: 'acb2885f6c0c2169', asin: 'd46412832972bba5',
  acos: '854c4483553ea5e7', atan: '88610e0e29201eb6', exp: '01de34853dafb0d6', log: '1e6a9b62511448fe',
  log2: '281ee1673aba9166', tanh: '998c835dfc5fe766', cbrt: '15cf881d432091bd', atan2: '543a06639ba2c01a',
  hypot: '418f44d1e436ee78',
};

/** The functions that do not give what `as` says. */
export function otherThan(as: Partial<Record<Fn, string>>, sums: Record<Fn, string> = roundingSums()): Fn[] {
  return NAMES.filter((f) => as[f] !== undefined && as[f] !== sums[f]);
}

/** One line for an error report, null when all is as it was. */
export function roundingLine(sums?: Record<Fn, string>): string | null {
  const odd = otherThan(EXACT, sums);
  return odd.length ? `Rounds otherwise than on 31 Dec 2026: ${odd.join(', ')} (knife, pinking and deckle cuts may differ)` : null;
}

const KEY = 'gluesday.rounding';
/**
 * Looks once for each version of a browser, long after the start and when the page has nothing to do, and has `tell` write it down when it
 * rounds otherwise. (A new version comes with a new page: nothing to look for in between.)
 */
export function watchRounding(browser: string, tell: (line: string) => void, waitMs = 60_000): void {
  const look = (): void => {
    try {
      if (localStorage.getItem(KEY) === browser) return;
      const line = roundingLine();
      if (line) tell(line);
      // (told at every start as long as it is so; one that is as it was is not asked again)
      else localStorage.setItem(KEY, browser);
    } catch {
      /* no storage: not looked for here; a report asks by itself */
    }
  };
  setTimeout(() => (typeof requestIdleCallback === 'function' ? requestIdleCallback(look) : look()), waitMs);
}
