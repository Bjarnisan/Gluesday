/**
 * How a hand moves a piece of paper: carry it, press it down, put glue under it, peel it off. Pure numbers: no DOM, no
 * canvas, no store, no clock. The making-of film samples these at held poses; the editor can sample them every frame.
 *
 * Units: distances in px of whoever draws (give `scale` = its px per 1280 px wide desk to keep the same look), angles in
 * radians, progress `u` 0..1. `lift` is how high the piece is above the card, in the same px.
 */

export type Pt = [number, number];

export interface Pose {
  /** Offset from where the piece will lie. */
  dx: number;
  dy: number;
  lift: number;
  rot: number;
}

export const REST: Pose = { dx: 0, dy: 0, lift: 0, rot: 0 };

const clamp01 = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
export const easeInOut = (u: number): number => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};
export const easeOut = (u: number): number => 1 - (1 - clamp01(u)) ** 3;

export interface Shadow {
  blur: number;
  dx: number;
  dy: number;
  alpha: number;
}

/** The higher the piece, the further, softer and fainter its shadow. The lamp is top left. */
export function liftShadow(lift: number): Shadow {
  const h = Math.max(0, lift);
  return { blur: 2 + h * 0.7, dx: 1 + h * 0.55, dy: 2 + h * 1.1, alpha: Math.max(0.2, 0.55 - h * 0.004) };
}

/** Where a lifted piece appears, seen from above: a little up and left of its spot, and a little larger. */
export function liftView(lift: number): { dx: number; dy: number; scale: number } {
  return { dx: -lift * 0.25, dy: -lift * 0.55, scale: 1 + lift * 0.0022 };
}

/**
 * Carried from `from` (an offset from the target) onto the target: picked up, moved on an arc, set down. u = 0 lies at
 * `from`, u = 1 lies on the target. `height` is the top of the arc, `tilt` the turn the hand gives it on the way.
 */
export function carryPose(u: number, from: { dx: number; dy: number }, height = 44, tilt = 0.05): Pose {
  const go = easeInOut((u - 0.1) / 0.8);
  const up = Math.sin(Math.PI * clamp01(u)) ** 0.6;
  return { dx: from.dx * (1 - go), dy: from.dy * (1 - go), lift: u <= 0 || u >= 1 ? 0 : height * up, rot: -tilt * Math.sin(Math.PI * clamp01(u * 1.15)) };
}

export interface Press {
  /** Height that is left, px. */
  lift: number;
  rot: number;
  /** How hard the finger pushes, 0..1 (draw the hand or darken by this). */
  push: number;
  /** Which of the two spots is pushed, as a share of the piece's box. */
  at: Pt;
}

/** Laid down and pressed twice: first near one end, then near the other, the piece settling flat under it. */
export function pressPose(u: number, tilt = 0.012): Press {
  const t = clamp01(u);
  const settle = 1 - easeOut(t / 0.3);
  const push = t < 0.3 ? 0 : Math.abs(Math.sin((Math.PI * (t - 0.3)) / 0.35));
  return { lift: 5 * settle, rot: tilt * settle, push: clamp01(push), at: t < 0.65 ? [0.36, 0.42] : [0.66, 0.6] };
}

/** Seeded 0..1 numbers. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The zigzag a glue bottle draws over a box. */
export function glueZigzag(box: { x: number; y: number; w: number; h: number }, seed: number): Pt[] {
  const r = seeded(seed);
  const rows = Math.max(2, Math.min(7, Math.round(box.h / 45)));
  const inset = Math.min(8, box.h * 0.2);
  const pts: Pt[] = [];
  for (let i = 0; i <= rows; i++) {
    const y = box.y + inset + ((box.h - 2 * inset) * i) / rows;
    const a: Pt = [box.x + box.w * 0.14 + r() * 8, y + r() * 8 - 4];
    const b: Pt = [box.x + box.w * 0.86 - r() * 8, y + r() * 8 - 4];
    pts.push(...(i % 2 ? [b, a] : [a, b]));
  }
  return pts;
}

/** The first `amount` (0..1) of a line by length; the last point is where the nozzle is. Empty at 0. */
export function lineUpTo(pts: readonly Pt[], amount: number): Pt[] {
  const t = clamp01(amount);
  if (!pts.length || t <= 0) return [];
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = lens.reduce((a, b) => a + b, 0) * t;
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < lens.length && left > 0; i++) {
    const q = Math.min(1, left / (lens[i] || 1));
    const [a, b] = [pts[i], pts[i + 1]];
    out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]);
    left -= lens[i];
  }
  return out;
}

export interface Peel {
  /** The part still stuck down (clip to this), in the piece's box 0..w x 0..h. */
  keep: Pt[];
  /** Canvas-style matrix [a b c d e f] that mirrors the lifted part over the fold (draw the back face with it, clipped to `keep`). */
  mirror: [number, number, number, number, number, number];
  /** Where the fingers hold the lifted corner. */
  corner: Pt;
}

/** Peeled from the top left corner towards the bottom right: the fold is a straight line that travels with `u`. */
export function peelFold(w: number, h: number, u: number): Peel {
  const len = Math.hypot(w, h) || 1;
  const dx = w / len, dy = h / len;
  const c = (w * dx + h * dy) * clamp01(u);
  const px = dx * c, py = dy * c, R = len * 2;
  return {
    keep: [[px - dy * R, py + dx * R], [px + dy * R, py - dx * R], [px + dy * R + dx * R, py - dx * R + dy * R], [px - dy * R + dx * R, py + dx * R + dy * R]],
    mirror: [1 - 2 * dx * dx, -2 * dx * dy, -2 * dx * dy, 1 - 2 * dy * dy, 2 * c * dx, 2 * c * dy],
    corner: [2 * c * dx, 2 * c * dy],
  };
}
