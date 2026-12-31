/**
 * The crease net of thin paper (format.ts `feel` above 0). Real crumpled thin paper is crossed by long, nearly straight creases with
 * small flat faces between them, many of them triangles and kites; the simulation's mesh is far too coarse to fold that. So straight
 * creases are laid over its facets, from one pinch on to the next and beyond, so that a star becomes the crossing of creases that go on.
 * Each is a fold in the height: sharp on the line, flat beside it, gone again a little way off, so the paper stays whole and each face
 * between the lines has its own small tilt. Near a crossing a few short faint ones run from one crease to the other. Seeded by the
 * sheet. Pure; canvas mm (x right, y down).
 */
import { seedOf } from './facets';
import type { CreaseSheet } from './format';
import type { CreaseLine } from './lines';
import { mulberry } from './sim';

/** Length of long creases on the sheet (mm per mm2), of the thinnest paper. */
const DENSE = 0.17;
/** A crease's length (mm), least and most. */
const SHORT = 14, LONG = 70;
/** How much the slope turns at a crease (mm per mm), least and most. */
const TURN_LOW = 0.07, TURN_HIGH = 0.34;
/** How far to either side a fold is felt (mm). */
const NEAR_LOW = 5, NEAR_HIGH = 13;
/** Over how far a crease runs out towards its ends (mm). */
const ENDS_MM = 9;

export interface Crease {
  ax: number; ay: number; bx: number; by: number;
  /** Turn of the slope at the line; its sign says which way the paper folds. */
  turn: number;
  /** Reach on the two sides (mm). */
  left: number; right: number;
}

export function netOf(s: CreaseSheet, x: ArrayLike<number>, y: ArrayLike<number>): Crease[] {
  const feel = Math.max(0, s.feel ?? 0);
  if (!feel) return [];
  const r = mulberry(seedOf(s) ^ 0x2e75);
  const between = (a: number, b: number) => a + (b - a) * r();
  // the pinches: points where the paper was bent hardest, none close by another
  const sharp = new Float64Array(s.z.length);
  for (let k = 0; k < s.peak.length; k++) for (let e = 2; e < 4; e++) sharp[s.bend[k * 4 + e]] += Math.abs(s.peak[k]);
  const pinches: [number, number][] = [];
  for (const i of Array.from(sharp.keys()).sort((a, b) => sharp[b] - sharp[a] || a - b)) {
    if (pinches.length >= (s.w * s.h) / 420) break;
    if (pinches.every(([px, py]) => Math.hypot(px - x[i], py - y[i]) > 13)) pinches.push([x[i], y[i]]);
  }
  const used = pinches.map(() => 0);
  const out: Crease[] = [];
  const crease = (cx: number, cy: number, angle: number, long: number, turn: number, reach: number) => {
    const dx = (Math.cos(angle) * long) / 2, dy = (Math.sin(angle) * long) / 2;
    out.push({ ax: cx - dx, ay: cy - dy, bx: cx + dx, by: cy + dy, turn: turn * (r() < 0.5 ? -1 : 1), left: reach * between(0.7, 1.3), right: reach * between(0.7, 1.3) });
  };
  const want = DENSE * feel * s.w * s.h;
  for (let total = 0, tries = 0; total < want && tries < 2000; tries++) {
    // from the pinch with the fewest creases yet to another a crease's length or less away, and on beyond both
    let a = Math.floor(r() * pinches.length);
    for (let k = 0; k < 3; k++) {
      const o = Math.floor(r() * pinches.length);
      if (used[o] < used[a]) a = o;
    }
    const b = Math.floor(r() * pinches.length);
    const dx = pinches[b][0] - pinches[a][0], dy = pinches[b][1] - pinches[a][1], gap = Math.hypot(dx, dy);
    if (gap < 10 || gap > 55) continue;
    const before = between(1, 16), after = between(1, 16), long = Math.min(LONG, Math.max(SHORT, gap + before + after));
    const at = (gap + after - before) / 2 / gap;
    // (no two quite as the pinches have them: a fan of exact lines looks ruled)
    crease(pinches[a][0] + dx * at + between(-2, 2), pinches[a][1] + dy * at + between(-2, 2), Math.atan2(dy, dx) + between(-0.1, 0.1), long, TURN_LOW + (TURN_HIGH - TURN_LOW) * r() * r(), between(NEAR_LOW, NEAR_HIGH));
    used[a]++;
    used[b]++;
    total += long;
  }
  // the faint ones: short, from one crease over to the other, close to where two cross
  const long_ = out.length;
  for (let i = 0; i < long_; i++)
    for (let j = i + 1; j < long_; j++) {
      const p = out[i], q = out[j];
      const ux = p.bx - p.ax, uy = p.by - p.ay, vx = q.bx - q.ax, vy = q.by - q.ay, det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-6) continue;
      const t = ((q.ax - p.ax) * vy - (q.ay - p.ay) * vx) / det, u = ((q.ax - p.ax) * uy - (q.ay - p.ay) * ux) / det;
      if (t < 0.05 || t > 0.95 || u < 0.05 || u > 0.95 || r() > 0.45 * feel) continue;
      const cx = p.ax + ux * t, cy = p.ay + uy * t;
      const su = (r() < 0.5 ? -1 : 1) / Math.hypot(ux, uy), sv = (r() < 0.5 ? -1 : 1) / Math.hypot(vx, vy);
      for (let k = 0, off = between(2.5, 5); k < 1 + Math.floor(r() * 2); k++, off += between(2, 3.5)) {
        const e: [number, number] = [cx + ux * su * off, cy + uy * su * off], f: [number, number] = [cx + vx * sv * off * between(0.7, 1.4), cy + vy * sv * off * between(0.7, 1.4)];
        crease((e[0] + f[0]) / 2, (e[1] + f[1]) / 2, Math.atan2(f[1] - e[1], f[0] - e[0]), Math.hypot(f[0] - e[0], f[1] - e[1]) * 1.2, between(0.05, 0.11), 2.2);
      }
    }
  return out;
}

