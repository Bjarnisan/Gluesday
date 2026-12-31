/**
 * Polygon / polyline utilities. Rings are closed (no repeated closing point).
 *
 * ORIENTATION CONVENTION (y-down canvas coordinates): `signedArea` is the plain shoelace
 * formula. Paper boundaries are stored with POSITIVE signed area for outer rings and NEGATIVE
 * for holes. With that convention the normal (t.y, -t.x) of the tangent t always points AWAY
 * from the paper (into the waste), for outer rings and holes alike. A convex turn has
 * cross(t0, t1) > 0.
 */
import type { Vec2 } from '../model/types';

export type Ring = Vec2[];

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Shoelace area (positive = our "outer" orientation, clockwise on screen with y down). */
export function signedArea(r: readonly Vec2[]): number {
  let a = 0;
  const n = r.length;
  for (let i = 0, j = n - 1; i < n; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

export function area(r: readonly Vec2[]): number {
  return Math.abs(signedArea(r));
}

export function perimeter(r: readonly Vec2[], closed = true): number {
  let p = 0;
  const n = r.length;
  for (let i = 1; i < n; i++) p += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
  if (closed && n > 1) p += Math.hypot(r[0][0] - r[n - 1][0], r[0][1] - r[n - 1][1]);
  return p;
}

export function bounds(rings: readonly (readonly Vec2[])[], into?: Bounds): Bounds {
  const b = into ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const r of rings)
    for (const p of r) {
      if (p[0] < b.minX) b.minX = p[0];
      if (p[1] < b.minY) b.minY = p[1];
      if (p[0] > b.maxX) b.maxX = p[0];
      if (p[1] > b.maxY) b.maxY = p[1];
    }
  return b;
}

export function centroid(r: readonly Vec2[]): Vec2 {
  let cx = 0, cy = 0, a = 0;
  const n = r.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f;
    cx += (r[j][0] + r[i][0]) * f;
    cy += (r[j][1] + r[i][1]) * f;
  }
  if (Math.abs(a) < 1e-12) {
    let sx = 0, sy = 0;
    for (const p of r) { sx += p[0]; sy += p[1]; }
    return [sx / Math.max(1, n), sy / Math.max(1, n)];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function reverseRing(r: readonly Vec2[]): Ring {
  return r.slice().reverse() as Ring;
}

/** Returns the ring with the requested sign of signed area. */
export function orient(r: Ring, positive: boolean): Ring {
  return signedArea(r) >= 0 === positive ? r : reverseRing(r);
}

/** Crossing-number point in polygon. */
export function pointInRing(x: number, y: number, r: readonly Vec2[]): boolean {
  let inside = false;
  const n = r.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const yi = r[i][1], yj = r[j][1];
    if (yi > y !== yj > y) {
      const xi = r[i][0], xj = r[j][0];
      if (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Even-odd point in ring set. */
export function pointInRings(x: number, y: number, rings: readonly (readonly Vec2[])[]): boolean {
  let inside = false;
  for (const r of rings) if (pointInRing(x, y, r)) inside = !inside;
  return inside;
}

/** Winding number of the ring set around a point. */
export function windingNumber(x: number, y: number, rings: readonly (readonly Vec2[])[]): number {
  let w = 0;
  for (const r of rings) {
    const n = r.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const x0 = r[j][0], y0 = r[j][1], x1 = r[i][0], y1 = r[i][1];
      if (y0 <= y) {
        if (y1 > y && (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0) > 0) w++;
      } else if (y1 <= y && (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0) < 0) w--;
    }
  }
  return w;
}

export interface SegHit {
  /** Parameter on segment ab. */
  t: number;
  /** Parameter on segment cd. */
  u: number;
  x: number;
  y: number;
}

/** Proper intersection of segments ab and cd (null when parallel or not touching). */
export function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): SegHit | null {
  const rx = b[0] - a[0], ry = b[1] - a[1];
  const sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: a[0] + t * rx, y: a[1] + t * ry };
}

/** Intersection of the infinite lines (p0 + t*d0) and (p1 + u*d1). */
export function lineIntersection(p0: Vec2, d0: Vec2, p1: Vec2, d1: Vec2): { t: number; u: number; x: number; y: number } | null {
  const den = d0[0] * d1[1] - d0[1] * d1[0];
  if (Math.abs(den) < 1e-9) return null;
  const qx = p1[0] - p0[0], qy = p1[1] - p0[1];
  const t = (qx * d1[1] - qy * d1[0]) / den;
  const u = (qx * d0[1] - qy * d0[0]) / den;
  return { t, u, x: p0[0] + t * d0[0], y: p0[1] + t * d0[1] };
}

/** Closest point on segment ab to p; returns [x, y, t, dist^2]. */
export function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number, number, number] {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx, y = ay + t * dy;
  return [x, y, t, (px - x) * (px - x) + (py - y) * (py - y)];
}

export function distToPolyline(px: number, py: number, pts: readonly Vec2[], closed: boolean): number {
  let best = Infinity;
  const n = pts.length;
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const d = closestOnSegment(px, py, a[0], a[1], b[0], b[1])[3];
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Andrew's monotone chain. Returns the hull with positive signed area (our outer orientation). */
export function convexHull(points: readonly Vec2[]): Ring {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.map((q) => [q[0], q[1]] as Vec2);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Vec2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper).map((q) => [q[0], q[1]] as Vec2);
  return orient(hull, true);
}

/** Ramer-Douglas-Peucker simplification (iterative). For closed rings the two farthest-apart anchor points are kept. */
export function rdp(pts: readonly Vec2[], eps: number, closed = true): Ring {
  return rdpIndices(pts, eps, closed).map((i) => [pts[i][0], pts[i][1]] as Vec2);
}

/** Indices (increasing) of the vertices RDP keeps. */
export function rdpIndices(pts: readonly Vec2[], eps: number, closed = true): number[] {
  const n = pts.length;
  if (n < 3) return pts.map((_p, i) => i);
  const keep = new Uint8Array(n);
  const eps2 = eps * eps;
  const run = (i0: number, i1: number) => {
    // indices may wrap for closed rings: i1 can be >= n
    const stack: [number, number][] = [[i0, i1]];
    while (stack.length) {
      const [a, b] = stack.pop()!;
      if (b - a < 2) continue;
      const A = pts[a % n], B = pts[b % n];
      let best = -1, bi = -1;
      for (let k = a + 1; k < b; k++) {
        const P = pts[k % n];
        const d = closestOnSegment(P[0], P[1], A[0], A[1], B[0], B[1])[3];
        if (d > best) { best = d; bi = k; }
      }
      if (best > eps2) {
        keep[bi % n] = 1;
        stack.push([a, bi], [bi, b]);
      }
    }
  };
  if (!closed) {
    keep[0] = keep[n - 1] = 1;
    run(0, n - 1);
  } else {
    // anchor: point 0 and the point farthest from it
    let far = 0, fd = -1;
    for (let i = 1; i < n; i++) {
      const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
      if (d > fd) { fd = d; far = i; }
    }
    keep[0] = keep[far] = 1;
    run(0, far);
    run(far, n);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

/** Chaikin corner cutting. */
export function chaikin(pts: readonly Vec2[], iterations = 1, closed = true): Ring {
  let cur: Vec2[] = pts.map((p) => [p[0], p[1]]);
  for (let it = 0; it < iterations; it++) {
    const n = cur.length;
    const out: Vec2[] = [];
    if (!closed) out.push(cur[0]);
    const m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = cur[i], b = cur[(i + 1) % n];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push(cur[n - 1]);
    cur = out;
  }
  return cur;
}

/** Centripetal Catmull-Rom spline through the points; `samples` points per segment. */
export function catmullRom(pts: readonly Vec2[], samples = 8, closed = true, alpha = 0.5): Ring {
  const n = pts.length;
  if (n < 3) return pts.map((p) => [p[0], p[1]] as Vec2);
  const out: Ring = [];
  const get = (i: number): Vec2 => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const tj = (a: Vec2, b: Vec2) => Math.max(1e-6, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha));
    const t0 = 0, t1 = t0 + tj(p0, p1), t2 = t1 + tj(p1, p2), t3 = t2 + tj(p2, p3);
    for (let s = 0; s < samples; s++) {
      const t = t1 + ((t2 - t1) * s) / samples;
      const lerp = (a: Vec2, b: Vec2, ta: number, tb: number): Vec2 => {
        const w = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
      };
      const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
      out.push(lerp(B1, B2, t1, t2));
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

/** Cumulative arc length per vertex (closed: length n+1, last = perimeter). */
export function arcLengths(pts: readonly Vec2[], closed = true): Float64Array {
  const n = pts.length;
  const s = new Float64Array(closed ? n + 1 : n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (closed && n > 0) s[n] = s[n - 1] + Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]);
  return s;
}

/** Point at arc length `t` along the polyline (closed rings wrap). */
export function pointAt(pts: readonly Vec2[], s: Float64Array, t: number, closed = true): Vec2 {
  const n = pts.length;
  const total = s[s.length - 1];
  if (closed) t = ((t % total) + total) % total;
  else t = Math.max(0, Math.min(total, t));
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid] <= t) lo = mid;
    else hi = mid;
  }
  const a = pts[lo % n], b = pts[(lo + 1) % n];
  const seg = s[lo + 1] - s[lo];
  const w = seg > 0 ? (t - s[lo]) / seg : 0;
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
}

