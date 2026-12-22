/**
 * The paper cat's walk. Pure. A cat walks in four beats: left hind, left front, right hind, right front, each foot on the ground
 * for about two thirds of the cycle, so two or three feet always carry it. The cycle is driven by the distance walked, never by
 * the clock: a planted paw goes back under the body exactly as far as the body goes forward, so it cannot slide.
 * Cat-local units, facing right, y down, origin on the ground under the middle of the standing cat.
 */
import type { Body } from './shapes';

/** How far the shoulder joint sits above the height of the hips. */
export const SHOULDER = 9;

/** The part of the cycle a paw is on the ground. */
export const DUTY = 0.65;

/** In footfall order. The far pair is the cat's left, seen when it faces right. */
export const LEGS = [
  { name: 'hindFar', front: false, far: true, at: 0 },
  { name: 'foreFar', front: true, far: true, at: 0.25 },
  { name: 'hindNear', front: false, far: false, at: 0.5 },
  { name: 'foreNear', front: true, far: false, at: 0.75 },
] as const;
export type Leg = (typeof LEGS)[number];

/** The place in the cycle where it comes to a stop: the near front paw square under its shoulder. */
export const STAND_U = 0.75 + DUTY / 2;

export interface Walker {
  /** Height of the shoulders and hips. */
  height: number;
  /** How far it goes in one whole cycle. */
  stride: number;
  /** Where each paw is, along the body, halfway through its time on the ground. */
  home: Record<Leg['name'], number>;
  /** Half width and half height of a paw. */
  paw: [number, number];
  /** Lengths of the leg pieces: upper arm, forearm, thigh, shank, long hind foot. */
  bone: { arm: number; fore: number; thigh: number; shank: number; meta: number };
  /** Where the sitting drawing has its origin, from the standing cat's: the near front paw is the same paw in both. */
  sitOff: number;
}

export function walkerOf(b: Body): Walker {
  const { clumsy: c, grace: g } = b.style;
  const height = b.legLen + 28 + 6 * c;
  const L = b.bodyLen / 2;
  // (the shoulder joint lies a little above the line of the hips, up in the body)
  const drop = height - 13 + SHOULDER;
  const meta = height * 0.3;
  const hockDrop = Math.hypot(meta * 0.3, height - 8 - meta * 0.95);
  const foreNear = L * 0.52;
  return {
    height,
    stride: 1.3 * b.legLen + 34,
    home: { foreNear, foreFar: foreNear - 26, hindNear: -L * 0.62, hindFar: -L * 0.62 + 28 },
    paw: [17 - 3 * g + c, 10 - 2 * g + c],
    bone: { arm: drop * 0.49, fore: drop * 0.585, thigh: hockDrop * 0.6, shank: hockDrop * 0.58, meta },
    sitOff: foreNear - (30 * (62 - 9 * g + 4 * c)) / 58,
  };
}

export interface Foot {
  x: number;
  /** From the ground line; negative = lifted (or, walking at a slant, further up the desk). */
  y: number;
  /** 0 on the ground .. 1 at the top of its swing. */
  air: number;
  down: boolean;
}

/**
 * Where a paw is at place `u` (in cycles) of the walk. `dir` is the way it walks (x along the body, y down the desk; unit length).
 * `settle` 0..1: coming to a stand, a lifted paw goes to its place and sets down; planted paws stay where they are.
 */
export function footAt(b: Body, leg: Leg, u: number, dir: [number, number] = [1, 0], settle = 0): Foot {
  const w = walkerOf(b);
  const q = (((u - leg.at) % 1) + 1) % 1;
  const reach = DUTY * w.stride;
  if (q < DUTY) {
    const d = (DUTY / 2 - q) * w.stride;
    return { x: w.home[leg.name] + d * dir[0], y: d * dir[1], air: 0, down: true };
  }
  const k = (q - DUTY) / (1 - DUTY);
  const d = (-reach / 2 + reach * k * k * (3 - 2 * k)) * (1 - settle);
  const air = Math.sin(Math.PI * k) * (1 - settle);
  // (Daycare's paws do not all come up the same)
  const lift = 15 + 9 * b.style.clumsy * (leg.front === leg.far ? 1.3 : 0.5);
  return { x: w.home[leg.name] + d * dir[0], y: d * dir[1] - air * lift, air, down: settle >= 1 };
}