/** How far a fold is felt at `q` reaches from its line: 1 on it, straight down, then eased to nothing. And how fast it falls there. */
function tent(q: number): [number, number] {
  return q <= 0.6 ? [1 - 1.25 * q, -1.25] : [1.5625 * (1 - q) ** 2, -3.125 * (1 - q)];
}

/** Every point within a crease's reach: the height it adds there (mm) and its slope along x and y. */
export function eachNear(c: Crease, x: number, y: number): [number, number, number] {
  const dx = c.bx - c.ax, dy = c.by - c.ay, long = Math.hypot(dx, dy) || 1e-9;
  const t = ((x - c.ax) * dx + (y - c.ay) * dy) / (long * long);
  if (t <= 0 || t >= 1) return [0, 0, 0];
  const d = ((y - c.ay) * dx - (x - c.ax) * dy) / long, reach = d > 0 ? c.left : c.right;
  if (Math.abs(d) >= reach) return [0, 0, 0];
  // (it runs out towards its ends)
  const end = Math.min(1, (Math.min(t, 1 - t) * long) / ENDS_MM);
  const [v, fall] = tent(Math.abs(d) / reach);
  // the two sides meet at one height whatever their reaches: that is what keeps the paper whole
  const high = (c.turn * (c.left + c.right)) / 5 * end;
  const slope = ((high * fall) / reach) * Math.sign(d);
  return [high * v, (-dy / long) * slope, (dx / long) * slope];
}

/** The net laid into a map (RGBA per texel: slope x, slope y, height, anything). As eachNear at every texel's middle, a row's stretch of each fold at a time. */
export function foldNet(net: Crease[], d: Float32Array, W: number, H: number, kx: number, ky: number): void {
  for (const c of net) {
    const dx = c.bx - c.ax, dy = c.by - c.ay, long = Math.hypot(dx, dy) || 1e-9, ux = dx / long, uy = dy / long;
    const reach = Math.max(c.left, c.right), high = ((c.turn * (c.left + c.right)) / 5);
    const y0 = Math.max(0, Math.floor((Math.min(c.ay, c.by) - reach) * ky)), y1 = Math.min(H - 1, Math.ceil((Math.max(c.ay, c.by) + reach) * ky));
    for (let y = y0; y <= y1; y++) {
      const py = (y + 0.5) / ky - c.ay;
      // along the line (0 .. long) and off it (-reach .. reach), both straight in x: where the row is inside both
      let from = 0, to = W / kx;
      for (const [k, b, lo, hi] of [[ux, py * uy - c.ax * ux, 0, long], [-uy, py * ux + c.ax * uy, -reach, reach]]) {
        if (Math.abs(k) < 1e-9) { if (b < lo || b > hi) to = -1; continue; }
        const p = (lo - b) / k, q = (hi - b) / k;
        from = Math.max(from, Math.min(p, q));
        to = Math.min(to, Math.max(p, q));
      }
      for (let x = Math.max(0, Math.ceil(from * kx - 0.5)), x1 = Math.min(W - 1, Math.floor(to * kx - 0.5)); x <= x1; x++) {
        const px = (x + 0.5) / kx - c.ax, on = px * ux + py * uy, off = py * ux - px * uy, side = off > 0 ? c.left : c.right, q = Math.abs(off) / side;
        if (q >= 1) continue;
        const end = Math.max(0, Math.min(1, on / ENDS_MM, (long - on) / ENDS_MM)), h = high * end;
        const v = q <= 0.6 ? 1 - 1.25 * q : 1.5625 * (1 - q) * (1 - q), fall = q <= 0.6 ? -1.25 : -3.125 * (1 - q);
        const slope = ((h * fall) / side) * (off > 0 ? 1 : -1), o = (y * W + x) * 4;
        d[o] -= uy * slope;
        d[o + 1] += ux * slope;
        d[o + 2] += h * v;
      }
    }
  }
  for (let o = 2; o < d.length; o += 4) if (d[o] < 0) d[o] = 0;
}
/** The long and the faint creases as the lines every fold leaves (bake.ts ridges): material mm, card centre, y up. */
export function netLines(net: Crease[], s: CreaseSheet): CreaseLine[] {
  return net.map((c) => {
    const n = Math.max(4, Math.round(Math.hypot(c.bx - c.ax, c.by - c.ay) / 3));
    const pts = Array.from({ length: n }, (_, i): [number, number] => {
      const u = i / (n - 1);
      return [c.ax + (c.bx - c.ax) * u - s.w / 2, s.h / 2 - (c.ay + (c.by - c.ay) * u)];
    });
    return { pts, ids: [], s: Math.min(0.4, 0.04 + Math.abs(c.turn) * 1.3), mountain: c.turn > 0 };
  });
}
