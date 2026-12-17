/**
 * Automatic tape placement for glue type 'tape-corners'. Shared by the CPU glue map (to mark
 * the taped areas as held down in R) and the GPU overlay (to draw the strips), so both agree.
 * Works in piece texel coordinates (= cut ring coords minus the rect origin).
 */
import type { Ring } from '../build/types';
import { Rng, hashSeed } from '../util/random';

export interface TapeStrip {
  /** Centre (texel px). */
  cx: number;
  cy: number;
  /** Direction of the strip's length (radians, texel space, y down). */
  angle: number;
  lengthMm: number;
  widthMm: number;
  seed: number;
}

type P = [number, number];

/**
 * Plan seed of a multi-piece tape-corners assembly. It must be the same for every piece of the
 * assembly in whatever frame its rings are given (the CPU glue map of each sub-piece and the GPU
 * overlay of the top piece plan the same strips), so it is derived from translation-invariant
 * geometry only: ring count, point counts and the union size (0.5 mm units).
 */
export function assemblySeed(rings: Ring[], pxPerMm: number): number {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  const q = 2 / pxPerMm;
  return hashSeed('tape-assembly', rings.length, rings.map((r) => r.length).join(','), Math.round((x1 - x0) * q), Math.round((y1 - y0) * q));
}

function convexHull(pts: P[]): P[] {
  if (pts.length < 3) return pts.slice();
  const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Merge hull vertices closer than `minDist`, keeping the sharper one. */
function simplifyHull(h: P[], minDist: number): P[] {
  let pts = h.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < minDist) {
        // drop the vertex with the smaller turning angle
        const ta = turning(pts, i);
        const tb = turning(pts, (i + 1) % pts.length);
        pts.splice(ta < tb ? i : (i + 1) % pts.length, 1);
        changed = true;
        break;
      }
    }
  }
  // also drop nearly-straight vertices
  pts = pts.filter((_, i) => turning(pts, i) > 0.12 || pts.length <= 3);
  return pts;
}

