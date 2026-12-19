/**
 * The pure helpers of the pour gesture (docs/GLITTER.md 1.3, 1.5, 1.7): the path of a drag in card millimetres, cut down
 * to what the recipe keeps (at most 128 points, at least 1 mm apart), and "holding still pours more".
 *
 * No DOM, no store: the viewport collects canvas-pixel points and the time, these functions turn them into the action's
 * `path` and `amount`.
 */
import { MAX_POUR_PATH_POINTS, POUR_AMOUNT_MAX, POUR_AMOUNT_MIN } from './model';

export type Pt = [number, number];

/** Neighbouring path points are at least this far apart (card mm). */
export const MIN_POINT_GAP_MM = 1;

/** Canvas px to card mm (`px * 25.4 / dpi`). */
export const pxToCardMm = (px: number, dpi: number): number => (px * 25.4) / dpi;

/** The dragged canvas-px points as card mm. */
export function pointsToMm(points: readonly Pt[], dpi: number): Pt[] {
  return points.map(([x, y]) => [pxToCardMm(x, dpi), pxToCardMm(y, dpi)] as Pt);
}

/** The length of a path in mm. */
export function pathLengthMm(path: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return n;
}

/** Distance from `p` to the segment `a`-`b`. */
function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas-Peucker on an open polyline (iterative: a long drag must not overflow the stack). */
function rdp(pts: readonly Pt[], eps: number): Pt[] {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1;
    let wd = eps;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > wd) {
        wd = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/** Drops points closer than `gap` to the last kept one; the last point of the drag always stays (the end of the stream). */
export function thinPath(path: readonly Pt[], gap = MIN_POINT_GAP_MM): Pt[] {
  if (!path.length) return [];
  const out: Pt[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const last = out[out.length - 1];
    if (Math.hypot(path[i][0] - last[0], path[i][1] - last[1]) >= gap) out.push(path[i]);
  }
  // the end of the drag is where the stream stopped: it is always the last point, and kept points nearer than the gap to it
  // give way (a drag shorter than the gap is one spot)
  const end = path[path.length - 1];
  const d = (a: Pt) => Math.hypot(end[0] - a[0], end[1] - a[1]);
  while (out.length > 1 && out[out.length - 1] !== end && d(out[out.length - 1]) < gap) out.pop();
  const last = out[out.length - 1];
  if (last !== end && d(last) >= gap) out.push(end);
  return out;
}

/**
 * The recipe path of a drag: finite points only, at least 1 mm apart, at most `max` points (the shape is kept by
 * widening the Douglas-Peucker tolerance until it fits; the last resort is an even pick). A click is one point (a spot).
 * An empty drag is an empty path: the caller pours nothing.
 */
export function simplifyPourPath(path: readonly Pt[], max = MAX_POUR_PATH_POINTS, gap = MIN_POINT_GAP_MM): Pt[] {
  const clean = path.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  let pts = thinPath(clean, gap);
  const cap = Math.max(2, Math.floor(max));
  if (pts.length <= cap) return pts;
  for (let eps = 0.25; eps <= 64 && pts.length > cap; eps *= 2) pts = rdp(thinPath(clean, gap), eps);
  if (pts.length <= cap) return pts;
  // still too many (a very wiggly path): an even pick that keeps both ends
  const out: Pt[] = [];
  for (let i = 0; i < cap; i++) out.push(pts[Math.round((i * (pts.length - 1)) / (cap - 1))]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Holding still pours more
// ---------------------------------------------------------------------------------------------------------------------

/** The pointer counts as moving once it is this far (screen px) from where it rested. */
export const DWELL_MOVE_PX = 4;
/** Resting shorter than this (ms) is not "holding still" (a normal pause of a drag). */
export const DWELL_GRACE_MS = 300;
/** Each second held still adds this share of the Amount. */
export const DWELL_PER_SECOND = 0.5;
/** Holding longer than this (s) adds nothing more: the Amount slider's end is the ceiling anyway. */
export const DWELL_MAX_S = 6;

export interface Dwell {
  /** Where the pointer last rested (screen px) and since when (ms). */
  x: number;
  y: number;
  t: number;
  /** Milliseconds held still so far. */
  stillMs: number;
}

export const startDwell = (x: number, y: number, t: number): Dwell => ({ x, y, t, stillMs: 0 });

/** A pointer move: if it left the resting spot, the time spent there (beyond the grace) is counted and a new rest starts. */
export function dwellMove(d: Dwell, x: number, y: number, t: number): Dwell {
  if (Math.hypot(x - d.x, y - d.y) < DWELL_MOVE_PX) return d;
  const rest = Math.max(0, t - d.t - DWELL_GRACE_MS);
  return { x, y, t, stillMs: d.stillMs + rest };
}

/** The pointer is released at `t`: the rest in progress counts too. Returns the total ms held still. */
export function dwellEnd(d: Dwell, t: number): number {
  return d.stillMs + Math.max(0, t - d.t - DWELL_GRACE_MS);
}

/** Holding still pours more: the Amount grows by half itself for each second, to the slider's end. */
export function dwellAmount(base: number, stillMs: number): number {
  const s = Math.min(DWELL_MAX_S, Math.max(0, stillMs) / 1000);
  const v = base * (1 + DWELL_PER_SECOND * s);
  return Math.min(POUR_AMOUNT_MAX, Math.max(POUR_AMOUNT_MIN, Math.round(v * 100) / 100));
}

// ---------------------------------------------------------------------------------------------------------------------
// Seeds
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The seed of the next action of a layer: a counter hash of the layer's own seed and its action counter, so two
 * actions never share a seed and a replay of the same recipe gets the same ones. (Integer maths only.)
 */
export function actionSeed(layerSeed: number, seq: number, salt = 0): number {
  let h = (layerSeed ^ Math.imul(seq + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
