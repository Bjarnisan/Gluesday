/**
 * When the interface may follow a change of skill (UI-37, UI-38, UI-40). Pure: the clock and the timers are handed in.
 *
 *   snap   a card was opened: take the new look at once, nobody "changed" anything
 *   live   the slider is being dragged, or a key held: at most one per 50 ms, and only looks without a shape may follow
 *   wave   a change that is done: a level button, a preset, a reset, a style, a new card, undo, redo, or a drag let go
 *          (then 150 ms after the pointer came up, so nothing moves under a finger that is just leaving)
 */
export const LIVE_EVERY_MS = 50;
export const SETTLE_MS = 150;

export interface CraftSignal {
  kind: 'snap' | 'live' | 'wave';
  /** The level the interface was last fully dressed for. */
  from: number;
  to: number;
}

export interface SignalClock {
  now(): number;
  /** Runs `fn` after `ms`; returns the way to cancel it. */
  after(ms: number, fn: () => void): () => void;
}

export interface MakerSignal {
  /** The skill is now `skill`. `opened`: because a card was opened. */
  skill(skill: number, opened?: boolean): void;
  /** A pointer went down (true) or came up (false), or a key is being held (true) or was let go (false). */
  holding(on: boolean): void;
  dispose(): void;
}

export function createMakerSignal(first: number, clock: SignalClock, emit: (s: CraftSignal) => void): MakerSignal {
  /** Fully dressed for this. */
  let worn = first;
  /** The newest skill, and the newest one shown at all. */
  let now = first;
  let shown = first;
  let held = false;
  let lastLive = -Infinity;
  let cancelLive: (() => void) | null = null;
  let cancelSettle: (() => void) | null = null;

  const stopTimers = () => {
    cancelLive?.();
    cancelSettle?.();
    cancelLive = cancelSettle = null;
  };
  const live = () => {
    cancelLive = null;
    lastLive = clock.now();
    if (now === shown) return;
    shown = now;
    emit({ kind: 'live', from: worn, to: now });
  };
  const wave = () => {
    stopTimers();
    if (now === worn) {
      live(); // dragged there and back: only the live looks have to return
      return;
    }
    const from = worn;
    worn = shown = now;
    emit({ kind: 'wave', from, to: now });
  };

  return {
    skill(skill, opened) {
      if (opened) {
        stopTimers();
        const from = worn;
        worn = shown = now = skill;
        if (from !== skill) emit({ kind: 'snap', from, to: skill });
        return;
      }
      if (skill === now) return;
      now = skill;
      if (!held && !cancelSettle) {
        wave();
        return;
      }
      if (!cancelLive) {
        const wait = lastLive + LIVE_EVERY_MS - clock.now();
        if (wait <= 0) live();
        else cancelLive = clock.after(wait, live);
      }
    },
    holding(on) {
      if (on === held) return;
      held = on;
      if (on) {
        cancelSettle?.(); // grabbed again before it settled: still the same change
        cancelSettle = null;
      } else if (now !== worn || shown !== worn) cancelSettle = clock.after(SETTLE_MS, wave);
    },
    dispose: stopTimers,
  };
}
