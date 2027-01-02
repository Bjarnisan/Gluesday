/**
 * How a new piece comes down onto the card, and how a carried one lifts and settles. Pure numbers, made of the film's hand
 * motion (motion/handMotion.ts). Distances are screen px; every motion ends at exactly zero: the card has the piece where
 * it belongs already, and this is only decoration on the way there.
 */
import { carryPose, easeInOut, easeOut, pressPose, type Pose, type Pt } from '../motion/handMotion';
import type { CardChange } from './change';

/** Glue goes on first, then the piece comes. */
export const GLUE_MS = 160;

export interface Manner {
  /** One piece, ms. */
  ms: number;
  /** Where the hand comes from, px off the spot. */
  from: { dx: number; dy: number };
  height: number;
  tilt: number;
  /** A small child brings it down hard. */
  slap: boolean;
}

/** Daycare slaps it down askew, a master lays it softly. */
export function mannerOf(skill: number): Manner {
  if (skill < 0.25) return { ms: 420, from: { dx: 46, dy: 70 }, height: 58, tilt: 0.14, slap: true };
  if (skill >= 0.75) return { ms: 580, from: { dx: 22, dy: 34 }, height: 28, tilt: 0.02, slap: false };
  return { ms: 500, from: { dx: 32, dy: 50 }, height: 40, tilt: 0.06, slap: false };
}

export interface Arriving extends Pose {
  /** A finger pushing, 0..1, and where (share of the piece's box). */
  push: number;
  at: Pt;
}

/** The share of the time spent in the air; the rest is pressing it down. */
export const IN_AIR = 0.6;

/** u = 0: still held, lifted and a little off; u = 1: flat on its spot. */
export function arrivePose(u: number, m: Manner): Arriving {
  if (u >= 1) return { dx: 0, dy: 0, lift: 0, rot: 0, push: 0, at: [0.5, 0.5] };
  if (u < IN_AIR) {
    const q = Math.max(0, u) / IN_AIR;
    const c = carryPose(0.35 + 0.65 * (m.slap ? q * q : easeOut(q)), m.from, m.height, m.tilt);
    return { dx: c.dx, dy: c.dy, rot: c.rot, lift: Math.max(c.lift, m.slap ? 0 : 5 * q), push: 0, at: [0.5, 0.5] };
  }
  const p = pressPose((u - IN_AIR) / (1 - IN_AIR), m.slap ? 0.04 : 0.008);
  // (from the middle first, the corners last)
  const at: Pt = u < IN_AIR + 0.15 ? [0.5, 0.5] : p.at;
  return { dx: 0, dy: 0, lift: m.slap ? 0 : p.lift, rot: p.rot, push: p.push * (1 - easeInOut((u - 0.9) / 0.1)), at };
}

/** How a thing comes down: laid by hand, dropped, pressed on (a sticker) or laid out along its line (yarn). */
export type How = 'hand' | 'drop' | 'stick' | 'lay' | 'sew';

/** A button or a googly eye let go a little above its spot: it falls, hops once and lies. */
export function dropPose(u: number, m: Manner): { lift: number; rot: number } {
  if (u >= 1) return { lift: 0, rot: 0 };
  const fall = Math.min(1, Math.max(0, u) / 0.55);
  const hop = u > 0.55 && u < 0.85 ? Math.sin((Math.PI * (u - 0.55)) / 0.3) : 0;
  return { lift: m.height * (1.3 * (1 - fall * fall) + (m.slap ? 0.3 : 0.14) * hop), rot: m.tilt * 2 * (1 - easeOut(u / 0.85)) };
}

/** A sticker: brought straight down, then rubbed from one side to the other with a finger. */
export function stickPose(u: number, m: Manner): Arriving {
  if (u >= 1) return { dx: 0, dy: 0, lift: 0, rot: 0, push: 0, at: [0.5, 0.5] };
  const down = easeOut(u / 0.45), rub = (u - 0.45) / 0.55;
  return { dx: 0, dy: 0, lift: m.height * 0.6 * (1 - down), rot: m.tilt * (1 - down), push: rub > 0 ? Math.sin(Math.PI * rub) : 0, at: [0.2 + 0.6 * Math.max(0, rub), 0.5] };
}

/** When each of `n` pieces (letters) starts, ms: one after the other, all of them down within a second. */
export function arriveStarts(n: number, m: Manner): number[] {
  const step = n > 1 ? Math.min(70, (980 - GLUE_MS - m.ms) / (n - 1)) : 0;
  return Array.from({ length: n }, (_, i) => i * step);
}

/** Height of a carried piece `ms` after it was taken. A stuck one holds on for a moment first. */
export function carryLift(ms: number, stuck: boolean): number {
  return 14 * easeOut((ms - (stuck ? STUCK_MS : 0)) / RISE_MS);
}
const STUCK_MS = 90, RISE_MS = 130;
/** After so long a carried piece is as high as it gets, stuck or not. */
export const CARRY_UP_MS = STUCK_MS + RISE_MS;

export const SETTLE_MS = 220;
/** Let go: down from `lift`, with one press. */
export function settlePose(ms: number, lift: number): { lift: number; push: number } {
  const u = ms / SETTLE_MS;
  return { lift: lift * (1 - easeOut(u / 0.45)), push: u < 0.45 || u >= 1 ? 0 : Math.sin((Math.PI * (u - 0.45)) / 0.55) };
}

/** More than this at once is a new design or a paste of everything, not a hand placing something. */
const MOST_PIECES = 6;

/** The layers a step has just put on the card by hand; [] for anything else (undo, redo, opening, dragging). */
export function arrivals(c: CardChange | null, label: string | undefined): string[] {
  if (!c || c.kind !== 'edit' || !c.stepId || !c.back.length || c.back.length > MOST_PIECES || c.gone.length) return [];
  return /^(Move|Glue|Pour|Blow|Stroke|Undo)/i.test(label ?? '') ? [] : c.back;
}