/**
 * Uniform arc-length resampling. If `keepCornersDeg` is given, vertices whose turning angle
 * exceeds it are kept exactly (sections between them are resampled independently).
 */
export function resample(pts: readonly Vec2[], spacing: number, closed = true, keepCornersDeg?: number): Ring {
  const n = pts.length;
  if (n < 2 || !(spacing > 0)) return pts.map((p) => [p[0], p[1]] as Vec2);
  if (keepCornersDeg !== undefined && closed) {
    const ta = turningAngles(pts);
    const thr = (keepCornersDeg * Math.PI) / 180;
    const corners: number[] = [];
    for (let i = 0; i < n; i++) if (Math.abs(ta[i]) > thr) corners.push(i);
    if (corners.length) {
      const out: Ring = [];
      for (let k = 0; k < corners.length; k++) {
        const a = corners[k], b = corners[(k + 1) % corners.length];
        const sec: Vec2[] = [];
        let i = a;
        sec.push(pts[i]);
        do {
          i = (i + 1) % n;
          sec.push(pts[i]);
        } while (i !== b);
        const rs = resample(sec, spacing, false);
        rs.pop();
        for (const p of rs) out.push(p);
      }
      return out;
    }
  }
  const s = arcLengths(pts, closed);
  const total = s[s.length - 1];
  if (total <= 0) return [[pts[0][0], pts[0][1]]];
  const count = Math.max(closed ? 3 : 2, Math.round(total / spacing));
  const step = total / count;
  const out: Ring = [];
  let seg = 0;
  const m = closed ? count : count + 1;
  for (let k = 0; k < m; k++) {
    const t = k * step;
    while (seg < s.length - 2 && s[seg + 1] < t) seg++;
    const a = pts[seg % n], b = pts[(seg + 1) % n];
    const len = s[seg + 1] - s[seg];
    const w = len > 0 ? Math.min(1, Math.max(0, (t - s[seg]) / len)) : 0;
    out.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]);
  }
  if (!closed) out[out.length - 1] = [pts[n - 1][0], pts[n - 1][1]];
  return out;
}

