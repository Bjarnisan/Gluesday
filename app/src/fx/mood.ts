/**
 * Two soft guesses, how quickly someone is working and how cross they seem, that only ever change how a deleted piece
 * leaves the card (DOC-150..162).
 *
 * Privacy: this lives in memory only. Nothing here is saved, logged or sent; no other module may store it (the scan test in
 * __tests__/privacy.test.ts checks both). Pure: every call takes the time in ms, nothing reads a clock.
 *
 * Pace: a running average of "how soon after the last edit": 0.5 s reads as 1, 6 s as 0; it fades when nothing happens.
 * Frustration: small signals add up without ever passing 1 (f += w (1 - f)); it halves every 40 s (15 s while the window is
 * hidden) and every calm edit takes off another 4 %.
 */
import { clamp01 } from './types';

export type EditOp = 'place' | 'delete' | 'recut' | 'move' | 'other';

export type MoodEvent =
  /** `ids` = the pieces it touched; `at` = where a moved piece ended (canvas px). */
  | { t: number; kind: 'edit'; op: EditOp; ids?: readonly string[]; at?: readonly [number, number] }
  | { t: number; kind: 'undo' | 'redo' }
  | { t: number; kind: 'select' }
  | { t: number; kind: 'click'; x: number; y: number }
  /** A drag's fastest speed, screen px/s. */
  | { t: number; kind: 'flick'; speed: number }
  /** The pointer (no button down) turned back and forth quickly. */
  | { t: number; kind: 'erratic' }
  /** A warning or an error note came up / was closed `afterMs` later. */
  | { t: number; kind: 'notice' }
  | { t: number; kind: 'notice-closed'; afterMs: number }
  | { t: number; kind: 'visible'; on: boolean };

/** What each signal adds (share of what is left up to 1). */
export const WEIGHTS = {
  /** Deleting a piece within 8 s of placing it. */
  deleteSoon: 0.18,
  /** The second and later delete within 6 s of the last one. */
  deleteAgain: 0.16,
  /** The third and later re-cut of one piece within 10 s. */
  recutAgain: 0.12,
  /** The third and later undo within 4 s. */
  undoBurst: 0.16,
  /** Undo, redo, undo ... within 3 s: each turn after the first. */
  flipFlop: 0.14,
  /** Three or more clicks on one spot within 0.7 s. */
  rageClick: 0.22,
  erratic: 0.05,
  /** A piece moved back to where it just was. */
  backAndForth: 0.12,
  noticeClosedFast: 0.08,
  notice: 0.06,
} as const;

export const HALF_LIFE_MS = 40_000;
export const HALF_LIFE_HIDDEN_MS = 15_000;
export const CALM_FACTOR = 0.96;
export const FLICK_PX_S = 2500;
/** Weight of the newest edit in the running pace. */
const PACE_MIX = 0.35;
/** After this long without an edit the pace starts to fade, halving every PACE_HALF_MS. */
const PACE_HOLD_MS = 6000;
const PACE_HALF_MS = 8000;

export interface MoodReading {
  pace: number;
  frustration: number;
}
export const CALM: Readonly<MoodReading> = Object.freeze({ pace: 0, frustration: 0 });

/** How brisk a gap between two edits is: 0.5 s = 1, 6 s = 0. */
export const paceOfGap = (ms: number): number => clamp01((6000 - ms) / 5500);

export class Mood {
  private pace = 0;
  private f = 0;
  /** When `f` was last brought up to date. */
  private fAt = 0;
  private hidden = false;
  private lastEdit = -Infinity;
  private lastSelect = -Infinity;
  private lastDelete = -Infinity;
  private placed = new Map<string, number>();
  private recuts = new Map<string, number[]>();
  private moves = new Map<string, { t: number; at: readonly [number, number] }[]>();
  private undos: number[] = [];
  private lastTurn: { t: number; kind: 'undo' | 'redo' } | null = null;
  private clicks: { t: number; x: number; y: number }[] = [];

  reset(): void {
    Object.assign(this, new Mood());
  }

  private settle(t: number): void {
    const dt = t - this.fAt;
    if (dt > 0) {
      this.f *= Math.pow(0.5, dt / (this.hidden ? HALF_LIFE_HIDDEN_MS : HALF_LIFE_MS));
      this.fAt = t;
    }
  }

  private add(w: number): void {
    this.f += w * (1 - this.f);
  }

