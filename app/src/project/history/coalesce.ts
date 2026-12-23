/**
 * Which edits merge into one undo step: the rule behind the store's `coalesce` option (state/store.ts updateProject).
 *
 * An edit with a coalesce key joins the newest undo step when that step was made by the same run of edits, with the same
 * key, and:
 *  - a drag holds the run (beginDrag .. endDrag): every edit of the drag joins the drag's step, however long the pointer
 *    rests between two edits, and the edits at release (the re-cut of a resize) join it too. One drag is one undo step;
 *  - otherwise (arrow keys held down, the wheel, typing in a number field) edits merge while they come less than
 *    COALESCE_WINDOW_MS apart.
 * The run belongs to the step it writes into (the step's id): once that step is not the newest any more (undone, jumped
 * past, taken back, or another step made after it) the next edit starts a new step, whatever the clock says.
 *
 * Why: the run used to be kept by the clock alone, 1.2 s after the last edit. A drag that rested longer than that (a
 * piece held still, then moved on; a long press of the glue brush; a slider held while the render catches up) made a
 * second undo step for the rest of the drag.
 *
 * A new drag always starts a new step (UI-L5: two quick drags of the same slider are two steps). A drag opened without a
 * key (a slider: it does not know the key its panel edits with) takes the key of its first coalescing edit.
 *
 * Pure: no store, no DOM. The one shared instance is `editRuns`; the store, the canvas gestures and the kit's Slider use it.
 */

/** Edits with the same key that come closer together than this merge into one step, outside a drag. */
export const COALESCE_WINDOW_MS = 1200;

export interface CoalesceRun {
  key: string;
  /** When its last edit was written (performance.now() ms). */
  t: number;
  /** The id of the undo step the run writes into. */
  step: string;
}

export class EditRuns {
  private run: CoalesceRun | null = null;
  private drag: { token: number; key: string | null } | null = null;
  private seq = 0;

  /** Does an edit with `key` at `now` join the newest undo step (`newest`: its id)? */
  joins(key: string | undefined, now: number, newest: string | undefined): boolean {
    const r = this.run;
    if (!key || !r || r.key !== key || newest === undefined || newest !== r.step) return false;
    if (this.drag && this.drag.key === key) return true;
    return now - r.t < COALESCE_WINDOW_MS;
  }

  /**
   * An edit went into the undo history: into the step `step` (a new one or the one it joined), with the coalesce `key`.
   * Without a key (or without a step id) the run ends: the next coalescing edit starts a new step.
   */
  wrote(key: string | undefined, now: number, step: string | undefined): void {
    if (!key || step === undefined) {
      this.run = null;
      return;
    }
    this.run = { key, t: now, step };
    if (this.drag && this.drag.key === null) this.drag.key = key;
  }

  /** Ends the run (undo, redo, a jump, a rewind, a save): the next coalescing edit starts a new step. An open drag stays open. */
  endRun(): void {
    this.run = null;
  }

  /** Ends the run and any open drag (the store's `endCoalesce`). */
  reset(): void {
    this.run = null;
    this.drag = null;
  }

  /**
   * A drag starts (pointer down): its edits are one undo step until `endDrag(token)`, however long it rests. Starts a new
   * run, so it never joins the step of an earlier drag. Replaces a drag that was never ended. Returns the drag's token.
   */
  beginDrag(key?: string): number {
    this.run = null;
    this.drag = { token: ++this.seq, key: key ?? null };
    return this.drag.token;
  }

  /** The drag `token` ended (pointer up or cancelled): its run ends too. Does nothing for a drag that is no longer open. */
  endDrag(token: number): void {
    if (!this.drag || this.drag.token !== token) return;
    this.drag = null;
    this.run = null;
  }

  /** A drag is open. */
  get dragging(): boolean {
    return this.drag !== null;
  }
}

/** The one instance the store and every drag handler share. */
export const editRuns = new EditRuns();

/** Starts a drag on the shared runs (see EditRuns.beginDrag). */
export function beginDrag(key?: string): number {
  return editRuns.beginDrag(key);
}

/** Ends the drag `token` on the shared runs (see EditRuns.endDrag). */
export function endDrag(token: number): void {
  editRuns.endDrag(token);
}