/** Signed exterior (turning) angle at each vertex in radians; positive = convex for our orientation. */
export function turningAngles(pts: readonly Vec2[], closed = true): Float64Array {
  const n = pts.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - c[0], by = q[1] - c[1];
    out[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  }
  return out;
}

/** Discrete curvature (turning angle / mean adjacent edge length). */
export function curvature(pts: readonly Vec2[], closed = true): Float64Array {
  const n = pts.length;
  const ta = turningAngles(pts, closed);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const l = 0.5 * (Math.hypot(c[0] - p[0], c[1] - p[1]) + Math.hypot(q[0] - c[0], q[1] - c[1]));
    out[i] = l > 0 ? ta[i] / l : 0;
  }
  return out;
}

/** Unit tangents (central difference) per vertex. */
export function tangents(pts: readonly Vec2[], closed = true): Vec2[] {
  const n = pts.length;
  const out: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
    const q = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const l = Math.hypot(dx, dy) || 1;
    out[i] = [dx / l, dy / l];
  }
  return out;
}

/**
 * Gaussian smoothing along the ring (assumes roughly uniform vertex spacing `spacing`).
 * sigma in the same units as the coordinates.
 */
export function smoothRing(pts: readonly Vec2[], sigma: number, spacing: number, closed = true): Ring {
  const n = pts.length;
  const r = Math.min(Math.floor(n / 2) - 1, Math.ceil((3 * sigma) / Math.max(1e-9, spacing)));
  if (r < 1 || n < 5) return pts.map((p) => [p[0], p[1]] as Vec2);
  const w = new Float64Array(2 * r + 1);
  let sum = 0;
  const sg = sigma / spacing;
  for (let k = -r; k <= r; k++) {
    w[k + r] = Math.exp(-(k * k) / (2 * sg * sg));
    sum += w[k + r];
  }
  for (let k = 0; k < w.length; k++) w[k] /= sum;
  const out: Ring = new Array(n);
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    if (closed) {
      for (let k = -r; k <= r; k++) {
        const p = pts[(i + k + n) % n];
        x += p[0] * w[k + r];
        y += p[1] * w[k + r];
      }
    } else {
      let ws = 0;
      for (let k = -r; k <= r; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        x += pts[j][0] * w[k + r];
        y += pts[j][1] * w[k + r];
        ws += w[k + r];
      }
      x /= ws;
      y /= ws;
    }
    out[i] = [x, y];
  }
  return out;
}

