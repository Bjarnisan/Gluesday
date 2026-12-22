/** A hand at a point of a flat view: how big it is, from where it comes, and what it holds. Everything that lies over the card uses this. */
import type { Pt } from '../motion/handMotion';
import type { Project } from '../model/types';
import { handsOf } from './cut';
import { drawFlat } from './flat';
import { armTo, awayAt, type Arm } from './path';
import type { HandCard } from './settings';
import { TIP, TOUCH, type PoseId } from './shape';
import { ahead, TOOLS, toolOf, type ToolId } from './tools';

export interface Who { project: Project; skill: number; card: HandCard; left: boolean }
/** The view, device px; `mm`: px per mm of the card; `dpr`; `card`: where the card is; `most`: the share of a small view a hand may be wide. */
export interface Room { w: number; h: number; mm: number; dpr: number; card?: { x: number; y: number; w: number; h: number }; most?: number }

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
export const armAt = (p: Pt, room: Room, left: boolean, reach = TIP * sizeOf(room)): Arm => armTo(p, room, left, reach, room.card && { ...room.card, hand: WIDE * room.mm * 0.8 });

/** Draws the part of a hand that lies under the thing it holds, or the part that lies over it. */
export function paint(x: CanvasRenderingContext2D, who: Who, room: Room, p: Pose, part: 'under' | 'over', outside?: Path2D): void {
  if (p.away >= 1) return;
  const arm = armAt(p.at, room, who.left), d = p.away * arm.gone;
  for (const h of handsOf(p.pose, who.left, who.project, who.skill, who.card))
    if (h.over === (part === 'over')) drawFlat(x, h, { at: [p.at[0] + arm.back[0] * d, p.at[1] + arm.back[1] * d], touch: p.touch ?? (TOUCH[p.pose] as Pt), turn: arm.turn - p.rot, left: who.left, k: sizeOf(room), lift: p.lift + 4 * room.dpr, outside: part === 'under' ? outside : undefined, alpha: p.alpha });
}

/** A hand with a tool whose tip is at `tip`. The tool is never see-through: it is what shows where the work is done. */
export function paintTool(x: CanvasRenderingContext2D, who: Who, room: Room, tool: ToolId, colour: string, tip: Pt, q: { lift: number; away: number; alpha: number }): void {
  if (q.away >= 1) return;
  const { grip, lean, pose } = TOOLS[tool], k = sizeOf(room), m = who.left ? -1 : 1;
  const arm = armAt(tip, room, who.left, (TIP + grip) * k), d = q.away * arm.gone, turn = arm.turn + m * lean;
  const end: Pt = [tip[0] + arm.back[0] * d, tip[1] + arm.back[1] * d - q.lift];
  const hold: Pose = { at: [end[0] + Math.sin(turn) * grip * k, end[1] + Math.cos(turn) * grip * k], pose, lift: q.lift + 6 * room.dpr, rot: 0, away: 0, alpha: q.alpha };
  // (the hand keeps the arm of the tip, wherever along the tool it is)
  const hand = (part: 'under' | 'over'): void => {
    for (const h of handsOf(pose, who.left, who.project, who.skill, who.card))
      if (h.over === (part === 'over')) drawFlat(x, h, { at: hold.at, touch: TOUCH[pose] as Pt, turn: arm.turn, left: who.left, k, lift: hold.lift, alpha: hold.alpha });
  };
  hand('under');
  drawFlat(x, toolOf(tool, colour, who.project, who.skill), { at: end, touch: ahead, turn, left: who.left, k, lift: q.lift + 3 * room.dpr });
  hand('over');
}

/** What is under a piece that the engine draws, below this canvas, is left out: everything but `rings` (px). */
export function outsideOf(room: Room, rings: readonly (readonly Pt[])[]): Path2D {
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
