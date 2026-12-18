/**
 * Shared machinery for the hand-tool path generators: ring analysis (arc length, normals,
 * turning), corner detection, mitering of offset arcs, blade-stroke planning and polyline
 * surgery used at stroke junctions.
 *
 * Orientation: rings are "outer positive / holes negative" (geometry/polygon.ts) so the normal
 * (t.y, -t.x) points away from the paper; a positive turn is convex.
 */
import type { Vec2 } from '../model/types';
import { lineIntersection, resample, type Ring } from '../geometry/polygon';
import type { Rng } from '../util/random';

export interface PathInfo {
  pts: Vec2[];
  n: number;
  /** Arc length at each vertex, length n + 1 (last = perimeter). */
  s: Float64Array;
  L: number;
  /** Unit tangent (central difference). */
  tan: Vec2[];
  /** Unit normal pointing away from the paper. */
  nrm: Vec2[];
  /** Turning angle at each vertex (+ convex). */
  turn: Float64Array;
  spacing: number;
}

export function analyze(ring: readonly Vec2[], spacing: number, keepCornersDeg?: number): PathInfo {
  const pts = resample(ring, spacing, true, keepCornersDeg);
  return analyzeRaw(pts, spacing);
}

export function analyzeRaw(pts: Vec2[], spacing: number): PathInfo {
  const n = pts.length;
  const s = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const a = pts[i - 1], b = pts[i % n];
    s[i] = s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const tan: Vec2[] = new Array(n);
  const nrm: Vec2[] = new Array(n);
  const turn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - c[0], by = q[1] - c[1];
    const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
    let tx = ax / la + bx / lb, ty = ay / la + by / lb;
    const lt = Math.hypot(tx, ty);
    if (lt < 1e-9) {
      tx = bx / lb;
      ty = by / lb;
    } else {
      tx /= lt;
      ty /= lt;
    }
    tan[i] = [tx, ty];
    nrm[i] = [ty, -tx];
    turn[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  }
  return { pts, n, s, L: s[n], tan, nrm, turn, spacing };
}

/** Arc length at an unwrapped vertex index (may exceed n). */
export function arcAt(info: PathInfo, k: number): number {
  const n = info.n;
  const w = Math.floor(k / n);
  return info.s[k - w * n] + w * info.L;
}

export function P(info: PathInfo, k: number): Vec2 {
  const n = info.n;
  return info.pts[((k % n) + n) % n];
}
export function N(info: PathInfo, k: number): Vec2 {
  const n = info.n;
  return info.nrm[((k % n) + n) % n];
}

/** Window turning (sum of turning over +-h vertices) for every vertex. */
export function windowTurning(info: PathInfo, h: number): Float64Array {
  const n = info.n;
  const out = new Float64Array(n);
  if (n === 0) return out;
  h = Math.min(h, Math.floor((n - 1) / 2));
  let acc = 0;
  for (let k = -h; k <= h; k++) acc += info.turn[((k % n) + n) % n];
  for (let i = 0; i < n; i++) {
    out[i] = acc;
    acc -= info.turn[(((i - h) % n) + n) % n];
    acc += info.turn[(i + h + 1) % n];
  }
  return out;
}

/** Rotates the ring so that vertex 0 is in the straightest place (no corner region wraps). */
export function rotateToStraight(info: PathInfo, windowPx: number): PathInfo {
  const h = Math.max(1, Math.round(windowPx / 2 / info.spacing));
  const wt = windowTurning(info, h);
  let best = 0, bv = Infinity;
  for (let i = 0; i < info.n; i++) {
    const v = Math.abs(wt[i]);
    if (v < bv) {
      bv = v;
      best = i;
    }
  }
  if (best === 0) return info;
  const pts = info.pts.slice(best).concat(info.pts.slice(0, best));
  return analyzeRaw(pts, info.spacing);
}

/**
 * Sharpest turn (rad, between the straight edges leading in and out) that is still mitred: a 30
 * degree tip. Sharper turns are stroke ends / U-turns whose side edges meet far out (pencil points).
 */
export const MITER_MAX_TURN = (150 * Math.PI) / 180;

export interface Corner {
  /** Peak vertex. */
  i: number;
  /** Region of high curvature [a, b] (a <= i <= b, no wrap). */
  a: number;
  b: number;
  /** Total turning over the region (+ convex). */
  turn: number;
  convex: boolean;
}

/**
 * Finds corners: places where the path turns more than `thresholdRad` within `windowPx`.
 * Call rotateToStraight first so regions don't wrap.
 */
