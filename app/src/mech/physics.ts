/**
 * How one moving part follows the hand. Pure, no drawing. `pos` 0 = at rest (door shut, figure down), 1 = at the stop.
 *
 *  - paper rubs: below a small difference the part stays where it is, then it slips after the hand (more, the rougher it was cut)
 *  - Daycare and thereabouts: the first pull jams halfway. Letting go and pulling again always takes it to the end
 *  - Weekend crafter: it catches for a moment and gives way
 *  - God-like: no friction to feel, no play, no swing
 */
import type { MechKind } from '../model/types';

/** What the part does when it is let go. */
const LET_GO: Record<MechKind, 'fall' | 'stay' | 'back'> = { flap: 'fall', pullup: 'stay', jack: 'back', wheel: 'stay' };

export interface MotionOptions {
  kind: MechKind;
  /** 0 Daycare .. 1 God-like. */
  skill: number;
  seed: number;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class Motion {
  pos = 0;
  vel = 0;
  /** Where the hand wants it. */
  target = 0;
  held = false;
  /** The hand pulls and it does not come: the paper bows. 0..1. */
  strain = 0;
  /** It stopped short and wants a second pull. */
  jammed = false;
  /** A tap: it goes by itself to here. */
  private going: number | null = null;
  private freed = false;
  private readonly loose: number;
  private readonly jamAt: number;
  readonly turns: boolean;

  constructor(private readonly o: MotionOptions) {
    this.loose = clamp(1 - o.skill, 0, 1);
    this.jamAt = 0.4 + ((o.seed >>> 3) % 100) / 700;
    this.turns = o.kind === 'wheel';
  }

  /** It goes by itself, as if somebody pulled it. */
  get shown(): boolean {
    return this.going !== null;
  }

  private get jams(): boolean {
    return this.loose >= 0.7;
  }

  grab(): void {
    // the second pull: whatever had caught is free now
    if (this.jammed) this.freed = true;
    this.jammed = false;
    this.held = true;
    this.going = null;
    this.target = this.pos;
  }

  drag(to: number): void {
    this.target = this.turns ? to : clamp(to, 0, 1);
  }

  release(): void {
    this.held = false;
    this.strain = 0;
    if (this.jammed && LET_GO[this.o.kind] !== 'back') {
      this.target = this.pos;
      return;
    }
    const how = LET_GO[this.o.kind];
    if (how === 'stay') this.target = this.pos;
    else if (how === 'back') this.target = 0;
    // a door past the middle falls open, else it falls shut (a jammed one stays ajar, above)
    else this.target = this.pos > 0.4 ? 1 : 0;
  }

  /** A click, a tap or the space bar: to the other end by itself. A string is pulled and let go; a wheel goes on by `step`. */
  tap(step = 1 / 6): void {
    if (this.jammed) this.freed = true;
    this.jammed = false;
    // (against the clock, so that the next picture comes and not the last one)
    if (this.turns) this.going = Math.round((this.pos - step) / step) * step;
    else this.going = this.going === 1 || (this.going === null && this.pos > 0.7) ? 0 : 1;
  }

  /** To a place, without a hand (closing it again before the card is worked on). */
  send(to: number): void {
    this.held = false;
    this.jammed = false;
    this.freed = true;
    this.going = to;
  }

  /** One step of `dt` seconds. True while something still moves. */
  step(dt: number): boolean {
    let left = Math.min(dt, 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 240);
      this.tick(h);
      left -= h;
    }
    const quiet = Math.abs(this.vel) < 0.004 && !this.held && this.going === null;
    if (quiet) this.vel = 0;
    return !quiet;
  }

  private tick(h: number): void {
    const L = this.loose;
    const free = this.going === null && !this.held;
    let aim = this.going ?? this.target;
    this.strain = 0;
    if (!this.turns && !this.freed && aim > this.pos) {
      if (this.jams && aim > this.jamAt && this.pos <= this.jamAt + 0.02) {
        // it sticks: the paper gives a little, and that is all
        this.strain = clamp((aim - this.jamAt) * 2, 0, 1);
        if (this.pos > this.jamAt - 0.03) this.jammed = true;
        aim = this.jamAt + this.strain * 0.015;
        if (this.jammed && this.going !== null) {
          this.going = null;
          this.target = aim;
          if (LET_GO[this.o.kind] === 'back') this.target = 0;
        }
      } else if (!this.jams && L > 0.2 && aim > this.jamAt && aim < this.jamAt + L * 0.24 && this.pos > this.jamAt - 0.03 && this.pos <= this.jamAt) {
        // it catches, and lets go once the hand has pulled a bit further
        this.strain = (aim - this.jamAt) / (L * 0.24);
        aim = this.jamAt;
      }
    }
    const slow = this.going !== null;
    // a tap moves at the pace of a hand, not of a spring
    if (slow) aim = this.pos + clamp(aim - this.pos, -0.16, 0.16);
    const k = this.held || slow ? 520 - 180 * L : this.o.kind === 'jack' ? 190 : this.o.kind === 'flap' ? 70 : 220;
    // underdamped where paper flops: a falling door, a limb swinging back
    const flop = free && (this.o.kind === 'flap' || this.o.kind === 'jack') ? 1 - 0.62 * L : 1;
    const c = 2 * Math.sqrt(k) * flop;
    const off = aim - this.pos;
    // rubbing paper sits still until it is pulled hard enough (never at the very ends: those are always reached)
    const rub = this.held && aim > 0.02 && aim < 0.98 ? 0.03 * L : 0;
    if (rub && Math.abs(off) < rub && Math.abs(this.vel) < 0.25) {
      this.vel = 0;
      return;
    }
    this.vel += (k * off - c * this.vel) * h;
    this.pos += this.vel * h;
    if (!this.turns) {
      const max = 1;
      if (this.pos > max) {
        this.pos = max;
        this.vel *= -0.25 * L;
      } else if (this.pos < 0) {
        this.pos = 0;
        this.vel *= this.o.kind === 'flap' ? -0.3 * L : 0;
      }
    }
    if (this.going !== null && Math.abs(this.going - this.pos) < 0.003 && Math.abs(this.vel) < 0.12) {
      const at = this.going;
      this.going = null;
      this.pos = at;
      this.vel = 0;
      this.target = at;
      if (at !== 0 && LET_GO[this.o.kind] === 'back') this.target = 0;
    }
    if (!this.turns && this.pos < 0.02 && !this.held && this.going === null) this.freed = false;
  }
}
