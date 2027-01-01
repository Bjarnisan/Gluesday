/**
 * Sheets of a card laid down side by side (build.ts). A sheet has to know how high everything lies that it is laid on, and nothing else: so its laying
 * waits for the papers before it that lie under it, by their outlines, and for no others. Before it takes its own place it waits for all before it that
 * its box touches: its name goes by theirs, and a film (that lifts nothing) has to have read the ground first. While some wait for a worker (photo.ts
 * Beside) the page goes on with the next that can; and when it has nothing else to do it lays one itself. What comes out is taken in the order of the
 * card, whichever was ready first, and so every number is what it was one after the other.
 *
 * Only for work that says it can wait; without workers sheets are laid down one after the other as ever.
 */
import type { Ring } from '../../geometry/polygon';
import type { Box } from './apart';
import type { Ask, Beside } from './photo';

/** Sheets this near to each other wait for each other too, mm: what lies under a sheet is read a cell or two past its edge. */
export const NEAR_MM = 1.5;
/** So many are on their way at most: each keeps its lattices meanwhile. */
const MOST = 400;

/** Where a sheet is, in squares of a mm of the table; each square it touches, and those around. */
export interface Place { x: number; y: number; w: number; h: number; on: Uint8Array }
/** `rings`: its outline on the table, mm. `over`: so much further it reads what lies there. */
export function placeOf(rings: readonly Ring[], over = 0): Place {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const far = 1 + Math.ceil(over), x = Math.floor(x0) - far, y = Math.floor(y0) - far, w = Math.ceil(x1) + far - x + 1, h = Math.ceil(y1) + far - y + 1;
  if (!(x1 >= x0)) return { x: 0, y: 0, w: 0, h: 0, on: new Uint8Array(0) };
  const on = new Uint8Array(w * h), turn = new Uint8Array(w * h);
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], n = Math.ceil(4 * Math.max(Math.abs(bx - ax), Math.abs(by - ay)));
    for (let k = 0; k <= n; k++) on[(Math.floor(ay + ((by - ay) * k) / (n || 1)) - y) * w + Math.floor(ax + ((bx - ax) * k) / (n || 1)) - x] = 1;
    // (the middles of the squares right of this line, row by row: inside where it was turned an odd number of times)
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by) - y - 0.5)); j + y + 0.5 < Math.max(ay, by); j++) { const at = ax + ((bx - ax) * (j + y + 0.5 - ay)) / (by - ay); turn[j * w + Math.min(w - 1, Math.max(0, Math.ceil(at - x - 0.5)))] ^= 1; }
  }
  for (let j = 0; j < h; j++) for (let i = 0, t = 0; i < w; i++) { t ^= turn[j * w + i]; if (t) on[j * w + i] = 1; }
  // (along the rows, then down the columns)
  const wide = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on[j * w + i]) wide.fill(1, j * w + Math.max(0, i - far), j * w + Math.min(w - 1, i + far) + 1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (wide[j * w + i]) for (let q = Math.max(0, j - far); q <= Math.min(h - 1, j + far); q++) out[q * w + i] = 1;
  return { x, y, w, h, on: out };
}
export function touch(a: Place, b: Place): boolean {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  for (let y = y0; y < y1; y++) for (let x = x0, i = (y - a.y) * a.w + x0 - a.x, j = (y - b.y) * b.w + x0 - b.x; x < x1; x++, i++, j++) if (a.on[i] && b.on[j]) return true;
  return false;
}

export interface Put {
  box: Box;
  /** Where it lies; absent: all over its box. */
  place?: Place;
  /** A film: it lifts nothing. In its very first step it takes the heights under it along. */
  reads?: boolean;
  /** What can be made ready for it before it may be laid, whatever lies under it: done when there is nothing else to do. */
  ahead?: () => Generator<void, void>;
}

interface Slot<T, S> extends Put {
  work: Generator<void, T>;
  /** What the builder had in hand when this work was begun or last let go. */
  state: S;
  /** Before it, and still at work when it was added: what it lies on. */
  on: Slot<T, S>[];
  waits: Ask<unknown> | null;
  making: Generator<void, void> | null;
  begun: boolean;
  done: boolean;
  got: T | null;
}
/** It is in its place, or (a film) needs nothing any more of what lies there. */
const settled = (s: Slot<unknown, unknown>): boolean => s.done || (!!s.reads && s.begun);
const ready = (s: Slot<unknown, unknown>): boolean => !s.done && (!s.waits || s.waits.done) && (s.begun || s.on.every((b) => b.done));
/** A paper that came back, or may be laid now: others wait for it, and a worker may be free. */
const frees = (s: Slot<unknown, unknown>): boolean => !s.reads && (!!s.waits || !s.begun) && ready(s);