export function findCorners(info: PathInfo, windowPx: number, thresholdRad: number): Corner[] {
  const n = info.n;
  if (n < 6) return [];
  const h = Math.max(1, Math.round(windowPx / 2 / info.spacing));
  const wt = windowTurning(info, h);
  const kMin = (thresholdRad / Math.max(windowPx, info.spacing)) * 0.45;
  const out: Corner[] = [];
  let i = 0;
  while (i < n) {
    if (Math.abs(wt[i]) <= thresholdRad) {
      i++;
      continue;
    }
    const sign = Math.sign(wt[i]);
    let j = i;
    let peak = i, pv = Math.abs(wt[i]);
    while (j + 1 < n && Math.sign(wt[j + 1]) === sign && Math.abs(wt[j + 1]) > thresholdRad) {
      j++;
      if (Math.abs(wt[j]) > pv) {
        pv = Math.abs(wt[j]);
        peak = j;
      }
    }
    // peak vertex: largest single turn near the window peak
    let best = peak, bt = -Infinity;
    for (let k = Math.max(0, peak - h); k <= Math.min(n - 1, peak + h); k++) {
      const v = info.turn[k] * sign;
      if (v > bt) {
        bt = v;
        best = k;
      }
    }
    // region of significant curvature around the peak. The curvature is averaged over a few
    // px of outline (at least 5 vertices): the contour of a distance field carries a sub-pixel
    // ripple (+-4 deg turns with a period of ~10 px) that would end the region early on a
    // rounded offset arc.
    let a = best, b = best;
    const cw = Math.max(2, Math.round(Math.max(h / 4, 5 / info.spacing)));
    const curv = (k: number) => {
      let s = 0;
      for (let d = -cw; d <= cw; d++) s += info.turn[(((k + d) % n) + n) % n];
      return (s * sign) / ((2 * cw + 1) * info.spacing);
    };
    while (a - 1 >= 0 && best - (a - 1) <= h * 2 && curv(a - 1) > kMin) a--;
    while (b + 1 < n && b + 1 - best <= h * 2 && curv(b + 1) > kMin) b++;
    let tot = 0;
    for (let k = a; k <= b; k++) tot += info.turn[k];
    if (Math.abs(tot) > thresholdRad * 0.7 && a > 0 && b < n - 1) {
      const prev = out[out.length - 1];
      if (prev && a <= prev.b) {
        // merge overlapping corners of the same sign (total turning over the union)
        if (prev.convex === tot > 0) {
          prev.b = Math.max(prev.b, b);
          let t2 = 0;
          for (let k = prev.a; k <= prev.b; k++) t2 += info.turn[k];
          prev.turn = t2;
        }
      } else out.push({ i: best, a, b, turn: tot, convex: tot > 0 });
    }
    i = Math.max(j + 1, b + 1);
  }
  return out;
}

/**
 * Replaces convex corner arcs (rounded by the margin offset) with a mitre point: a person cutting
 * around a star tip with a margin cuts two straight lines that meet, not a circular arc.
 * Only the given corners are mitred (the caller decides, e.g. by skill). `limitPx` caps how far
 * the mitre point may lie from the arc ends (very acute tips stay rounded / chamfered).
 *
 * `tipRadiusPx` is the radius the margin offset rounds corners with (about the margin): a mitre
 * restoring such an arc sticks out R (1 / cos(turn / 2) - 1) past it. A mitre that would stick out
 * much further is not restoring a rounded corner: it is the end of a narrow stroke (two corners
 * close together whose side edges meet far out) and would turn it into a pencil point. Such tips
 * are bevelled at the expected distance, or left as they are. Turns sharper than ~150 degrees
 * (U-turns: stroke ends, slanted strip ends) are never mitred. `maxOutPx` caps how far any mitre
 * point may stick out past the rounded corner (the caller scales it with the piece: a big star
 * keeps its sharp tips, the acute end of a narrow strip is bevelled).
 */