/** Exterior turning angle at vertex i (0 = straight, pi = hairpin). */
function turning(h: P[], i: number): number {
  const n = h.length;
  const p = h[(i - 1 + n) % n];
  const v = h[i];
  const q = h[(i + 1) % n];
  const a1 = Math.atan2(v[1] - p[1], v[0] - p[0]);
  const a2 = Math.atan2(q[1] - v[1], q[0] - v[0]);
  let d = a2 - a1;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Plan 1-4 tape strips holding a piece down. `rings` in texel px. */
export function planTapeStrips(rings: Ring[], pxPerMm: number, seed: number): TapeStrip[] {
  const pts: P[] = [];
  for (const r of rings) for (const p of r) pts.push([p[0], p[1]]);
  if (pts.length < 3) return [];
  const rng = new Rng(hashSeed(seed, 'tape-corners'));
  const hullRaw = convexHull(pts);
  const hull = simplifyHull(hullRaw, 2.5 * pxPerMm);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of hull) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const wMm = (maxX - minX) / pxPerMm;
  const hMm = (maxY - minY) / pxPerMm;
  const big = Math.max(wMm, hMm);
  const strips: TapeStrip[] = [];
  // tape roll width follows the piece size (12 mm on small bits, 15 mm, 19 mm on big photos)
  const rollW = big < 55 ? 12 : big < 110 ? 15 : 19;
  const width = () => rollW + rng.range(-0.4, 0.4);
  const mk = (x: number, y: number, angle: number, lengthMm: number, widthMm = width()): TapeStrip => ({
    cx: x,
    cy: y,
    angle,
    lengthMm,
    widthMm,
    seed: hashSeed(seed, 'strip', strips.length),
  });

  // Medium-small pieces (18-30 mm): one strip across would hide most of the piece; usually two
  // short, narrow strips over the two ends of the long axis instead.
  if (big >= 18 && big < 30 && rng.chance(0.7)) {
    const axisAng = wMm >= hMm ? 0 : Math.PI / 2;
    const w = 9 + rng.range(-0.3, 0.3);
    for (const end of [0, Math.PI]) {
      const dirA = axisAng + end + rng.gauss() * 0.2;
      const dx = Math.cos(dirA), dy = Math.sin(dirA);
      let best = hull[0];
      let bestD = -Infinity;
      for (const p of hull) {
        const d = p[0] * dx + p[1] * dy;
        if (d > bestD) {
          bestD = d;
          best = p;
        }
      }
      const inward = rng.range(1.5, 3) * pxPerMm;
      strips.push(mk(best[0] - dx * inward, best[1] - dy * inward, dirA + rng.gauss() * 0.22, rng.range(12, 15), w));
    }
    return strips;
  }

  // Small pieces (letters, little scraps): one strip straight across.
  if (big < 30) {
    // run the strip across the shorter dimension so it holds both sides down
    const horizontal = wMm < hMm * 1.3;
    const base = horizontal ? 0 : Math.PI / 2;
    const ang = base + rng.gauss() * 0.22;
    const span = Math.abs(Math.cos(ang)) * wMm + Math.abs(Math.sin(ang)) * hMm;
    const len = span + rng.range(7, 14);
    const off = (rng.float() - 0.5) * 0.3;
    strips.push(mk(cx + Math.cos(ang + Math.PI / 2) * off * hMm * pxPerMm, cy + Math.sin(ang + Math.PI / 2) * off * hMm * pxPerMm, ang, len));
    return strips;
  }

  // Corners of the convex hull, sharpest first.
  const corners = hull
    .map((p, i) => ({ p, i, t: turning(hull, i) }))
    .filter((c) => c.t > 0.6)
    .sort((a, b) => b.t - a.t);

  const cornerStrip = (c: { p: P; i: number }) => {
    const n = hull.length;
    const prev = hull[(c.i - 1 + n) % n];
    const next = hull[(c.i + 1) % n];
    const e1x = prev[0] - c.p[0], e1y = prev[1] - c.p[1];
    const e2x = next[0] - c.p[0], e2y = next[1] - c.p[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    let bx = e1x / l1 + e2x / l2, by = e1y / l1 + e2y / l2;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;
    const w = width();
    // centre line a little inside the corner: roughly half the tape on the piece
    const inset = rng.range(0.12, 0.42) * w * pxPerMm;
    const ang = Math.atan2(by, bx) + Math.PI / 2 + rng.gauss() * 0.16;
    const len = Math.min(42, Math.max(16, big * 0.4)) * rng.range(0.85, 1.12);
    strips.push(mk(c.p[0] + bx * inset + rng.gauss() * 0.6 * pxPerMm, c.p[1] + by * inset + rng.gauss() * 0.6 * pxPerMm, ang, len, w));
  };

  if (corners.length >= 3) {
    // sort chosen corners around the hull
    const byIndex = corners.slice(0, Math.min(4, corners.length)).sort((a, b) => a.i - b.i);
    const r = rng.float();
    let chosen = byIndex;
    if (byIndex.length >= 4) {
      if (r < 0.45) chosen = [byIndex[0], byIndex[2]];
      else if (r < 0.62) chosen = [byIndex[1], byIndex[3]];
      else if (r < 0.8) chosen = byIndex.filter((_, i) => i !== rng.int(0, 3));
    } else if (r < 0.4) chosen = byIndex.slice(0, 2);
    for (const c of chosen) cornerStrip(c);
    return strips;
  }

  // Rounded shapes: strips across the edge at extreme points, along the outward normal.
  const axis = Math.atan2(maxY - minY, maxX - minX) > Math.PI / 4 ? Math.PI / 2 : 0;
  const nStrips = big > 90 ? rng.pick([2, 3, 4]) : rng.pick([2, 2, 3]);
  const start = axis + Math.PI / 2 + rng.gauss() * 0.3;
  for (let k = 0; k < nStrips; k++) {
    const dirA = start + (k * Math.PI * 2) / nStrips + rng.gauss() * 0.18;
    const dx = Math.cos(dirA), dy = Math.sin(dirA);
    // support point of the hull in this direction
    let best = hull[0];
    let bestD = -Infinity;
    for (const p of hull) {
      const d = p[0] * dx + p[1] * dy;
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    const inward = rng.range(-1, 4) * pxPerMm;
    const ang = dirA + rng.gauss() * 0.25;
    strips.push(mk(best[0] - dx * inward, best[1] - dy * inward, ang, Math.min(40, Math.max(18, big * 0.38)) * rng.range(0.85, 1.15)));
  }
  return strips;
}
