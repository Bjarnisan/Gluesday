/**
 * In what order the programs are asked for at a start. The browser compiles several side by side, but takes them in the order they come:
 * what the first picture needs must not stand behind what nobody looks at yet (measured: 1.3 s instead of 14 s to an empty card).
 */

/** What the first picture of any card needs besides the card's own sheet. Recorded in the running program (tests/perf/start.mjs). */
export const FIRST_PICTURE: readonly string[] = [
  'render-desk', 'render-present', 'render-sheet', 'render-capture', 'render-capture-util', 'render-env-bake', 'render-env-filter',
  'render-paper-bake', 'render-paper2-bake', 'render-grain-bake', 'render-wear-bake', 'render-crumple-bake',
];
/** What pieces on it need as well. */
export const PIECES: readonly string[] = ['render-lit', 'render-shadow', 'render-height'];

/** So many are asked for in one frame: one at a time makes the last ones 4 s later, all at once stops the page. */
export const PER_FRAME = 2;

/** `programs` in the order of the start: the first picture's, the pieces', then the rest as they came. */
export function startOrder<T extends readonly [string, ...unknown[]]>(programs: readonly T[]): { first: T[]; pieces: T[]; rest: T[] } {
  const of = (names: readonly string[]): T[] => names.map((n) => programs.find((p) => p[0] === n)).filter((p) => p !== undefined);
  const first = of(FIRST_PICTURE), pieces = of(PIECES);
  return { first, pieces, rest: programs.filter((p) => !first.includes(p) && !pieces.includes(p)) };
}

/** Runs `jobs` in turn, `perFrame` each time `next` comes round. Stops when `alive` says so. */
export function inTurn(jobs: readonly (() => void)[], next: (go: () => void) => void, alive: () => boolean = () => true, perFrame = PER_FRAME): void {
  let at = 0;
  const go = (): void => {
    if (!alive()) return;
    for (const end = Math.min(jobs.length, at + perFrame); at < end; at++) jobs[at]();
    if (at < jobs.length) next(go);
  };
  go();
}