export function miterCorners(info: PathInfo, corners: Corner[], limitPx: number, maxArcRadiusPx = Infinity, tipRadiusPx = Infinity, maxOutPx = Infinity, consistent = false): Vec2[] {
  if (!corners.length) return info.pts.slice();
  const out: Vec2[] = [];
  let ci = 0;
  const q = Math.max(2, Math.round(Math.min(limitPx * 0.3, 8 * info.spacing) / info.spacing));
  // consistent mode (scissors v2, other tools): EVERY convex corner arc of the piece gets the same rule, mitre or
  // flat beyond the limit; curved lead-ins use the tangents at the arc ends instead of leaving a round arc
  const qShort = Math.max(2, Math.min(q, 3));
  for (let k = 0; k < info.n; k++) {
    while (ci < corners.length && corners[ci].a < k) ci++;
    const c = corners[ci];
    if (c && k === c.a) {
      ci++;
      // A mitre restores a corner that the margin offset rounded: straight edges running into a
      // circular arc. When the edges leading in are themselves curved (the bowl of an S, a C's
      // terminal at margin 0), their tangents meet far out across the curve in a horn.
      let ok = c.convex && c.turn > 0.3 && c.turn < 2.75 && c.b - c.a >= 1;
      // the margin offset rounds a corner with (about) the margin as radius; a corner region
      // that is much rounder is a curve of the subject itself (the bowl of a letter cut on the
      // line), which the cutter follows
      if (ok && ((c.b - c.a) * info.spacing) / c.turn > maxArcRadiusPx) ok = false;
      let qq = q;
      if (ok) {
        let ta0 = 0, tb0 = 0;
        for (let j = c.a - q + 1; j <= c.a - 1; j++) ta0 += info.turn[((j % info.n) + info.n) % info.n];
        for (let j = c.b + 1; j <= c.b + q - 1; j++) tb0 += info.turn[j % info.n];
        // (absolute, and relative to the turning rate of the corner region: a letter bowl at
        // margin 0 is one long arc, its "corner" turns no faster than the curve leading in)
        const rateC = Math.abs(c.turn) / Math.max(1, c.b - c.a);
        const rateA = Math.max(Math.abs(ta0), Math.abs(tb0)) / Math.max(1, q - 1);
        if (Math.abs(ta0) > 0.2 || Math.abs(tb0) > 0.2 || rateA > 0.35 * rateC) {
          // curved lead-ins: the tangents right at the arc ends (consistent mode), never a long chord
          if (consistent && rateA <= 0.6 * rateC) qq = qShort;
          else ok = false;
        }
      }
      if (ok) {
        const pa = info.pts[c.a], pb = info.pts[c.b];
        const pa0 = P(info, c.a - qq), pb1 = P(info, c.b + qq);
        const da: Vec2 = [pa[0] - pa0[0], pa[1] - pa0[1]];
        const db: Vec2 = [pb1[0] - pb[0], pb1[1] - pb[1]];
        const hit = lineIntersection(pa, da, pb, db);
        const la = Math.hypot(da[0], da[1]), lb = Math.hypot(db[0], db[1]);
        // an arc of turn th between pa and pb has its mitre point chord / (2 cos(th / 2)) from
        // either end; much farther means the region is not an arc
        const th = Math.acos(Math.max(-1, Math.min(1, (da[0] * db[0] + da[1] * db[1]) / Math.max(1e-9, la * lb))));
        const tExp = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / (2 * Math.max(0.2, Math.cos(th / 2)));
        if (hit && hit.t > 0 && hit.u < 0 && hit.t * la < 1.6 * tExp + 2 * info.spacing && -hit.u * lb < 1.6 * tExp + 2 * info.spacing) {
          const ta = hit.t * la, tb = -hit.u * lb;
          const M: Vec2 = [hit.x, hit.y];
          // how far along pa -> M / pb -> M the cut may go before the tip sticks out too far
          let lamCap = 1;
          if (th > MITER_MAX_TURN) lamCap = 0;
          else if (Number.isFinite(tipRadiusPx) || Number.isFinite(maxOutPx)) {
            const bis = unit(da[0] / la - db[0] / lb, da[1] / la - db[1] / lb);
            let E = -Infinity;
            for (let j = c.a; j <= c.b; j++) {
              const p = info.pts[j % info.n];
              E = Math.max(E, p[0] * bis[0] + p[1] * bis[1]);
            }
            const byTip = Number.isFinite(tipRadiusPx) ? 1.3 * tipRadiusPx * (1 / Math.cos(th / 2) - 1) : Infinity;
            const allowed = Math.min(byTip, maxOutPx) + 0.5 * info.spacing;
            const Mb = M[0] * bis[0] + M[1] * bis[1];
            if (Mb - E > allowed) {
              const pab = pa[0] * bis[0] + pa[1] * bis[1], pbb = pb[0] * bis[0] + pb[1] * bis[1];
              const capA = Mb - pab > 1e-9 ? (E + allowed - pab) / (Mb - pab) : 1;
              const capB = Mb - pbb > 1e-9 ? (E + allowed - pbb) / (Mb - pbb) : 1;
              lamCap = Math.max(0, Math.min(capA, capB));
            }
          }
          if (lamCap >= 1 && ta < limitPx && tb < limitPx) {
            out.push(pa, M, pb);
            k = c.b;
            continue;
          }
          // too long a point: two straight cuts plus one across the tip (a chamfer, a bevel), as
          // long as the chamfer stays outside the original rounded corner
          let done = false;
          const l0 = Math.min(0.92, limitPx / Math.max(ta, tb), lamCap);
          const lams = lamCap >= 1 ? [l0, (l0 + 1) / 2 - 0.04] : [l0];
          for (const lam of lams) {
            if (lam <= 0.05) continue;
            const qa: Vec2 = [pa[0] + (M[0] - pa[0]) * lam, pa[1] + (M[1] - pa[1]) * lam];
            const qb: Vec2 = [pb[0] + (M[0] - pb[0]) * lam, pb[1] + (M[1] - pb[1]) * lam];
            const dx = qb[0] - qa[0], dy = qb[1] - qa[1];
            let outside = true;
            for (let j = c.a + 1; j < c.b && outside; j++) {
              const p = info.pts[j % info.n];
              // outward normal of the chamfer is (dy, -dx): every corner point must be inside it
              if ((p[0] - qa[0]) * dy - (p[1] - qa[1]) * dx > 0.05) outside = false;
            }
            if (outside) {
              out.push(pa, qa, qb, pb);
              done = true;
              break;
            }
          }
          if (done) {
            k = c.b;
            continue;
          }
        }
      }
    }
    out.push(info.pts[k]);
  }
  return out;
}

