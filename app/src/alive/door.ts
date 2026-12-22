/**
 * When the card comes alive. This and install.ts are all that load with the app: one sleeping timeout and a few passive
 * listeners; nothing runs while it waits. The show itself (./show and what it needs) is loaded the first time.
 */
import type { Show } from './show';

/** Away from the program this long. Past the paper cat's own visit, and longer than anybody sits and looks at a card. */
export const WAIT_MS = 10 * 60_000;
/** A surprise, not a habit: at most once a day. */
export const GAP_MS = 24 * 3_600_000;
/** "Put everything back" was not a yes: leave them alone for a week. */
export const PUT_BACK_GAP_MS = 7 * GAP_MS;
export const RETRY_MS = 60_000;

/** What the person is told when it did not start (menu only). */
export type CallResult = 'came' | 'busy' | 'nothing' | 'failed';

export interface Act {
  show: Show | null;
  /** Makes the change to the card (once, after everything has landed). */
  keep(): void;
}

export interface DoorDeps {
  now(): number;
  welcome(): boolean;
  reducedMotion(): boolean;
  /** Something is going on that it must not walk into (`invited`: asked for from the menu). */
  busy(invited: boolean): boolean;
  /** Not before this time (kept on this computer, so that a reload does not bring it back sooner). */
  notBefore: { get(): number; set(t: number): void };
  /** Gets everything ready. 'nothing': no piece would move (invited: a show that changes nothing is still given). */
  open(invited: boolean, stillWanted: () => boolean): Promise<Act | 'nothing' | null>;
  /** The lamp is going out / it is over. */
  onStage(on: boolean): void;
}

type State = 'idle' | 'preparing' | 'playing' | 'settling';

export function createDoor(deps: DoorDeps) {
  let state: State = 'idle';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inputAt = deps.now();
  let act: Act | null = null;
  let invitedNow = false;
  let cancelled = false;
  let disposed = false;

  const clear = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const wait = (ms: number): void => {
    clear();
    timer = setTimeout(() => void due(), Math.max(0, ms));
  };
  /** Sets the one timeout; none at all when it is not to happen by itself. */
  function arm(): void {
    clear();
    if (disposed || state !== 'idle' || !deps.welcome() || deps.reducedMotion()) return;
    wait(Math.max(inputAt + WAIT_MS, deps.notBefore.get()) - deps.now());
  }

  const over = (): void => {
    state = 'idle';
    act = null;
    deps.onStage(false);
    arm();
  };

  async function start(invited: boolean): Promise<CallResult> {
    if (state !== 'idle') return 'busy';
    clear();
    state = 'preparing';
    invitedNow = invited;
    cancelled = false;
    let got: Act | 'nothing' | null = null;
    try {
      got = await deps.open(invited, () => !disposed && !cancelled && !deps.busy(invited));
    } catch (e) {
      console.warn('the card comes alive', e);
    }
    if (got === 'nothing' || !got || cancelled || disposed) {
      if (got && got !== 'nothing') got.show?.vanish();
      state = 'idle';
      // nothing to wake, or it could not be shown: not again for a good while
      if (!disposed && !invited && deps.welcome() && !deps.reducedMotion()) wait(got === 'nothing' || !got ? WAIT_MS : RETRY_MS);
      else arm();
      return got === 'nothing' ? 'nothing' : 'failed';
    }
    act = got;
    state = 'playing';
    deps.notBefore.set(deps.now() + GAP_MS);
    deps.onStage(true);
    if (!act.show) {
      // (reduced motion, asked for from the menu: no walk, straight to what is left of it)
      state = 'settling';
      act.keep();
      over();
    }
    return 'came';
  }

  async function due(): Promise<void> {
    timer = null;
    if (disposed || state !== 'idle' || !deps.welcome() || deps.reducedMotion()) return;
    const at = Math.max(inputAt + WAIT_MS, deps.notBefore.get());
    if (deps.now() < at) return wait(at - deps.now());
    if (deps.busy(false)) return wait(RETRY_MS);
    await start(false);
  }

  /** The person is back: the lamp comes on, everything hurries to stick itself down, and only then is the card changed. */
  async function wake(): Promise<void> {
    const mine = act;
    if (state !== 'playing' || !mine?.show) return;
    state = 'settling';
    try {
      if ((await mine.show.settle()) && act === mine) {
        mine.keep();
        await mine.show.leave();
      }
    } catch (e) {
      console.warn('the card comes alive', e);
      mine.show.vanish();
    }
    if (act === mine) over();
  }

  return {
    arm,
    /** From the menu: now, whether or not it is turned off. */
    callNow: (): Promise<CallResult> => (deps.busy(true) ? Promise.resolve('busy') : start(true)),
    /** A key, a button, a wheel or a finger (a real move of the mouse counts the same). */
    input(): void {
      inputAt = deps.now();
      if (state === 'preparing' && !invitedNow) cancelled = true;
      else if (state === 'playing') void wake();
    },
    wake,
    /** Something else took over (the card changed under us, a dialog, printing): gone, and the card as it was. */
    abort(): void {
      cancelled = true;
      if (state !== 'playing' && state !== 'settling') return;
      act?.show?.vanish();
      over();
    },
    state: (): State => state,
    invited: (): boolean => invitedNow,
    timed: (): boolean => timer !== null,
    dispose(): void {
      disposed = true;
      clear();
      act?.show?.vanish();
      act = null;
      state = 'idle';
      deps.onStage(false);
    },
  };
}

export type Door = ReturnType<typeof createDoor>;
