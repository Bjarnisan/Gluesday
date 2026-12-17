/**
 * Folded instead of cut. Reference: references/05-folds-creases. Straight folds can only
 * remove what lies beyond a line, so the shape becomes a convex polygon of a few long fold
 * lines (4-12 edges; skill = how many and how precisely placed). Edges are folded UNDER
 * (crease along each edge, meta.foldedEdges = 1 so the renderer draws rounded folds, no cut
 * core). Some convex corners are dog-eared OVER to the front: the corner triangle is mirrored
 * across the fold line into a flap showing the back of the paper (CutResult.flaps + crease).
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, convexHull, lineIntersection, orient, resample, signedArea, type Ring } from '../geometry/polygon';
import { hashSeed, Rng } from '../util/random';
import { lerp, type ToolContext } from './context';
import { unit } from './path';

/** Reduces a convex polygon to at most k edges by extending neighbours (minimum added area). */
export function circumscribeK(hull: Vec2[], k: number): Vec2[] {
  let v = hull.slice();
  const m0 = v.length;
  for (let guard = 0; v.length > k && guard < m0 * 2; guard++) {
    const m = v.length;
    let best = -1, bestA = Infinity;
    let bestX: Vec2 = [0, 0];
    for (let i = 0; i < m; i++) {
      const a0 = v[(i - 1 + m) % m], a1 = v[i], b0 = v[(i + 1) % m], b1 = v[(i + 2) % m];
      const hit = lineIntersection(a1, [a1[0] - a0[0], a1[1] - a0[1]], b0, [b1[0] - b0[0], b1[1] - b0[1]]);
      if (!hit || hit.t <= 0 || hit.u >= 0) continue;
      const X: Vec2 = [hit.x, hit.y];
      const tri = Math.abs((b0[0] - a1[0]) * (X[1] - a1[1]) - (b0[1] - a1[1]) * (X[0] - a1[0])) / 2;
      if (tri < bestA) {
        bestA = tri;
        best = i;
        bestX = X;
      }
    }
    if (best < 0) break;
    const m1 = v.length;
    const j = (best + 1) % m1;
    if (j === 0) {
      v = v.slice(1, best).concat([bestX]);
    } else {
      v.splice(best, 2, bestX);
    }
  }
  return v;
}

/** Polygon from lines (point, direction) in order: vertex i = line i-1 x line i. */
function polygonFromLines(lines: { p: Vec2; d: Vec2 }[]): Vec2[] | null {
  const m = lines.length;
  const out: Vec2[] = [];
  for (let i = 0; i < m; i++) {
    const a = lines[(i - 1 + m) % m], b = lines[i];
    const hit = lineIntersection(a.p, a.d, b.p, b.d);
    if (!hit) return null;
    out.push([hit.x, hit.y]);
  }
  return out;
}

function isConvexPositive(v: Vec2[]): boolean {
  const m = v.length;
  if (m < 3 || signedArea(v) <= 0) return false;
  for (let i = 0; i < m; i++) {
    const a = v[i], b = v[(i + 1) % m], c = v[(i + 2) % m];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-6) return false;
  }
  return true;
}

