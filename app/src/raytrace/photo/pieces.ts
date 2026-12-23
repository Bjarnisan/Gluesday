/**
 * How much work a photo hands the graphics card at a time. Windows restarts the driver when one piece holds the card for about two
 * seconds, and every program on the screen loses its pictures then. So the pieces are measured, and the next one is cut to fit: small at
 * first, never more than twice the one before, and much smaller at once when one took too long (a second program may have started). What
 * each part of the picture cost in the pass before is remembered: glitter costs many times what a bare table does, and the piece that
 * comes to it is cut before, not after. Where the cuts are does not change the picture: every dot is worked out by itself.
 */

/** A piece should hold the card this long, ms; one that took longer than MOST_MS halves the next one, whatever else is known. */
export const AIM_MS = 100, MOST_MS = 400;
/** The first piece of all, dots times samples; and what is aimed at while a part of the picture has not been measured yet, ms
 *  (the dearest part of a card with much glitter cost 36 times as much as a bare table). */
const FIRST = 1024, UNKNOWN_MS = 10;
/** The shader works in squares of 8 x 8 dots: all cuts are there. */
const CELL = 8;

export interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Cuts one picture after the other of the same size: `next` and `done` in turns, from the top left to the bottom right. */
export class Pieces {
  /** How long nothing at all takes, there and back, ms (measured by the tracer). It is not part of what a dot costs: counted in, small pieces would look dear and stay small for ever. */
  idle = 0;
  /** All the work so far without the trips, ms; whoever reads it sets it back. */
  work = 0;
  /** ms for one sample of one dot, in the last piece; 0 = nothing measured yet. */
  private cost = 0;
  private most = FIRST;
  /** The same for every row of cells in the pass before (0 = not known), and how much slower the card is now than then. */
  private before: Float64Array;
  private slower = 1;
  private ms: Float64Array;
  private area: Float64Array;

  constructor(readonly width: number, readonly height: number) {
    const n = Math.ceil(height / CELL);
    [this.before, this.ms, this.area] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  }

  /** What to do next, from x, y on, with so many samples for every dot. `aim`: ms. */
  next(x: number, y: number, samples: number, aim = AIM_MS): Piece {
    if (x === 0 && y === 0) {
      this.before = this.ms.map((ms, r) => (this.area[r] ? ms / this.area[r] : 0));
      this.ms.fill(0);
      this.area.fill(0);
    }
    const row = this.width * samples, at = y / CELL, first = this.guess(at), long = first.known ? aim : Math.min(aim, UNKNOWN_MS);
    const high = Math.min(CELL, this.height - y);
    if (x > 0 || row * high > this.most || row * high * first.cost > long) {
      const dots = Math.min(this.most, first.cost ? long / first.cost : Infinity) / (samples * high);
      return { x, y, w: Math.min(this.width - x, Math.max(CELL, Math.floor(dots / CELL) * CELL)), h: high };
    }
    let h = 0, ms = 0;
    for (let r = at; y + h < this.height; r++) {
      const { cost, known } = this.guess(r), more = Math.min(CELL, this.height - y - h);
      ms += row * more * cost;
      if (h && (ms > (known ? long : Math.min(long, UNKNOWN_MS)) || row * (h + more) > this.most)) break;
      h += more;
    }
    return { x: 0, y, w: this.width, h };
  }

  /** The piece took so long. */
  done(p: Piece, samples: number, ms: number): void {
    const area = p.w * p.h * samples, rows = Math.ceil(p.h / CELL), at = p.y / CELL;
    const own = Math.max(ms - this.idle, 0.1 * ms);
    this.work += own;
    this.cost = own / area;
    this.most = ms > MOST_MS ? Math.max(CELL * CELL, Math.min(this.most, area) / 2) : Math.max(this.most, 2 * area);
    let sum = 0, all = true;
    for (let r = at; r < at + rows; r++) (sum += this.before[r]), (all &&= this.before[r] > 0);
    if (all) {
      const now = this.cost / (sum / rows);
      this.slower = Math.min(16, Math.max(1 / 16, now > this.slower ? now : (now + this.slower) / 2));
    }
    // (the time of several rows is shared out as it was the pass before)
    for (let r = at; r < at + rows; r++) {
      this.ms[r] += all ? (own * this.before[r]) / sum : own / rows;
      this.area[r] += area / rows;
    }
  }

  private guess(r: number): { cost: number; known: boolean } {
    const was = this.before[r];
    return was > 0 ? { cost: was * this.slower, known: true } : { cost: this.cost, known: false };
  }
}
