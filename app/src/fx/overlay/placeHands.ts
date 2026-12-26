/**
 * View > Show hands, while pieces are placed and moved: a hand cut out of card brings the piece, presses it down and leaves (hands/). Loaded
 * only when the switch is on. It draws under and over the piece on the canvas of the placing animation, which never takes a click.
 */
import { armAt, awayPressed, COME_MS, GO_MS, outsideOf, paint, PLACE_MS, SeeThrough, sizeOf, type Pose, type Room, type Who } from '../../hands/hold';
import { acrossOf, awayAt, gripOf } from '../../hands/path';
import { takes } from '../../hands/shape';
import { IN_AIR, mannerOf, type How } from '../arriveMotion';
import { clamp01, smooth, type Pt } from '../types';

export { COME_MS, GO_MS };
export type { Pose, Room, Who };
/** With hands the coming down itself takes this many times as long (hands/hold.ts PLACE_MS). */
export const SLOWER = (PLACE_MS - COME_MS - GO_MS) / mannerOf(0.5).ms;
/** When a letter gets its tap, share of its time: just down. */
const TAP = 0.72;
/** The very ends of the fingers, mm on the hand: beside a thread's end and at the end of a needle, so that it comes out from between them. */
const BESIDE: Pt = [-11, 69];

/** A piece that comes: px, on its spot. */
export interface Coming {
  rings: Pt[][];
  how: How;
  tape: boolean;
  /** Along this it is laid or rolled down. */
  line: Pt[] | null;
  startMs: number;
  ms: number;
  /** Sewn: where the needle is held at this share of its time, px. */
  needle?: (u: number) => Pt;
}
/** Where a piece is at the moment, against its spot. */
export type Moved = (p: Pt) => Pt;