/**
 * Gaussian smoothing of a closed ring with a per-vertex sigma (same units as the coordinates).
 * Computed as a blend of a few fixed-sigma smoothings (sigma halving per level), interpolated per
 * vertex: cheap, and smooth as long as the sigmas vary slowly along the ring.
 */
export function smoothRingVar(pts: readonly Vec2[], sigmas: ArrayLike<number>, spacing: number): Ring {
  const n = pts.length;
  let sMax = 0;
  for (let i = 0; i < n; i++) if (sigmas[i] > sMax) sMax = sigmas[i];
  if (n < 5 || sMax < 0.3 * spacing) return pts.map((p) => [p[0], p[1]] as Vec2);
  // levels: sMax, sMax/2, ... down to ~0.3 spacing, then 0 (= the input)
  const lv: number[] = [];
  for (let s = sMax; s >= 0.3 * spacing && lv.length < 8; s /= 2) lv.push(s);
  lv.push(0);
  const rings: (readonly Vec2[])[] = lv.map((s) => (s > 0 ? smoothRing(pts, s, spacing) : pts));
  const out: Ring = new Array(n);
  for (let i = 0; i < n; i++) {
    const s = Math.max(0, Math.min(sMax, sigmas[i]));
    let k = 0;
    while (k + 1 < lv.length && lv[k + 1] > s) k++;
    // lv[k] >= s > lv[k+1] (or k = last)
    const k1 = Math.min(lv.length - 1, k + 1);
    const a = lv[k], b = lv[k1];
    const t = a > b ? (a - s) / (a - b) : 0;
    const A = rings[k][i], B = rings[k1][i];
    out[i] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  }
  return out;
}

/** Removes consecutive duplicate / nearly coincident vertices. */
export function dedupe(pts: readonly Vec2[], eps = 1e-6, closed = true): Ring {
  const out: Ring = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    if (!l || Math.abs(l[0] - p[0]) > eps || Math.abs(l[1] - p[1]) > eps) out.push([p[0], p[1]]);
  }
  if (closed && out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps) out.pop();
  }
  return out;
}

// ---------------------------------------------------------------------------
// Self intersections
// ---------------------------------------------------------------------------

/** The grid of forEachSegmentPair: its box, and how wide a cell is. */
function gridOf(pts: readonly Vec2[]): { b: ReturnType<typeof bounds>; cell: number } {
  const n = pts.length, b = bounds([pts]);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n];
    total += Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]);
  }
  return { b, cell: Math.max(1e-6, (2 * total) / n, Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2048) };
}

