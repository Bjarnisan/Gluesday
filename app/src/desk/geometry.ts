/**
 * Desk geometry (pure, mm): stored outlines, the waste around a piece, holes, the laser's skeleton, rips and balls.
 *
 * THE RULE of DOC-189: a waste piece is built from the piece's own outline points, never from a copy that was drawn again, so
 * the offcut and the piece fit exactly. `splitWaste` cuts the waste only along lines that start on the convex hull and leave
 * it at right angles: such lines never cross each other or the piece, whatever the shape.
 */
import type { Vec2 } from '../model/types';
import { area, bounds, convexHull, dedupe, nestingDepths, orient, pointInRing, rdp, removeSelfIntersections, type Ring } from '../geometry/polygon';
import { mulberry32 } from '../util/random';
import { DESK_MAX_PIECES, DESK_MAX_RINGS, DESK_MAX_RING_POINTS, DESK_UNIT_MM, type CutSpan, type DeskOutline, type DeskRing } from './types';

/** Detail below this (mm) is dropped from a stored outline. */
const SIMPLIFY_MM = 0.1;
/** Paper or holes smaller than this (mm²) are not worth a scrap. */
export const MIN_AREA_MM2 = 0.8;

// ---- stored outlines -------------------------------------------------------------------------------------------------

export function packRing(r: readonly Vec2[]): DeskRing {
  const out: number[] = [];
  for (const [x, y] of r) {
    const a = Math.round(x / DESK_UNIT_MM) || 0; // (|| 0: no minus zero, which JSON would change)
    const b = Math.round(y / DESK_UNIT_MM) || 0;
    const n = out.length;
    if (n && out[n - 2] === a && out[n - 1] === b) continue;
    out.push(a, b);
  }
  if (out.length > 2 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
  return out;
}
export function unpackRing(r: DeskRing): Ring {
  const out: Ring = [];
  for (let i = 0; i + 1 < r.length; i += 2) out.push([r[i] * DESK_UNIT_MM, r[i + 1] * DESK_UNIT_MM]);
  return out;
}
export const unpackOutline = (o: DeskOutline): Ring[][] => o.map((p) => p.map(unpackRing));

function simplify(r: readonly Vec2[]): Ring {
  let eps = SIMPLIFY_MM;
  let s = rdp(r, eps);
  while (s.length > DESK_MAX_RING_POINTS) s = rdp(s, (eps *= 1.6));
  return s;
}

/**
 * Loose even-odd rings (mm) of paper pieces -> the compact outline: per piece its outer ring, then its holes, simplified to
 * 0.1 mm. Paper lying inside a hole is a piece of its own. The live view goes through this too, so freezing changes nothing.
 */
export function compactOutline(rings: readonly (readonly Vec2[])[]): DeskOutline {
  const clean = rings.map((r) => dedupe(r)).filter((r) => r.length >= 3 && area(r) >= MIN_AREA_MM2);
  const depth = nestingDepths(clean);
  const outers = clean.map((r, i) => ({ r, i })).filter(({ i }) => depth[i] % 2 === 0);
  const out: DeskOutline = [];
  for (const o of outers.slice(0, DESK_MAX_PIECES)) {
    const holes = clean.filter((h, j) => depth[j] === depth[o.i] + 1 && pointInRing(h[0][0], h[0][1], o.r));
    const piece = [o.r, ...holes].slice(0, DESK_MAX_RINGS).map((r) => packRing(simplify(r))).filter((r) => r.length >= 6);
    if (piece.length) out.push(piece);
  }
  return out;
}

// ---- small helpers ---------------------------------------------------------------------------------------------------

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export function boxOf(rings: readonly (readonly Vec2[])[]): Box {
  const b = bounds(rings);
  return { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY };
}
export const growBox = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });
export const uniteBox = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export const boxRing = (b: Box): Ring => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
/** Paper area of even-odd rings whose first ring is the outer one. */
export const paperArea = (rings: readonly (readonly Vec2[])[]): number => rings.reduce((s, r, i) => s + (i ? -area(r) : area(r)), 0);

/** Long straight edges get points of their own, so a cut can start anywhere along them. */
function densify(r: Ring, maxMm: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    out.push(a);
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxMm);
    for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

// ---- the waste around a piece ------------------------------------------------------------------------------------------

interface Exposed {
  /** Index in the ring, place along the hull (0..1) and the direction out. */
  i: number;
  s: number;
  n: Vec2;
}