/**
 * Blade strokes: returns boundary vertex indices (unwrapped, increasing, first = b0, last = b0 + n).
 * Corners are always boundaries. Between corners strokes are lenMin..lenMax long but end early
 * when the path has turned more than maxTurn since the stroke start (re-aim).
 */
export function planStrokes(info: PathInfo, cornerIdx: number[], rng: Rng, lenMin: number, lenMax: number, maxTurn: number, maxLen = Infinity): number[] {
  const n = info.n;
  const breaks = cornerIdx.slice().sort((a, b) => a - b);
  let start: number;
  if (breaks.length) start = breaks[0];
  else start = Math.floor(rng.float() * n);
  const anchors = breaks.length ? breaks.map((b) => (b < start ? b + n : b)) : [start];
  anchors.push(start + n);
  const out: number[] = [start];
  for (let ai = 0; ai + 1 < anchors.length; ai++) {
    const a = anchors[ai], b = anchors[ai + 1];
    let cur = a;
    while (cur < b) {
      const target = Math.min(maxLen, rng.range(lenMin, lenMax));
      const s0 = arcAt(info, cur);
      let k = cur;
      let turned = 0;
      while (k + 1 <= b) {
        const len = arcAt(info, k + 1) - s0;
        if (len >= target) break;
        turned += Math.abs(info.turn[(k + 1) % n]);
        k++;
        if (turned > maxTurn && len > target * 0.25) break;
      }
      if (k === cur) k = cur + 1;
      // don't leave a sliver of a stroke before the anchor
      const rest = arcAt(info, b) - arcAt(info, k);
      if (rest < target * 0.4 && arcAt(info, b) - s0 <= maxLen) k = b;
      out.push(k);
      cur = k;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Polyline surgery
// ---------------------------------------------------------------------------

export function polyLength(p: readonly Vec2[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
}

/** Removes `len` of arc length from the end of the polyline (keeps >= 2 points). */
export function trimTail(p: Vec2[], len: number): Vec2[] {
  if (len <= 0 || p.length < 2) return p;
  let acc = 0;
  for (let i = p.length - 1; i > 0; i--) {
    const seg = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (acc + seg >= len) {
      const t = (len - acc) / (seg || 1);
      const q: Vec2 = [p[i][0] + (p[i - 1][0] - p[i][0]) * t, p[i][1] + (p[i - 1][1] - p[i][1]) * t];
      return p.slice(0, i).concat([q]);
    }
    acc += seg;
  }
  return [p[0], p[0]];
}

export function trimHead(p: Vec2[], len: number): Vec2[] {
  return trimTail(p.slice().reverse(), len).reverse();
}

/** Point at arc length `d` from the end of the polyline (going backwards). */
export function pointFromEnd(p: readonly Vec2[], d: number): Vec2 {
  let acc = 0;
  for (let i = p.length - 1; i > 0; i--) {
    const seg = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (acc + seg >= d) {
      const t = (d - acc) / (seg || 1);
      return [p[i][0] + (p[i - 1][0] - p[i][0]) * t, p[i][1] + (p[i - 1][1] - p[i][1]) * t];
    }
    acc += seg;
  }
  return p[0];
}

/** Unit direction of the polyline end (over the last `d` of arc length). */
export function endDir(p: readonly Vec2[], d: number): Vec2 {
  const a = pointFromEnd(p, d), b = p[p.length - 1];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

export function startDir(p: readonly Vec2[], d: number): Vec2 {
  const r = p.slice().reverse();
  const e = endDir(r, d);
  return [-e[0], -e[1]];
}

export function unit(x: number, y: number): Vec2 {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

export type Slit = { points: Vec2[]; widthPx: number };
export type { Ring };