  private paceAt(t: number): number {
    const idle = t - this.lastEdit - PACE_HOLD_MS;
    return idle > 0 ? this.pace * Math.pow(0.5, idle / PACE_HALF_MS) : this.pace;
  }

  read(t: number): MoodReading {
    this.settle(t);
    return { pace: clamp01(this.paceAt(t)), frustration: clamp01(this.f) };
  }

  feed(e: MoodEvent): void {
    if (!Number.isFinite(e.t)) return;
    this.settle(e.t);
    switch (e.kind) {
      case 'edit':
        this.edit(e);
        break;
      case 'undo':
      case 'redo': {
        if (e.kind === 'undo') {
          this.undos = [...this.undos.filter((t) => e.t - t < 4000), e.t];
          if (this.undos.length >= 3) this.add(WEIGHTS.undoBurst);
        }
        const l = this.lastTurn;
        if (l && l.kind !== e.kind && e.t - l.t < 3000) this.add(WEIGHTS.flipFlop);
        this.lastTurn = { t: e.t, kind: e.kind };
        break;
      }
      case 'select':
        this.lastSelect = e.t;
        break;
      case 'click': {
        const near = this.clicks.filter((c) => e.t - c.t < 700 && Math.hypot(c.x - e.x, c.y - e.y) < 14);
        this.clicks = [...near, { t: e.t, x: e.x, y: e.y }];
        if (this.clicks.length >= 3) this.add(WEIGHTS.rageClick);
        break;
      }
      case 'flick':
        if (e.speed > FLICK_PX_S) this.pace += 0.15 * (1 - this.pace);
        break;
      case 'erratic':
        this.add(WEIGHTS.erratic);
        break;
      case 'notice':
        this.add(WEIGHTS.notice);
        break;
      case 'notice-closed':
        if (e.afterMs < 900) this.add(WEIGHTS.noticeClosedFast);
        break;
      case 'visible':
        this.hidden = !e.on;
        break;
    }
  }

  private edit(e: Extract<MoodEvent, { kind: 'edit' }>): void {
    const gap = e.t - this.lastEdit;
    let v = paceOfGap(gap);
    if (e.t - this.lastSelect < 400) v = Math.max(v, 0.8); // picked and used at once
    if (e.op === 'delete' && e.t - this.lastDelete < 1500) v = 1; // a burst of deletes
    // the first edit says nothing about pace; a long rest starts again from what is left
    this.pace = Number.isFinite(gap) ? this.paceAt(e.t) * (1 - PACE_MIX) + v * PACE_MIX : 0;
    this.lastEdit = e.t;

    const before = this.f;
    const ids = e.ids ?? [];
    if (e.op === 'place') for (const id of ids) this.placed.set(id, e.t);
    if (e.op === 'delete') {
      if (ids.some((id) => e.t - (this.placed.get(id) ?? -Infinity) < 8000)) this.add(WEIGHTS.deleteSoon);
      if (e.t - this.lastDelete < 6000) this.add(WEIGHTS.deleteAgain);
      this.lastDelete = e.t;
      for (const id of ids) {
        this.placed.delete(id);
        this.recuts.delete(id);
        this.moves.delete(id);
      }
    }
    if (e.op === 'recut')
      for (const id of ids) {
        const l = [...(this.recuts.get(id) ?? []).filter((t) => e.t - t < 10_000), e.t];
        this.recuts.set(id, l);
        if (l.length >= 3) this.add(WEIGHTS.recutAgain);
      }
    if (e.op === 'move' && e.at)
      for (const id of ids) {
        const l = (this.moves.get(id) ?? []).filter((m) => e.t - m.t < 10_000);
        const at = e.at;
        const last = l[l.length - 1];
        const went = !!last && Math.hypot(last.at[0] - at[0], last.at[1] - at[1]) > 12;
        if (went && l.slice(0, -1).some((m) => Math.hypot(m.at[0] - at[0], m.at[1] - at[1]) < 12)) this.add(WEIGHTS.backAndForth);
        this.moves.set(id, [...l, { t: e.t, at }].slice(-6));
      }
    if (this.f === before && gap >= 1500) this.f *= CALM_FACTOR;
    // (never grows: only the newest few pieces matter)
    for (const m of [this.placed, this.recuts, this.moves] as Map<string, unknown>[]) while (m.size > 64) m.delete(m.keys().next().value as string);
  }
}
