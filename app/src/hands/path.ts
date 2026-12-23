/**
 * The way of a hand over a flat view: in from the edge of the view that is nearest to whoever sits there, along its own arm; the work; and
 * out the same way. Pure numbers: px of the view, y down, ms.
 */
import type { Pt } from '../motion/handMotion';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));

export interface Arm {
  /** Which way the fingers point: 0 = up, + = to the left (rad). */
  turn: number;
  /** From the touching point towards the elbow, length 1. */
  back: Pt;
  /** So far back nothing of the hand is in view any more. */
  gone: number;
}

/**
 * The arm that reaches the point `p`: it comes from the shoulder, below the view on its own side, so it never lies over what is above or
 * beyond its finger tips. `reach`: how far the finger tips are ahead of the wrist, px. `card`: where the card is, and how wide a hand is at
 * the card's own scale: over a card that is small for a hand, the arm comes in over the nearer edge, so that little of the card is covered.
 */
export function armTo(p: Pt, view: { w: number; h: number }, left: boolean, reach: number, card?: { x: number; y: number; w: number; h: number; hand: number }): Arm {
  const side = left ? -1 : 1;
  const from: Pt = [view.w / 2 + side * view.w * 0.42, view.h + Math.max(view.w, view.h) * 0.42];
  let dx = from[0] - p[0], dy = from[1] - p[1];
  // (what lies beyond its own shoulder is reached with the arm straight up, never bent the other way)
  if (dx * side < 0) dx *= 0.35;
  const l = Math.hypot(dx, dy) || 1;
  (dx /= l), (dy /= l);
  if (card) {
    const small = ease((card.hand / Math.min(card.w, card.h) - 0.5) / 0.35);
    // (to the edge on its own side, and to the lower one)
    const across = Math.max(0, left ? p[0] - card.x : card.x + card.w - p[0]), down = Math.max(0, card.y + card.h - p[1]);
    if (small > 0 && across + down > 0) {
      const turn = Math.atan2(dx * side, dy), to = 0.25 + 1.05 * ease(down / (across + down)), now = turn + (to - turn) * small;
      (dx = side * Math.sin(now)), (dy = Math.cos(now));
    }
  }
  const down = dy > 1e-3 ? (view.h - p[1]) / dy : Infinity, across = dx * side > 1e-3 ? ((left ? 0 : view.w) - p[0]) / dx : Infinity;
  return { turn: Math.atan2(dx, dy), back: [dx, dy], gone: Math.max(0, Math.min(down, across)) + reach * 0.4 + 24 };
}

/** How far back the hand is, 0 (at its work) .. 1 (out of view): it comes for `inMs`, stays until `until`, and goes for `outMs`. */
export function awayAt(t: number, inMs: number, until: number, outMs: number): number {
  if (t < inMs) return 1 - ease(t / inMs) ** 0.7;
  return t <= until ? 0 : ease((t - until) / outMs) ** 1.4;
}

/** How far across a piece is at its narrowest, upright. */
export function acrossOf(rings: readonly (readonly Pt[])[]): number {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  return x1 < x0 ? 0 : Math.min(x1 - x0, y1 - y0);
}

/** The point of an outline that a hand from `back` would take hold of, `inside` px in from its rim; null = there is none. */
export function gripOf(rings: readonly (readonly Pt[])[], back: Pt, inside: number): Pt | null {
  // the middle of what is held, and the rim from there towards the arm
  let n = 0, cx = 0, cy = 0;
  for (const r of rings) for (const [x, y] of r) (cx += x), (cy += y), n++;
  if (!n) return null;
  (cx /= n), (cy /= n);
  let far = -Infinity;
  for (const r of rings)
    r.forEach(([x0, y0], i) => {
      const [x1, y1] = r[(i + 1) % r.length];
      const ex = x1 - x0, ey = y1 - y0, det = back[0] * -ey + back[1] * ex;
      if (Math.abs(det) < 1e-9) return;
      const qx = x0 - cx, qy = y0 - cy;
      const t = (qx * -ey + qy * ex) / det, s = (back[0] * qy - back[1] * qx) / det;
      if (s >= 0 && s <= 1 && t > far) far = t;
    });
  if (!Number.isFinite(far)) return null;
  const d = far - Math.min(inside, Math.max(0, far) * 0.7);
  return [cx + back[0] * d, cy + back[1] * d];
}