export class Abreast<T, S> {
  private open: Slot<T, S>[] = [];

  /** `swap`: puts this state in the builder's hand and gives back the one that was there. `take`: called with what each made, in their order. */
  constructor(private beside: Beside, private swap: (s: S) => S, private take: (got: T) => void) {}

  /**
   * The next sheet in the order of the card. `state`: what its work finds in the builder's hand. `work`: gets what to wait for (as for a worker) before
   * the sheet takes its place and its name.
   */
  *add(put: Put, state: S, work: (about: Ask<null>) => Generator<void, T>): Generator<void, void> {
    while (this.open.length >= MOST) yield* this.step();
    // (what came back meanwhile, and the papers that may be laid since: or the workers stand idle until all are in the row)
    for (let s; (s = this.open.find(frees)); ) yield* this.go(s);
    const { box } = put, near = this.open.filter(({ box: b, done }) => !done && b.x0 < box.x1 + NEAR_MM && box.x0 < b.x1 + NEAR_MM && b.y0 < box.y1 + NEAR_MM && box.y0 < b.y1 + NEAR_MM);
    const about: Ask<null> = { get done() { return near.every(settled); }, got: null };
    // (a film reads the ground in its first step, so all about it is there by then; paper lies on what its outline touches)
    const on = put.reads ? near.filter((b) => !b.reads) : near.filter((b) => !b.reads && (!put.place || !b.place || touch(put.place, b.place)));
    const slot: Slot<T, S> = { ...put, work: work(about), state, on, waits: null, making: null, begun: false, done: false, got: null };
    this.open.push(slot);
    // (begun at once if it can be: a worker may have it while the page makes the next one ready)
    if (ready(slot)) yield* this.go(slot);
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
    const s = this.open.find(frees) ?? this.open.find(ready) ?? (this.aside ? undefined : this.taken());
    if (!s && (this.meanwhile() || this.ahead())) return yield;
    if (!s) {
      // (all wait for workers: whoever runs the steps waits with them)
      this.beside.waits = this.open.find((q) => !q.done && q.waits && !q.waits.done)?.waits ?? null;
      return yield;
    }
    yield* this.go(s);
  }

  /** All wait for workers: the last of those that no worker has begun is the page's. */
  private taken(): Slot<T, S> | undefined {
    for (let i = this.open.length - 1; i >= 0; i--) { const s = this.open[i]; if (!s.done && s.waits && !s.waits.done && this.beside.take?.(s.waits)) return s; }
    return undefined;
  }

  /** Work that lies on nothing and that nobody in the row waits for: done when there is nothing else to do, and by end() at the latest. */
  private aside: { work: Generator<void, void>; state: S } | null = null;
  apart(state: S, work: Generator<void, void>): void { this.aside = { work, state }; }
  private meanwhile(): boolean {
    const a = this.aside;
    if (!a) return false;
    const mine = this.swap(a.state);
    try {
      if (a.work.next().done) this.aside = null;
    } finally {
      a.state = this.swap(mine);
    }
    return true;
  }
  /** Until all are made and taken, and that work is done too. */
  *end(): Generator<void, void> {
    yield* this.all();
    while (this.meanwhile()) yield;
  }

  /** One step of what can be made ready for the first that may not be laid yet. */
  private ahead(): boolean {
    const s = this.open.find((q) => !q.begun && q.ahead);
    if (!s) return false;
    const mine = this.swap(s.state);
    try {
      if ((s.making ??= s.ahead!()).next().done) s.ahead = undefined;
    } finally {
      s.state = this.swap(mine);
    }
    return true;
  }

  private *go(s: Slot<T, S>): Generator<void, void> {
    const mine = this.swap(s.state);
    this.beside.waits = null;
    let r: IteratorResult<void, T>;
    s.begun = true;
    try {
      r = s.work.next();
    } finally {
      s.state = this.swap(mine);
    }
    s.waits = this.beside.waits;
    this.beside.waits = null;
    if (r.done) {
      s.done = true;
      s.got = r.value;
      let n = 0;
      while (n < this.open.length && this.open[n].done) n++;
      for (const q of this.open.splice(0, n)) this.take(q.got!);
    }
    // (one that has only just asked a worker: the next can go on at once)
    if (!s.waits) yield;
  }
}