/** Uniform-grid broad phase over ring segments. Calls fn(i, j) for candidate pairs (i < j); a pair that shares several cells comes several times. */
function forEachSegmentPair(pts: readonly Vec2[], fn: (i: number, j: number) => boolean | void): void {
  const n = pts.length;
  if (n < 4) return;
  const { b, cell } = gridOf(pts);
  const gw = Math.max(1, Math.ceil((b.maxX - b.minX) / cell) + 1);
  const grid = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n];
    const x0 = Math.floor((Math.min(a[0], c[0]) - b.minX) / cell), x1 = Math.floor((Math.max(a[0], c[0]) - b.minX) / cell);
    const y0 = Math.floor((Math.min(a[1], c[1]) - b.minY) / cell), y1 = Math.floor((Math.max(a[1], c[1]) - b.minY) / cell);
    for (let gy = y0; gy <= y1; gy++)
      for (let gx = x0; gx <= x1; gx++) {
        const k = gy * gw + gx;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(i);
      }
  }
  for (const l of grid.values()) if (pairsOf(l, n, fn)) return;
}

/** The pairs of one cell (segments are entered in their order, so i < j). true: `fn` has seen enough. */
function pairsOf(l: readonly number[], n: number, fn: (i: number, j: number) => boolean | void): boolean {
  for (let p = 0; p < l.length; p++)
    for (let q = p + 1; q < l.length; q++) {
      const i = l[p], j = l[q];
      if (j - i <= 1 || (i === 0 && j === n - 1)) continue; // adjacent
      if (fn(i, j) === true) return true;
    }
  return false;
}

/** All proper self intersections of a closed ring: pairs of segment indices. */
export function selfIntersections(pts: readonly Vec2[]): [number, number][] {
  const n = pts.length;
  const out: [number, number][] = [], had = new Set<number>();
  forEachSegmentPair(pts, (i, j) => {
    if (!segmentIntersection(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]) || had.has(i * n + j)) return;
    had.add(i * n + j);
    out.push([i, j]);
  });
  return out;
}