/** The ring points that lie on the convex hull, in ring order, each with the direction straight out of the hull. */
function exposedPoints(ring: Ring): Exposed[] {
  const hull = convexHull(ring);
  const m = hull.length;
  if (m < 3) return [];
  const len = hull.map((a, k) => Math.hypot(hull[(k + 1) % m][0] - a[0], hull[(k + 1) % m][1] - a[1]));
  const total = len.reduce((a, b) => a + b, 0);
  const normal = (k: number): Vec2 => {
    const a = hull[k], b = hull[(k + 1) % m];
    return [(b[1] - a[1]) / len[k], -(b[0] - a[0]) / len[k]];
  };
  const out: Exposed[] = [];
  ring.forEach((p, i) => {
    let before = 0;
    for (let k = 0; k < m; before += len[k], k++) {
      const a = hull[k], n = normal(k);
      if (Math.abs((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]) > 1e-7) continue;
      const t = (p[0] - a[0]) * -n[1] + (p[1] - a[1]) * n[0];
      if (t < -1e-7 || t >= len[k] - 1e-7) continue; // (the end point belongs to the next edge)
      if (t > 1e-7) out.push({ i, s: (before + t) / total, n });
      else {
        // a corner of the hull: between the two edges that meet there
        const q = normal((k + m - 1) % m);
        const l = Math.hypot(n[0] + q[0], n[1] + q[1]) || 1;
        out.push({ i, s: before / total, n: [(n[0] + q[0]) / l, (n[1] + q[1]) / l] });
      }
      break;
    }
  });
  return out;
}

/** Where the line from p along n leaves the box, and how far round the box that is (0..4, corners at whole numbers). */
function leaveBox(p: Vec2, n: Vec2, b: Box): { q: Vec2; u: number } {
  const tx = n[0] > 1e-12 ? (b.x1 - p[0]) / n[0] : n[0] < -1e-12 ? (b.x0 - p[0]) / n[0] : Infinity;
  const ty = n[1] > 1e-12 ? (b.y1 - p[1]) / n[1] : n[1] < -1e-12 ? (b.y0 - p[1]) / n[1] : Infinity;
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  if (tx <= ty) {
    const y = p[1] + n[1] * tx;
    return n[0] > 0 ? { q: [b.x1, y], u: 1 + (y - b.y0) / h } : { q: [b.x0, y], u: 3 + (b.y1 - y) / h };
  }
  const x = p[0] + n[0] * ty;
  return n[1] > 0 ? { q: [x, b.y1], u: 2 + (b.x1 - x) / w } : { q: [x, b.y0], u: (x - b.x0) / w };
}

export interface WasteBit {
  ring: Ring;
  /** The points of `ring` that are the piece's own edge. */
  span: CutSpan;
}

/**
 * The paper between a piece and the edge of its sheet, cut into `count` bits. Together they are exactly the sheet minus the
 * piece (its holes drop out on their own, shapes.ts). `sheet` must hold the piece with room to spare.
 */
export function splitWaste(outer: readonly Vec2[], sheet: Box, count: number, seed: number): WasteBit[] {
  const base = orient(outer.map((p) => [p[0], p[1]] as Vec2), true);
  const ring = densify(base, Math.max(2, Math.hypot(sheet.x1 - sheet.x0, sheet.y1 - sheet.y0) / 60));
  const ex = exposedPoints(ring);
  if (!ex.length) return [];
  const rnd = mulberry32(seed);
  const n = Math.max(1, Math.min(ex.length, Math.round(count)));
  const start = rnd();
  const chosen = new Map<number, Exposed>();
  for (let k = 0; k < n; k++) {
    const want = (start + (k + (rnd() - 0.5) * 0.7) / n + 2) % 1;
    let best = ex[0], bd = Infinity;
    for (const e of ex) {
      const d = Math.abs(e.s - want);
      const dd = Math.min(d, 1 - d);
      if (dd < bd) (bd = dd), (best = e);
    }
    chosen.set(best.i, best);
  }
  const cuts = [...chosen.values()].sort((a, b) => a.i - b.i);
  const ends = cuts.map((c) => leaveBox(ring[c.i], c.n, sheet));
  const corners: Vec2[] = boxRing(sheet);
  return cuts.map((c, k) => {
    const j = (k + 1) % cuts.length;
    const d = cuts[j];
    const steps = j === k ? ring.length : (d.i - c.i + ring.length) % ring.length;
    const pts: Ring = [];
    for (let s = 0; s <= steps; s++) pts.push(ring[(c.i + s) % ring.length]);
    const span: CutSpan = { ring: 0, from: 0, to: pts.length - 1 };
    // out along the second cut, back along the edge of the sheet, in along the first
    pts.push(ends[j].q);
    let from = ends[j].u;
    if (from <= ends[k].u + 1e-12) from += 4;
    for (let q = Math.ceil(from - 1e-9) - 1; q > ends[k].u + 1e-9; q--) pts.push(corners[((q % 4) + 4) % 4]);
    pts.push(ends[k].q);
    return { ring: pts, span };
  });
}

