/**
 * The tracer of a photo, made ahead: the driver needs seconds for its shader the first time, and they can start before the window is open.
 * One is kept at most; whoever takes it disposes of it. (Starting when the pointer rests on the menu row was tried: 5 against 5 openings showed no clear gain.)
 */
import { RayTracer } from '../tracer';
import type { Need } from './needs';

/** One nobody asked for gives its memory back after this, ms. */
const KEEP_MS = 120_000;
let kept: { needs: ReadonlySet<Need>; tracer: Promise<RayTracer>; timer: ReturnType<typeof setTimeout> } | null = null;

export const covers = (has: ReadonlySet<Need>, wants: ReadonlySet<Need>): boolean => [...wants].every((n) => has.has(n));

export function tracerSoon(needs: ReadonlySet<Need>): void {
  if (kept && covers(kept.needs, needs)) return;
  drop();
  const tracer = RayTracer.create('photo', needs);
  tracer.catch(() => undefined); // (told when the photo is asked for)
  kept = { needs, tracer, timer: setTimeout(drop, KEEP_MS) };
}

/** The one made ahead, if it knows enough; else a new one. */
export function takeTracer(needs: ReadonlySet<Need>): { needs: ReadonlySet<Need>; tracer: Promise<RayTracer> } {
  tracerSoon(needs);
  const { needs: has, tracer, timer } = kept!;
  clearTimeout(timer);
  kept = null;
  return { needs: has, tracer };
}

/**
 * The tracer for finished sheets that need `needs`: the one at hand if its shader knows all of it. If the guess was short, that one is
 * put away and one is built that knows both (rare; the driver starts once more).
 */
export function tracerFor<T extends { needs: ReadonlySet<Need>; tracer: Promise<{ dispose(): void }> }>(had: T | null, needs: ReadonlySet<Need>, take: (needs: ReadonlySet<Need>) => T): T {
  if (had && covers(had.needs, needs)) return had;
  void had?.tracer.then((t) => t.dispose(), () => undefined);
  return take(new Set([...(had?.needs ?? []), ...needs]));
}

/** The graphics card refused the work of the one held (tracer.ts `failed`): it is let go of like a lost one, and the next photo has a new one. */
export async function refused(had: { tracer: Promise<{ failed: string | null; dispose(): void }> } | null): Promise<boolean> {
  const t = await had?.tracer.catch(() => null);
  return !!t?.failed && (t.dispose(), true);
}

/** The one made ahead is not wanted (a card that needs another program, tracer.ts split): its memory back at once. */
export const dropAhead = (): void => drop();

function drop(): void {
  if (!kept) return;
  clearTimeout(kept.timer);
  void kept.tracer.then((t) => t.dispose(), () => undefined);
  kept = null;
}
