/**
 * Listens to the window for the few signals the estimates of mood.ts need (DOC-153..156): clicks on one spot, a pointer that
 * turns back and forth, fast drags, notes that come and go, and whether the window is in front. Only the kind and the time of
 * a signal go to mood.ts; nothing is kept here beyond the last second, and nothing is listened to while Lively paper is off.
 */
import type { Mood } from './mood';
import { onNotice } from './notices';
import { useMotionSettings } from './settings';

/** This many sharp turns within the window below count as one 'erratic' signal. */
const TURNS = 6;
const TURN_WINDOW_MS = 900;
const TURN_PX = 40;
const NOTE = '.pp-toast-warn, .pp-toast-error';

/** Counts quick back-and-forth turns of the pointer. Pure. */
export class TurnCounter {
  private from: { x: number; y: number } | null = null;
  private dir: [number, number] | null = null;
  private turns: number[] = [];
  /** True when this move completes a burst. */
  move(t: number, x: number, y: number): boolean {
    if (!this.from) {
      this.from = { x, y };
      return false;
    }
    const dx = x - this.from.x, dy = y - this.from.y, d = Math.hypot(dx, dy);
    if (d < TURN_PX) return false;
    const u: [number, number] = [dx / d, dy / d];
    this.from = { x, y };
    if (this.dir && this.dir[0] * u[0] + this.dir[1] * u[1] < -0.5) this.turns = [...this.turns.filter((q) => t - q < TURN_WINDOW_MS), t];
    this.dir = u;
    if (this.turns.length < TURNS) return false;
    this.turns = [];
    return true;
  }
  reset(): void {
    this.from = this.dir = null;
    this.turns = [];
  }
}

/** Starts listening; returns a function that stops. Turning Lively paper off stops it and forgets everything. */
export function watchMood(mood: Mood, now: () => number): () => void {
  let off: (() => void) | null = null;
  const on = (): (() => void) => {
    const turns = new TurnCounter();
    let last: { t: number; x: number; y: number } | null = null;
    let fastest = 0;
    let noteAt = -Infinity;
    onNotice(() => {
      noteAt = now();
      mood.feed({ t: noteAt, kind: 'notice' });
    });
    const down = (e: PointerEvent): void => {
      turns.reset();
      fastest = 0;
      last = { t: now(), x: e.clientX, y: e.clientY };
      mood.feed({ t: now(), kind: 'click', x: e.clientX, y: e.clientY });
      if (e.target instanceof Element && e.target.closest(NOTE)) mood.feed({ t: now(), kind: 'notice-closed', afterMs: now() - noteAt });
    };
    const move = (e: PointerEvent): void => {
      const t = now();
      if (!e.buttons) {
        if (turns.move(t, e.clientX, e.clientY)) mood.feed({ t, kind: 'erratic' });
        return;
      }
      if (last && t - last.t >= 12) {
        fastest = Math.max(fastest, (Math.hypot(e.clientX - last.x, e.clientY - last.y) / (t - last.t)) * 1000);
        last = { t, x: e.clientX, y: e.clientY };
      }
    };
    const up = (): void => {
      if (fastest > 0) mood.feed({ t: now(), kind: 'flick', speed: fastest });
      fastest = 0;
      last = null;
    };
    const vis = (): void => mood.feed({ t: now(), kind: 'visible', on: !document.hidden });
    const opts = { capture: true, passive: true } as const;
    addEventListener('pointerdown', down, opts);
    addEventListener('pointermove', move, opts);
    addEventListener('pointerup', up, opts);
    document.addEventListener('visibilitychange', vis);
    return () => {
      removeEventListener('pointerdown', down, opts);
      removeEventListener('pointermove', move, opts);
      removeEventListener('pointerup', up, opts);
      document.removeEventListener('visibilitychange', vis);
      onNotice(null);
      mood.reset();
    };
  };
  const sync = (): void => {
    const want = useMotionSettings.getState().lively;
    if (want && !off) off = on();
    if (!want && off) {
      off();
      off = null;
    }
  };
  sync();
  const unsub = useMotionSettings.subscribe(sync);
  return () => {
    unsub();
    off?.();
    off = null;
  };
}
