/**
 * When the paper cat comes. This is all of the cat that loads with the app: one sleeping timeout and a few passive listeners.
 * The cat itself (./visit and what it needs) is loaded the first time it visits.
 */
import type { Visit, VisitOptions } from './visit';

/** Never in the first minutes: the first visit is 4 to 7 minutes after the start. */
export const FIRST_MS: [number, number] = [4 * 60_000, 7 * 60_000];
/** At most every ten minutes, counted from the moment the last visit ended. */
export const AGAIN_MS: [number, number] = [10 * 60_000, 20 * 60_000];
/** Hands must have been still this long. */
export const QUIET_MS = 8_000;
export const RETRY_MS = 20_000;
/** The pieces are cut this long before a visit is due, one at a time while the hands are still. */
export const PREPARE_LEAD_MS = 90_000;
/** How still is still enough to cut one piece. */
export const IDLE_MS = 1_500;

export type CallResult = 'came' | 'no-room' | 'busy' | 'here';

/** A visitor's own times (the paper cat's are the defaults; the little sibling uses the same door with others). */
export interface DoorTimes {
  firstMs: [number, number];
  againMs: [number, number];
  quietMs: number;
  retryMs: number;
  prepareLeadMs: number;
}
export const CAT_TIMES: DoorTimes = { firstMs: FIRST_MS, againMs: AGAIN_MS, quietMs: QUIET_MS, retryMs: RETRY_MS, prepareLeadMs: PREPARE_LEAD_MS };

export interface DoorDeps {
  now(): number;
  random(): number;
  welcome(): boolean;
  reducedMotion(): boolean;
  /** Something is going on that the cat must not walk into (`invited`: the person asked for it from a menu). */
  busy(invited: boolean): boolean;
  /** When the last visit ended (kept on this computer, so that a reload does not bring it back sooner). */
  lastVisit: { get(): number; set(t: number): void };
  visit(o: VisitOptions): Promise<Visit | null>;
  /** Cuts the pieces ahead of time, doing each step only when `quiet()`. */
  prepare(quiet: () => boolean): Promise<void>;
}

export function createDoor(deps: DoorDeps, times: DoorTimes = CAT_TIMES) {
  const start = deps.now();
  const between = ([a, b]: [number, number]): number => a + (b - a) * deps.random();
  const firstAt = start + between(times.firstMs);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let here: Visit | null = null;
  let coming = false;
  let disposed = false;
  let inputAt = start;
  let hands = 0;

  const clear = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const wait = (ms: number): void => {
    clear();
    timer = setTimeout(() => void due(), Math.max(0, ms));
  };
  /** Sets the one timeout for the next visit of its own accord; none at all when it is not to come. */
  function arm(): void {
    clear();
    if (disposed || here || coming || !deps.welcome() || deps.reducedMotion()) return;
    const last = deps.lastVisit.get();
    const at = last ? Math.max(firstAt, last + between(times.againMs)) : firstAt;
    const early = at - times.prepareLeadMs - deps.now();
    if (early <= 0) return getReady(at);
    timer = setTimeout(() => getReady(at), early);
  }

  const quiet = (): boolean => !hands && deps.now() - inputAt >= IDLE_MS && !deps.busy(false);
  function getReady(at: number): void {
    deps.prepare(quiet).catch((e) => console.warn('paper cat', e));
    wait(at - deps.now());
  }

  async function come(invited: boolean): Promise<CallResult> {
    if (here) return 'here';
    if (coming) return 'here';
    coming = true;
    clear();
    const asked = inputAt;
    let v: Visit | null = null;
    try {
      v = await deps.visit({
        reducedMotion: deps.reducedMotion(),
        invited,
        // while the cat was being cut out: did the person go back to work, or open something?
        stillWanted: () => !disposed && (invited || (deps.welcome() && inputAt === asked && !hands)) && !deps.busy(invited),
        onGone: () => {
          here = null;
          deps.lastVisit.set(deps.now());
          arm();
        },
      });
    } catch (e) {
      console.warn('paper cat', e);
    }
    coming = false;
    if (v) {
      here = v;
      return 'came';
    }
    if (!disposed && deps.welcome() && !deps.reducedMotion()) wait(times.retryMs);
    return 'no-room';
  }

  async function due(): Promise<void> {
    timer = null;
    if (disposed || !deps.welcome() || deps.reducedMotion()) return;
    if (hands || deps.now() - inputAt < times.quietMs || deps.busy(false)) return wait(times.retryMs);
    await come(false);
  }

  return {
    arm,
    /** From the menu: now, whether or not it has been told to stay away. */
    callNow: (): Promise<CallResult> => (deps.busy(true) ? Promise.resolve('busy') : come(true)),
    /** Told to stay away (or the choice changed): the cat that is here goes, and no more are timed. */
    sendAway(): void {
      clear();
      here?.leave();
    },
    input(): void {
      inputAt = deps.now();
    },
    /** A button or a finger went down (true) or all came up (false): no cat during a drag. */
    held(on: boolean): void {
      hands = on ? 1 : 0;
      inputAt = deps.now();
    },
    visiting: (): boolean => !!here,
    timed: (): boolean => timer !== null,
    dispose(): void {
      disposed = true;
      clear();
      here?.vanish();
    },
  };
}

export type Door = ReturnType<typeof createDoor>;