export function hasSelfIntersections(pts: readonly Vec2[]): boolean {
  const n = pts.length;
  let hit = false;
  forEachSegmentPair(pts, (i, j) => {
    if (segmentIntersection(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) {
      hit = true;
      return true;
    }
  });
  return hit;
}

/**
 * Removes self intersections by cutting off loops: at an intersection of segments i and j the
 * ring splits into two loops; the one with the larger area (same orientation as the original)
 * is kept. Repeats until clean (bounded). Good for the small loops noise displacement creates.
 */
export function removeSelfIntersections(ring: readonly Vec2[], maxIter = 200): Ring {
  let cur: Ring = dedupe(ring, 1e-9);
  const sign = Math.sign(signedArea(cur)) || 1;
  if (cur.length < 4) return cur;
  // All crossings are looked for once and carried along: what is cut off takes its own with it, and only the two shortened segments are new.
  let hits = selfIntersections(cur);
  for (let it = 0; it < maxIter && cur.length >= 4 && hits.length; it++) {
    const n = cur.length, [i, j] = hits.length > 1 ? firstInGrid(cur, hits) : hits[0];
    const { x, y } = segmentIntersection(cur[i], cur[(i + 1) % n], cur[j], cur[(j + 1) % n])!;
    // loop A: X, i+1 .. j ; loop B: X, j+1 .. i (wrapping)
    const A: Ring = [[x, y]];
    for (let k = i + 1; k <= j; k++) A.push(cur[k]);
    const B: Ring = [[x, y]];
    for (let k = j + 1; k < n + i + 1; k++) B.push(cur[k % n]);
    const aA = signedArea(A) * sign, aB = signedArea(B) * sign, inA = aA >= aB, next = dedupe(inA ? A : B, 1e-9);
    // (where points fell together the numbers no longer run on: all is looked for again)
    hits = next.length === (inA ? A : B).length ? carried(next, hits, inA ? i + 1 : j + 1, n) : selfIntersections(next);
    cur = next;
  }
  return cur;
}

/**
 * The crossings of a loop cut out of a ring of `n`: `next` is the new point and then the ring's points from number `from` on. Of its segments the
 * first and the last end in the new point; the others are segments of the ring, k of the loop being from + k - 1 of the ring.
 */
function carried(next: Ring, hits: readonly [number, number][], from: number, n: number): [number, number][] {
  const m = next.length, out: [number, number][] = [];
  if (m < 4) return out;
  const apart = (p: number, q: number): boolean => q - p > 1 && !(p === 0 && q === m - 1);
  for (const [i, j] of hits) {
    const p = ((i - from + n) % n) + 1, q = ((j - from + n) % n) + 1;
    // (1 .. m - 2: whole segments that are still there)
    if (p <= m - 2 && q <= m - 2 && apart(Math.min(p, q), Math.max(p, q))) out.push(p < q ? [p, q] : [q, p]);
  }
  for (let k = 1; k < m; k++) {
    if (apart(0, k) && segmentIntersection(next[0], next[1], next[k], next[(k + 1) % m])) out.push([0, k]);
    if (k < m - 1 && apart(k, m - 1) && segmentIntersection(next[k], next[k + 1], next[m - 1], next[0])) out.push([k, m - 1]);
  }
  return out;
}

/**
 * The crossing that forEachSegmentPair would come to first. It goes through the cells in the order in which the segments, one after another, first
 * enter them, and through the pairs of a cell in order: so the first is found with the first segment that enters a cell two crossing segments share.
 */
function firstInGrid(pts: Ring, hits: readonly [number, number][]): [number, number] {
  const n = pts.length, { b, cell } = gridOf(pts);
  const cellsOf = (i: number): [number, number, number, number] => {
    const a = pts[i], c = pts[(i + 1) % n];
    return [Math.floor((Math.min(a[0], c[0]) - b.minX) / cell), Math.floor((Math.min(a[1], c[1]) - b.minY) / cell), Math.floor((Math.max(a[0], c[0]) - b.minX) / cell), Math.floor((Math.max(a[1], c[1]) - b.minY) / cell)];
  };
  const shared = hits.map(([i, j]) => {
    const p = cellsOf(i), q = cellsOf(j);
    return { i, j, x0: Math.max(p[0], q[0]), y0: Math.max(p[1], q[1]), x1: Math.min(p[2], q[2]), y1: Math.min(p[3], q[3]) };
  });
  for (let s = 0; s < n; s++) {
    const [x0, y0, x1, y1] = cellsOf(s);
    let best: [number, number, number, number] | null = null;
    for (const h of shared) {
      const gx = Math.max(x0, h.x0), gy = Math.max(y0, h.y0);
      if (gx > Math.min(x1, h.x1) || gy > Math.min(y1, h.y1)) continue;
      const d = best ? gy - best[0] || gx - best[1] || h.i - best[2] || h.j - best[3] : -1;
      if (d < 0) best = [gy, gx, h.i, h.j];
    }
    if (best) return [best[2], best[3]];
  }
  return hits[0];
}

// ---------------------------------------------------------------------------
// Ring sets (outer + holes)
// ---------------------------------------------------------------------------

/** Nesting depth of each ring (how many other rings contain it). */
export function nestingDepths(rings: readonly (readonly Vec2[])[]): number[] {
  const bb = rings.map((r) => bounds([r]));
  return rings.map((r, i) => {
    if (!r.length) return 0;
    // test a point slightly robustly: the first vertex
    const [px, py] = r[0];
    let d = 0;
    for (let j = 0; j < rings.length; j++) {
      if (j === i) continue;
      const b = bb[j];
      if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
      if (pointInRing(px, py, rings[j])) d++;
    }
    return d;
  });
}

/** Orients rings so even nesting depth = outer (positive area), odd = hole (negative). */
export function normalizeOrientation(rings: readonly Ring[]): Ring[] {
  const depth = nestingDepths(rings);
  return rings.map((r, i) => orient(r, depth[i] % 2 === 0));
}

export function translateRings(rings: readonly (readonly Vec2[])[], dx: number, dy: number): Ring[] {
  return rings.map((r) => r.map((p) => [p[0] + dx, p[1] + dy] as Vec2));
}
