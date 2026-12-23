/**
 * The tear of "Mended with gold": a line from the card's top edge to its bottom edge that wanders like a rip in card
 * stock, the two halves it leaves, and how wide the white torn core shows on each side. Pure, in mm, card centred on 0.
 */
import { noise1, rng, range, lerp } from '../kit/math';

export type Pt = [number, number];

export interface Tear {
  /** From the top edge (y = -h/2) to the bottom edge (y = h/2), y rising strictly. */
  path: Pt[];
  /** Cumulative length at each point. */
  at: number[];
  length: number;
  /** Width of the white core seen on the left and right half at each point, mm. */
  rimLeft: number[];
  rimRight: number[];
}

export function makeTear(seed: number, w: number, h: number, step = 0.6): Tear {
  const r = rng(seed);
  const wander = noise1(seed + 1, 128), mid = noise1(seed + 2, 128), jag = noise1(seed + 3, 512), rimN = noise1(seed + 4, 128);
  const x0 = range(r, -0.08, 0.08) * w, slope = range(r, -0.12, 0.12);
  const path: Pt[] = [], rimLeft: number[] = [], rimRight: number[] = [];
  const n = Math.ceil(h / step);
  for (let i = 0; i <= n; i++) {
    const y = -h / 2 + (h * i) / n;
    let x = x0 + slope * y + 0.12 * w * wander(y / 30) + 0.035 * w * mid(y / 7) + 0.45 * jag(y / 0.9);
    x = Math.max(-0.4 * w, Math.min(0.4 * w, x));
    path.push([x, y]);
    const k = rimN(y / 9) * 0.5 + 0.5;
    rimLeft.push(lerp(0.7, 2.1, k));
    rimRight.push(lerp(0.12, 0.5, 1 - k));
  }
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  return { path, at, length: at[at.length - 1], rimLeft, rimRight };
}

/** The two halves of the card w x h as closed outlines; the tear is their shared side. */
export function halves(t: Tear, w: number, h: number): { left: Pt[]; right: Pt[] } {
  const left: Pt[] = [[-w / 2, -h / 2], ...t.path, [-w / 2, h / 2]];
  const right: Pt[] = [[w / 2, -h / 2], [w / 2, h / 2], ...t.path.slice().reverse()];
  return { left, right };
}

/** The tear up to `len` mm of its length (the gold so far), with the last point cut to that length. */
export function upTo(t: Tear, len: number): Pt[] {
  if (len <= 0) return [];
  const out: Pt[] = [t.path[0]];
  for (let i = 1; i < t.path.length; i++) {
    if (t.at[i] <= len) {
      out.push(t.path[i]);
      continue;
    }
    const f = (len - t.at[i - 1]) / (t.at[i] - t.at[i - 1]);
    out.push([lerp(t.path[i - 1][0], t.path[i][0], f), lerp(t.path[i - 1][1], t.path[i][1], f)]);
    break;
  }
  return out;
}

/** Index of the point where the tear's front is when a fraction f of it has run. */
export function frontIndex(t: Tear, f: number): number {
  const len = Math.max(0, Math.min(1, f)) * t.length;
  let i = 0;
  while (i < t.at.length - 1 && t.at[i + 1] <= len) i++;
  return i;
}

/** The outline of the core band beside the tear on one side (+1 right, -1 left), `widths` mm wide at each point. */
export function rimBand(t: Tear, side: 1 | -1, widths: readonly number[]): Pt[] {
  const inner: Pt[] = [];
  for (let i = 0; i < t.path.length; i++) {
    const a = t.path[Math.max(0, i - 1)], b = t.path[Math.min(t.path.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    // the normal pointing right of a downward line is (-dy, dx)/l flipped: right is +x
    const nx = dy / l, ny = -dx / l;
    inner.push([t.path[i][0] + side * nx * widths[i], t.path[i][1] + side * ny * widths[i]]);
  }
  return [...t.path, ...inner.reverse()];
}
