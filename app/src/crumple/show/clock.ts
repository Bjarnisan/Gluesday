/**
 * The film's own time. It follows the clock on the wall, but never runs on over a picture that took long: whatever holds the page up,
 * the film only stands and goes on from there, so nothing of it (the throw!) is ever skipped. Where the calculation is not ready
 * yet the hands do not wait: they go back a little and press again, until there is more. Pure.
 */

/** No picture is farther from the one before, s: a throw of 1.7 s has 34 pictures at least. */
export const STEP_S = 0.05;
/** Once back and forth with the hands, s, and how far back that goes in the film (half of it). */
export const KNEAD_S = 0.9;
const KNEAD_BACK_S = 0.22;
/** Waited this long, s: they start. */
const PATIENCE_S = 0.08;

/** What is worked out so far, in s of the film. */
export interface Known {
  /** The last frame there is. */
  ready: number;
  /** The moment the ball is made (null = not yet). */
  ball: number | null;
  /** The ball has come to rest after the throw (null = the throw is not worked out). */
  still: number | null;
  /** What comes off the ball is known, and its pictures are there. */
  sorted: boolean;
  /** Everything is worked out: this is where the film ends (null = not yet). */
  end: number | null;
}

/** How far the film may be played: the throw only as a whole. */
export function playable(k: Known): number {
  if (k.ball !== null && !(k.still !== null && k.ready >= k.still && k.sorted)) return k.ball;
  return k.end ?? k.ready;
}

export class FilmClock {
  /** How far the film has come, s. */
  now = 0;
  /** The moment to show: behind `now` while the hands press again. */
  seen = 0;
  private turn = 0;
  private back = 0;
  private waited = 0;

  /** One picture later, `ms` after the last one. Returns the step taken, s. */
  tick(ms: number, k: Known): number {
    const dt = Math.min(STEP_S, Math.max(0, ms / 1000));
    const limit = playable(k);
    // (all may be worked out, and only the pictures of what comes off are missing: that is waiting too)
    const free = k.end !== null && limit === k.end;
    if (this.turn > 0) {
      this.turn += dt;
      if (this.turn >= KNEAD_S) this.turn = limit - this.now > 0.02 || free ? 0 : this.turn - KNEAD_S;
      this.seen = this.now - this.back * (1 - Math.cos((this.turn * 2 * Math.PI) / KNEAD_S));
      return dt;
    }
    const left = limit - this.now;
    // (short of frames it goes slower before it has none)
    if (left > 0) this.now = Math.min(limit, this.now + Math.min(dt, free ? dt : Math.max(dt * 0.15, left * 0.4)));
    this.waited = limit - this.now < 1e-3 && !free ? this.waited + dt : 0;
    if (this.waited > PATIENCE_S) {
      this.waited = 0;
      this.turn = 1e-6;
      this.back = Math.min(KNEAD_BACK_S, this.now * 0.4);
    }
    this.seen = this.now;
    return dt;
  }
}