/** The ring moved `d` mm outward (negative: inward), for the kerf of a laser. Meant for d well under the size of the shape. */
export function offsetRing(r: readonly Vec2[], d: number): Ring {
  const ring = densify(orient(r.map((p) => [p[0], p[1]] as Vec2), true), 3);
  const n = ring.length;
  const out: Ring = ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n1: Vec2 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1];
    const n2: Vec2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2];
    const k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); // (mitre, limited at sharp points)
    return [p[0] + (d * (n1[0] + n2[0])) / k, p[1] + (d * (n1[1] + n2[1])) / k];
  });
  return removeSelfIntersections(out);
}

// ---- rips and balls ----------------------------------------------------------------------------------------------------

/** Keeps the part of a ring on one side of a line (Sutherland-Hodgman); both sides share the points on the line. */
function clipHalf(r: Ring, o: Vec2, n: Vec2): Ring {
  const side = (p: Vec2): number => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1];
  const out: Ring = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/**
 * Tears a piece in two across its middle. The tear wanders, and it is the same line for both halves (a function of the place
 * along it), so they still fit. Returns the halves (outer ring first, then holes).
 */
export function ripPiece(rings: readonly (readonly Vec2[])[], seed: number): Ring[][] {
  const rnd = mulberry32(seed);
  const b = boxOf(rings);
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const o: Vec2 = [(b.x0 + b.x1) / 2 + (rnd() - 0.5) * 0.2 * w, (b.y0 + b.y1) / 2 + (rnd() - 0.5) * 0.2 * h];
  const a = (w > h ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.7; // across the long side
  const n: Vec2 = [Math.cos(a), Math.sin(a)];
  const amp = Math.min(3, 0.04 * Math.min(w, h));
  const ph = [rnd() * 7, rnd() * 7, rnd() * 7];
  const wander = (s: number): number => amp * (0.6 * Math.sin(s * 0.13 + ph[0]) + 0.3 * Math.sin(s * 0.41 + ph[1]) + 0.16 * Math.sin(s * 1.3 + ph[2]));
  const jag = (r: Ring): Ring => {
    const out: Ring = [];
    const on = (p: Vec2): boolean => Math.abs((p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1]) < 1e-7;
    const move = (p: Vec2): Vec2 => {
      const d = wander((p[0] - o[0]) * -n[1] + (p[1] - o[1]) * n[0]);
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    };
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      if (!on(p)) {
        out.push(p);
        continue;
      }
      out.push(move(p));
      if (!on(q)) continue;
      const k = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.8);
      for (let j = 1; j < k; j++) out.push(move([p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k]));
    }
    return out;
  };
  return ([n, [-n[0], -n[1]]] as Vec2[])
    .map((m) => rings.map((r) => jag(clipHalf(r as Ring, o, m))).filter((r) => r.length >= 3 && area(r) > 1e-6))
    .filter((half) => half.length > 0);
}

/** The outline of a crumpled ball of `areaMm2` of paper. A4 of office paper gives a ball about 55 mm across. */
export function ballRing(areaMm2: number, thicknessMm: number, seed: number): Ring {
  const rnd = mulberry32(seed);
  const r = Math.max(2, 0.105 * Math.sqrt(Math.max(0, areaMm2)) * (1 + 0.8 * Math.min(0.6, Math.max(0, thicknessMm - 0.1))));
  const n = 24, turn = rnd() * 6;
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + (rnd() - 0.5) * 0.7) / n) * Math.PI * 2;
    const d = r * (0.88 + 0.17 * rnd() + 0.05 * Math.sin(a * 2 + turn) + 0.035 * Math.sin(a * 5 - turn));
    return [Math.cos(a) * d, Math.sin(a) * d] as Vec2;
  });
}

/** A small ragged flake about `size` mm across. */
export function flakeRing(size: number, stretch: number, seed: number): Ring {
  const rnd = mulberry32(seed);
  const n = 7;
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + (rnd() - 0.5) * 0.8) / n) * Math.PI * 2;
    const d = (size / 2) * (0.6 + 0.5 * rnd());
    return [Math.cos(a) * d * stretch, (Math.sin(a) * d) / stretch] as Vec2;
  });
}
