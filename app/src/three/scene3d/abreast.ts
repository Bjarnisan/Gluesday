/**
 * Sheets of a card laid down side by side (build.ts). A sheet has to know how high everything lies that it is laid on, and nothing else: so it waits for
 * the sheets before it that it overlaps, and for no others. (Also for a film, which lifts nothing: it reads the ground as it is before what comes later
 * is laid on it.) While one of them waits for a worker (photo.ts Beside) the page goes on with the next that
 * can. What comes out is taken in the order of the card, whichever was ready first, and so every number is what it was one after the other.
 *
 * Only for work that says it can wait; without workers sheets are laid down one after the other as ever.
 */
import type { Ask, Beside } from './photo';

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** Sheets this near to each other wait for each other too, mm: what lies under a sheet is read a cell or two past its edge. */
export const NEAR_MM = 1.5;
/** So many are on their way at most: each keeps its lattices meanwhile. */
const MOST = 48;

interface Slot<T, S> {
  box: Box;
  work: Generator<void, T>;
  /** What the builder had in hand when this work was begun or last let go. */
  state: S;
  /** Before it: those still at work that it overlaps. */
  after: Slot<T, S>[];
  on: Ask | null;
  done: boolean;
  got: T | null;
}

export class Abreast<T, S> {
  private open: Slot<T, S>[] = [];

  /** `swap`: puts this state in the builder's hand and gives back the one that was there. `take`: called with what each made, in their order. */
  constructor(private beside: Beside, private swap: (s: S) => S, private take: (got: T) => void) {}

  /** The next sheet in the order of the card. `state`: what its work finds in the builder's hand. */
  *add(box: Box, state: S, work: Generator<void, T>): Generator<void, void> {
    while (this.open.length >= MOST) yield* this.step();
    const near = (b: Box): boolean => b.x0 < box.x1 + NEAR_MM && box.x0 < b.x1 + NEAR_MM && b.y0 < box.y1 + NEAR_MM && box.y0 < b.y1 + NEAR_MM;
    this.open.push({ box, work, state, after: this.open.filter((s) => !s.done && near(s.box)), on: null, done: false, got: null });
  }

  /** What has been made and not been taken yet, in the order of the card (asked by a sheet for what lies under it: that is all there). */
  *made(): Iterable<T> {
    for (const s of this.open) if (s.done) yield s.got!;
  }

  /** Until all are made and taken. */
  *all(): Generator<void, void> {
    while (this.open.length) yield* this.step();
  }

  /** One step of the first that can go on. */
  private *step(): Generator<void, void> {
    const s = this.open.find((q) => !q.done && (!q.on || q.on.done) && q.after.every((b) => b.done));
    if (!s) {
      // (all wait for workers: whoever runs the steps waits with them)
      this.beside.waits = this.open.find((q) => !q.done && q.on && !q.on.done)?.on ?? null;
      return yield;
    }
    const mine = this.swap(s.state);
    this.beside.waits = null;
    let r: IteratorResult<void, T>;
    try {
      r = s.work.next();
    } finally {
      s.state = this.swap(mine);
    }
    s.on = this.beside.waits;
    this.beside.waits = null;
    if (r.done) {
      s.done = true;
      s.got = r.value;
      let n = 0;
      while (n < this.open.length && this.open[n].done) n++;
      for (const q of this.open.splice(0, n)) this.take(q.got!);
    }
    // (one that has only just asked a worker: the next can go on at once)
    if (!s.on) yield;
  }
}