export function foldedCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const sk = ctx.skill;
  const rf = 0.6 + 0.8 * ctx.rough;
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const outers = rings.filter((r) => signedArea(r) > 0);
  outers.forEach((ring, ri) => {
    const rng = new Rng(hashSeed(ctx.seed, 'fold', ri));
    const pts = resample(ring, Math.max(1, 0.5 * mm));
    let hull = convexHull(pts);
    if (hull.length < 3) return;
    const sizeMm = Math.sqrt(area(hull)) / mm;
    const k = Math.max(3, Math.round(lerp(4.5, 11.5, sk) + rng.range(-0.8, 0.8) + Math.min(2, sizeMm / 60)));
    hull = circumscribeK(hull, k);
    // fold lines with hand imprecision
    const sigT = (lerp(5.5, 0.8, sk) * rf * Math.PI) / 180;
    const sigO = lerp(1.6, 0.2, sk) * rf * mm;
    const m = hull.length;
    let poly: Vec2[] | null = null;
    for (let attempt = 0; attempt < 6 && !poly; attempt++) {
      const lines: { p: Vec2; d: Vec2 }[] = [];
      const damp = 1 / (1 + attempt);
      for (let i = 0; i < m; i++) {
        const a = hull[i], b = hull[(i + 1) % m];
        const d = unit(b[0] - a[0], b[1] - a[1]);
        const th = rng.gauss() * sigT * damp;
        const c = Math.cos(th), s = Math.sin(th);
        const dr: Vec2 = [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
        const off = Math.abs(rng.gauss()) * sigO * damp;
        const mid: Vec2 = [(a[0] + b[0]) / 2 + d[1] * off, (a[1] + b[1]) / 2 - d[0] * off];
        lines.push({ p: mid, d: dr });
      }
      // polygonFromLines gives vertex i at the intersection of line i-1 and line i
      const pv = polygonFromLines(lines);
      if (pv && isConvexPositive(pv) && area(pv) > area(hull) * 0.7 && area(pv) < area(hull) * 1.6) poly = pv;
    }
    if (!poly) poly = hull;
    // dog-ears
    const pDog = lerp(0.5, 0.28, sk) * (0.7 + 0.6 * ctx.rough);
    const final: Vec2[] = [];
    const M = poly.length;
    const edgeLen = (i: number) => Math.hypot(poly![(i + 1) % M][0] - poly![i][0], poly![(i + 1) % M][1] - poly![i][1]);
    const foldEdges: [Vec2, Vec2][] = [];
    let dogs = 0;
    for (let i = 0; i < M; i++) {
      const C = poly[i];
      const prev = poly[(i - 1 + M) % M], next = poly[(i + 1) % M];
      const dIn = unit(C[0] - prev[0], C[1] - prev[1]);
      const dOut = unit(next[0] - C[0], next[1] - C[1]);
      const turn = Math.atan2(dIn[0] * dOut[1] - dIn[1] * dOut[0], dIn[0] * dOut[0] + dIn[1] * dOut[1]);
      const lIn = edgeLen((i - 1 + M) % M), lOut = edgeLen(i);
      if (turn > 0.6 && lIn > 14 * mm && lOut > 14 * mm && dogs < Math.max(1, M / 3) && rng.chance(pDog)) {
        const base = rng.range(4, 13) * Math.min(1.4, Math.max(0.5, sizeMm / 70)) * mm;
        const d1 = Math.min(lIn * 0.35, base * rng.range(0.75, 1.3));
        const d2 = Math.min(lOut * 0.35, base * rng.range(0.75, 1.3));
        const P1: Vec2 = [C[0] - dIn[0] * d1, C[1] - dIn[1] * d1];
        const P2: Vec2 = [C[0] + dOut[0] * d2, C[1] + dOut[1] * d2];
        // reflect C across P1P2
        const ux = P2[0] - P1[0], uy = P2[1] - P1[1];
        const ul = ux * ux + uy * uy;
        const t = ((C[0] - P1[0]) * ux + (C[1] - P1[1]) * uy) / ul;
        const fx = P1[0] + ux * t, fy = P1[1] + uy * t;
        const Cr: Vec2 = [2 * fx - C[0], 2 * fy - C[1]];
        // fold isn't perfectly flat: the tip lands slightly off
        const wob = rng.gauss() * lerp(0.6, 0.15, sk) * mm;
        Cr[0] += (-uy / Math.sqrt(ul)) * wob;
        Cr[1] += (ux / Math.sqrt(ul)) * wob;
        final.push(P1, P2);
        out.flaps.push(orient([P1, Cr, P2], true));
        out.creases.push({ a: P1, b: P2, strength: 0.95 });
        dogs++;
      } else final.push(C);
    }
    out.rings.push(orient(final, true));
    // folded-under edges: a crease along every fold line (slightly inside the edge)
    const F = final.length;
    for (let i = 0; i < F; i++) {
      const a = final[i], b = final[(i + 1) % F];
      const d = unit(b[0] - a[0], b[1] - a[1]);
      const inset = 0.2 * mm;
      // inward normal for positive rings is (-d.y, d.x)
      const nx = -d[1] * inset, ny = d[0] * inset;
      const isDogFold = out.creases.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
      if (isDogFold) continue;
      foldEdges.push([a, b]);
      out.creases.push({ a: [a[0] + nx, a[1] + ny], b: [b[0] + nx, b[1] + ny], strength: lerp(0.45, 0.3, sk) });
    }
  });
  out.meta = { foldedEdges: 1, foldSeed: ctx.seed % 65536 };
  return out;
}
