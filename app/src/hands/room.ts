/** A hand at a point of a flat view, as numbers: the pace, how big it is, from where it comes. Pure: the pages for a receiver use it too. */
import type { Pt } from '../motion/handMotion';
import { armTo, awayAt, type Arm } from './path';
import { TIP, type PoseId } from './shape';

/** The view, device px; `mm`: px per mm of the card; `dpr`; `card`: where the card is; `most`: the share of a small view a hand may be wide. */
export interface Room { w: number; h: number; mm: number; dpr: number; card?: { x: number; y: number; w: number; h: number }; most?: number; /** Which way the fingers point (rad, as Arm.turn), where a scene knows better than the arm's own rule. */ turn?: number }

export interface Pose {
  /** Where the point of the pose that touches is, px. */
  at: Pt;
  pose: PoseId;
  /** px above the paper. */
  lift: number;
  /** Turned with the piece it holds (rad). */
  rot: number;
  /** 0 = at its work .. 1 = out of view. */
  away: number;
  alpha: number;
  /** Another point of the hand (mm) is at `at`: the ends of the fingers, for a thing that must not be covered. */
  touch?: Pt;
}

/**
 * How long a hand takes to place one piece at the everyday level, ms: from the edge of the view until it is out of view again. The owner's
 * choice ("about 1 second") and the one number to change: the way in and the way out are shares of it, for every hand over the card, and
 * placing gets what is left. Most of it is the work itself, so that the press is seen.
 */
export const PLACE_MS = 1000;
export const COME_MS = PLACE_MS * 0.22, GO_MS = PLACE_MS * 0.18;

/** How wide a hand is, mm. */
const WIDE = 82;
/** Four fifths of life size on the card, never wider than a good fifth of the view, and not much more than half as wide as a small card. */
export const sizeOf = (room: Room): number => Math.min(room.mm * 0.8, (room.w * (room.most ?? 0.22)) / WIDE, room.card ? (Math.min(room.card.w, room.card.h) * 0.55) / WIDE : Infinity);

/** The arm of this person at a point of this view. */
export function armAt(p: Pt, room: Room, left: boolean, reach = TIP * sizeOf(room)): Arm {
  const { turn } = room;
  if (turn === undefined) return armTo(p, room, left, reach, room.card && { ...room.card, hand: WIDE * room.mm * 0.8 });
  const back: Pt = [Math.sin(turn), Math.cos(turn)];
  const to = (at: number, way: number, size: number): number => (Math.abs(way) < 1e-3 ? Infinity : ((way > 0 ? size : 0) - at) / way);
  return { turn, back, gone: Math.max(0, Math.min(to(p[0], back[0], room.w), to(p[1], back[1], room.h))) + reach * 0.4 + 24 };
}

/** What is under a piece that the engine draws, below this canvas, is left out: everything but `rings` (px). */
export function outsideOf(room: Pick<Room, 'w' | 'h'>, rings: readonly (readonly Pt[])[]): Path2D {
  const path = new Path2D();
  path.rect(0, 0, room.w, room.h);
  for (const r of rings) {
    r.forEach(([a, b], i) => (i ? path.lineTo(a, b) : path.moveTo(a, b)));
    path.closePath();
  }
  return path;
}

/** One sees through a hand that goes slowly: that is when somebody aims. 0.3 .. 1. */
export class SeeThrough {
  private last: { at: Pt; ms: number } | null = null;
  private speed = 1;
  constructor(private readonly dpr: number) {}
  at(at: Pt, now: number): number {
    if (this.last) {
      const dt = Math.max(1, now - this.last.ms), fast = Math.min(1, Math.max(0, (Math.hypot(at[0] - this.last.at[0], at[1] - this.last.at[1]) / dt / this.dpr - 0.02) / 0.16));
      this.speed += (fast - this.speed) * (1 - Math.exp(-dt / (fast > this.speed ? 70 : 260)));
    }
    this.last = { at, ms: now };
    return 0.3 + 0.7 * this.speed;
  }
}

/** A hand that works at the pointer: it is there soon after the press and goes when the button is let go. */
export const awayPressed = (now: number, since: number, letGo: number | null): number => Math.max(awayAt(now - since, COME_MS, Infinity, 1), letGo === null ? 0 : awayAt(now - letGo, 0, 60, GO_MS));