const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const boxOf = (rings: Pt[][]) => {
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
/** The point `share` of the way along a line. */
export function along(line: Pt[], share: number): Pt {
  const l = line.map((p, i) => (i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0));
  let left = clamp01(share) * l.reduce((s, v) => s + v, 0);
  for (let i = 1; i < line.length; i++) {
    if (left <= l[i]) return mix(line[i - 1], line[i], l[i] ? left / l[i] : 0);
    left -= l[i];
  }
  return line[line.length - 1];
}

/** The hand for pieces that come down. Times are ms since the pieces are there. */
export class BringingHand {
  readonly endMs: number;
  private readonly overMs: number;
  private readonly grip: Pt;
  private readonly takes: 'pinch' | 'tips';
  private readonly stops: { at: Pt; ms: number }[];
  /** Where it had the piece last. */
  private held: Pt | null = null;
  /** So much further out than the hand alone, so that a big piece starts out of view too. */
  private readonly ahead: number;

  constructor(private readonly who: Who, private readonly room: Room, private readonly things: Coming[], private readonly there = false) {
    this.overMs = Math.max(...things.map((t) => t.startMs + t.ms));
    const one = things[0];
    this.endMs = (this.single && one.how === 'drop' ? one.startMs : this.overMs) + GO_MS;
    const b = boxOf(one.rings), mid: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const back = armAt(mid, room, who.left).back;
    const k = sizeOf(room), how = takes(acrossOf(one.rings) / k), g = gripOf(one.rings, back, how.inside * k) ?? mid, m = 12 * room.dpr;
    this.takes = how.pose;
    this.grip = [Math.min(room.w - m, Math.max(m, g[0])), Math.min(room.h - m, Math.max(m, g[1]))];
    this.ahead = Math.max(0, ...one.rings.flat().map((p) => (this.grip[0] - p[0]) * back[0] + (this.grip[1] - p[1]) * back[1]));
    this.stops = things.map((t) => {
      const q = boxOf(t.rings);
      return { at: [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2] as Pt, ms: t.startMs + t.ms * TAP };
    }).sort((p, q) => p.ms - q.ms);
  }

  /** One piece is carried in; of several (letters) every one gets a tap. */
  get single(): boolean {
    return this.things.length === 1;
  }
  /** Whether the hand holds the piece from outside the view on (so it is not faded in). */
  get carries(): boolean {
    const [q] = this.things;
    return this.single && !q.tape && (q.how === 'hand' || q.how === 'stick' || q.how === 'drop');
  }

  /** How far off its way the piece still is, because the hand that has it is only just coming. */
  shift(t: number): Pt {
    if (!this.carries || this.there) return [0, 0];
    const s = this.things[0].startMs, away = awayAt(t - (s - COME_MS), COME_MS, Infinity, 1);
    if (away <= 0) return [0, 0];
    const arm = armAt(this.grip, this.room, this.who.left), d = away * (arm.gone + this.ahead);
    return [arm.back[0] * d, arm.back[1] * d];
  }

  /** `moved`: where the only piece is now; `rot`, `lift`: how it is held; `at`: where it is pressed, px. */
  pose(t: number, moved: Moved, rot: number, lift: number, press: Pt): Pose | null {
    const [q] = this.things, dpr = this.room.dpr, first = q.startMs;
    const base = { rot: 0, lift: 0, alpha: 1 };
    if (!this.single) {
      const { stops } = this, n = stops.findIndex((s) => s.ms > t), end = stops[stops.length - 1].ms;
      const a = stops[n < 0 ? stops.length - 1 : Math.max(0, n - 1)], b = stops[n < 0 ? stops.length - 1 : n];
      const u = b.ms > a.ms ? clamp01((t - a.ms) / (b.ms - a.ms)) : 1;
      // (it is there when the first one comes down)
      const come = Math.min(...this.things.map((s) => s.startMs));
      return { ...base, pose: 'point', at: mix(a.at, b.at, smooth(u)), lift: 9 * dpr * Math.sin(Math.PI * u) ** 2, away: awayAt(t - (come - COME_MS), COME_MS, end + 60 - come + COME_MS, GO_MS) };
    }
    if (q.line && (q.tape || q.how === 'lay')) {
      const u = clamp01((t - first) / q.ms);
      return { ...base, pose: q.tape ? 'point' : 'tips', touch: q.tape ? undefined : BESIDE, at: along(q.line, smooth(u / (q.tape ? 0.75 : 0.92))), away: awayAt(t - (first - COME_MS), COME_MS, this.overMs - first + COME_MS, GO_MS) };
    }
    if (q.needle) return { ...base, pose: 'tips', touch: BESIDE, at: q.needle((t - first) / q.ms), lift: 5 * dpr, away: awayAt(t - (first - COME_MS), COME_MS, this.overMs - first + COME_MS, GO_MS) };
    if (!this.carries) return null;
    const free = q.how === 'drop' ? first : first + q.ms * (q.how === 'stick' ? 0.45 : IN_AIR);
    if (t < free) return { pose: this.takes, at: (this.held = moved(this.grip)), rot, lift, away: 0, alpha: 1 }; // (it comes together with the piece)
    const from = this.held ?? this.grip;
    if (q.how === 'drop') return { ...base, pose: this.takes === 'tips' ? 'tips' : 'open', at: from, lift: 24 * dpr, away: awayAt(t, 0, free, GO_MS) };
    // from the edge to where it is pressed down, over the paper
    const u = clamp01((t - free) / Math.min(130, q.ms * 0.2));
    // (a small piece is pressed near its rim, so that it is still seen)
    const up = 10 * dpr * Math.sin(Math.PI * u), at = mix(from, this.takes === 'tips' ? mix(press, this.grip, 0.6) : press, smooth(u));
    return { ...base, pose: 'point', at: [at[0], at[1] - up * 0.55], lift: up, away: awayAt(t, 0, this.overMs, GO_MS) };
  }

  draw(x: CanvasRenderingContext2D, p: Pose | null, part: 'under' | 'over'): void {
    if (p) paint(x, this.who, this.room, p, part);
  }
}

/** The hand at a piece that is dragged with the pointer. The slower it goes, the more one sees through it: that is when somebody aims. */
export class CarryingHand {
  /** Where it has hold of the piece, from the middle of the piece. */
  private hold: Pt | null = null;
  private takes: 'pinch' | 'tips' = 'pinch';
  private readonly seen: SeeThrough;

  constructor(private readonly who: Who, private readonly room: Room, private readonly t0: number) {
    this.seen = new SeeThrough(room.dpr);
  }

  pose(rings: Pt[][], now: number, lift: number, downAt: number | null): Pose | null {
    if (!rings.length) return null;
    const b = boxOf(rings), mid: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    if (!this.hold) {
      const k = sizeOf(this.room), how = takes(acrossOf(rings) / k), g = gripOf(rings, armAt(mid, this.room, this.who.left).back, how.inside * k) ?? mid;
      this.takes = how.pose;
      this.hold = [g[0] - mid[0], g[1] - mid[1]];
    }
    const at: Pt = [mid[0] + this.hold[0], mid[1] + this.hold[1]];
    return { at, pose: downAt === null || now - downAt < 60 || this.takes === 'tips' ? this.takes : 'open', rot: 0, lift, away: awayPressed(now, this.t0, downAt), alpha: this.seen.at(at, now) };
  }

  /** The piece is drawn by the engine, below this canvas: what is under it is left out. */
  draw(x: CanvasRenderingContext2D, p: Pose | null, rings: Pt[][]): void {
    if (!p || p.away >= 1) return;
    x.setTransform(1, 0, 0, 1, 0, 0);
    // (the thumb stays under the piece, on the way out too)
    paint(x, this.who, this.room, p, 'under', outsideOf(this.room, rings));
    paint(x, this.who, this.room, p, 'over');
  }
}
