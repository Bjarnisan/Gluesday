/**
 * How the blades of patterned scissors are set in again (CUT-238; pieces from drawV 11 on). One looks for the last tooth that is cut and
 * lays the blades into it, a little off: so where two snips meet stands one tooth that is a little too narrow, too wide or skew, and never
 * a splinter, a lone spike or half a tooth. That tooth stands between the last notch of the one snip and the first of the next; where both
 * cuts go through it, the paper is what neither has taken. Round a corner the hand turns the blades until the corner comes out whole.
 * Where the two ends of the whole cut meet, nothing can be chosen, and the tooth there is as wide as the room that is left.
 * Lengths are mask px, positions on the pattern are periods. strokes.ts asks for the edge between the snips, snipJoins.ts for the hand.
 */
import type { Vec2 } from '../model/types';

/** The pattern of a blade as this file needs it. */
export interface Seating {
  periodPx: number;
  /** The last notch of the pattern at or before x (periods). */
  notch: (x: number) => number;
  /** The first one after x. */
  nextNotch: (x: number) => number;
  /** Where on the pattern snip j begins, given where the last one ended (null: the first). Round a corner `look` says how whole it comes out. */
  phase: (j: number, ended: number | null, corner: boolean, look: (phase: number) => number) => number;
}

/** A snip before its pattern: its line, whether a corner is at its start, how much of the pattern's height it has. */
export interface Snip { line: Vec2[]; corner: boolean; ampK: number }

type Profile = (j: number, u: number, len: number) => number;

/** The tooth at a join is no narrower than this, and less than one wider (periods). */
const NARROWEST = 0.45;
/** Round a corner: how whole is whole enough (`wholeness`, in periods). A right angle between two flanks is .28. */
export const WHOLE = 0.25;

interface Laid { at: (u: number) => Vec2; len: number }

/** The line of a snip, gone on straight at both ends. */
function lay(line: readonly Vec2[], reach: number): Laid {
  const n = line.length, s = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  const len = s[n - 1];
  const dir = (a: Vec2, b: Vec2): Vec2 => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  let head = 1, tail = n - 2;
  while (head < n - 1 && s[head] < reach) head++;
  while (tail > 0 && len - s[tail] < reach) tail--;
  const d0 = dir(line[0], line[head]), d1 = dir(line[tail], line[n - 1]);
  return {
    len,
    at(u) {
      if (u <= 0) return [line[0][0] + d0[0] * u, line[0][1] + d0[1] * u];
      if (u >= len) return [line[n - 1][0] + d1[0] * (u - len), line[n - 1][1] + d1[1] * (u - len)];
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= u) lo = m; else hi = m; }
      const t = (u - s[lo]) / Math.max(1e-9, s[hi] - s[lo]);
      return [line[lo][0] + (line[hi][0] - line[lo][0]) * t, line[lo][1] + (line[hi][1] - line[lo][1]) * t];
    },
  };
}

/** Where two lines of points cross: the crossing, and the index before it on each. */
function crossings(a: readonly Vec2[], b: readonly Vec2[]): { i: number; k: number; q: Vec2 }[] {
  const out: { i: number; k: number; q: Vec2 }[] = [];
  for (let i = 0; i + 1 < a.length; i++) {
    const [ax, ay] = a[i], dx = a[i + 1][0] - ax, dy = a[i + 1][1] - ay;
    for (let k = 0; k + 1 < b.length; k++) {
      const ex = b[k + 1][0] - b[k][0], ey = b[k + 1][1] - b[k][1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const cx = b[k][0] - ax, cy = b[k][1] - ay, t = (cx * ey - cy * ex) / den, v = (cx * dy - cy * dx) / den;
      if (t >= 0 && t <= 1 && v >= 0 && v <= 1) out.push({ i, k, q: [ax + dx * t, ay + dy * t] });
    }
  }
  return out;
}

/** The shortest way across the edge between points that lie `arm` before and after a spot near `mid` along it: small at a splinter or a hair of a gap. */
function wholeness(edge: readonly Vec2[], mid: number, arm: number): number {
  let least = Infinity;
  const walk = (from: number, way: 1 | -1): Vec2 => {
    let left = arm, i = from;
    while (i + way >= 0 && i + way < edge.length) {
      const d = Math.hypot(edge[i + way][0] - edge[i][0], edge[i + way][1] - edge[i][1]);
      if (d >= left) return [edge[i][0] + ((edge[i + way][0] - edge[i][0]) * left) / d, edge[i][1] + ((edge[i + way][1] - edge[i][1]) * left) / d];
      left -= d;
      i += way;
    }
    return edge[i];
  };
  for (let i = Math.max(1, mid - 8); i <= Math.min(edge.length - 2, mid + 8); i++) {
    const p = walk(i, -1), q = walk(i, 1);
    least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  return least;
}

/** The ends of the snips (the last is the first, once round) without those that leave a snip shorter than `least`; a corner stays. */
export function longEnough(ends: readonly number[], least: number, arc: (k: number) => number, corner: (k: number) => boolean): number[] {
  const out = [ends[0]], last = ends[ends.length - 1];
  for (let i = 1; i < ends.length - 1; i++) {
    const k = ends[i], back = arc(k) - arc(out[out.length - 1]);
    if (corner(k)) {
      if (back < least && out.length > 1 && !corner(out[out.length - 1])) out.pop();
      out.push(k);
    } else if (back >= least) out.push(k);
  }
  if (out.length > 2 && arc(last) - arc(out[out.length - 1]) < least && !corner(out[out.length - 1])) out.pop();
  out.push(last);
  return out;
}

/** The edge of every snip with its pattern, cut so that each ends where the next begins. */
export function seatSnips(snips: readonly Snip[], profile: Profile, seat: Seating, stepPx: number): Vec2[][] {
  const n = snips.length, P = seat.periodPx, laid = snips.map((s) => lay(s.line, 0.5 * P));
  const phase: number[] = [];
  const edge = (j: number, from: number, to: number, step = stepPx): Vec2[] => {
    const { at, len } = laid[j], out: Vec2[] = [], many = Math.max(1, Math.ceil((to - from) / step)), h = 0.12 * P;
    for (let i = 0; i <= many; i++) {
      const u = from + ((to - from) * i) / many, p = at(u), a = at(u - h), b = at(u + h), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = profile(j, u, len) * snips[j].ampK;
      out.push([p[0] + ((b[1] - a[1]) / d) * off, p[1] - ((b[0] - a[0]) / d) * off]);
    }
    return out;
  };
  const tail: number[] = new Array(n), head: number[] = new Array(n), between: Vec2[][] = new Array(n);
  const coarse = P / 28;

  /** The corner between snip a and snip b: where both cuts meet best, and how whole the paper is there. */
  const round = (a: number, b: number): { whole: number; ua: number; ub: number; q?: Vec2 } => {
    const reach = 0.95 * P, ra = Math.min(reach, 0.5 * laid[a].len), rb = Math.min(reach, 0.5 * laid[b].len);
    const A = edge(a, laid[a].len - ra, laid[a].len + 0.8 * P, coarse), B = edge(b, -0.8 * P, rb, coarse);
    let best: { whole: number; ua: number; ub: number; q?: Vec2 } = { whole: -1, ua: laid[a].len, ub: 0 };
    for (const c of crossings(A, B)) {
      const joined = [...A.slice(0, c.i + 1), c.q, ...B.slice(c.k + 1)], whole = wholeness(joined, c.i + 1, 0.2 * P);
      if (whole > best.whole) best = { whole, q: c.q, ua: laid[a].len - ra + (c.i * (ra + 0.8 * P)) / (A.length - 1), ub: -0.8 * P + ((c.k + 1) * (rb + 0.8 * P)) / (B.length - 1) };
    }
    return best;
  };

  for (let j = 0; j < n; j++) {
    const jp = (j - 1 + n) % n;
    phase[j] = seat.phase(j, j ? phase[j - 1] + laid[j - 1].len / P : null, snips[j].corner && j > 0, (x) => ((phase[j] = x), round(jp, j).whole / P));
  }
  for (let j = 0; j < n; j++) {
    between[j] = [];
    if (!snips[j].corner) continue;
    const a = (j - 1 + n) % n, r = round(a, j);
    tail[a] = r.ua;
    head[j] = r.ub;
    if (r.q) between[j] = [r.q];
  }
  for (let j = 0; j < n; j++) {
    if (snips[j].corner) continue;
    const a = (j - 1 + n) % n;
    // the last notch of the one, the first of the next, and the tooth between them
    const ends = phase[a] + laid[a].len / P;
    let va = seat.notch(ends), vb = seat.nextNotch(phase[j]);
    const room = (): number => ends - va + vb - phase[j];
    if (room() < NARROWEST) va = seat.notch(va - 1e-6);
    else if (room() >= 1 + NARROWEST) {
      // (a whole tooth fits in besides: the hand cuts on for one more)
      if (ends - va > vb - phase[j]) va = seat.nextNotch(va + 1e-6);
      else vb = seat.notch(vb - 1e-6);
    }
    // (not back into the corner at the other end of a short side)
    if (snips[a].corner && (va - phase[a]) * P < head[a]) va = seat.nextNotch(va + 1e-6);
    if (snips[(j + 1) % n].corner && (vb - phase[j]) * P > tail[j]) vb = seat.notch(vb - 1e-6);
    const ua = (va - phase[a]) * P, ub = (vb - phase[j]) * P;
    const A = edge(a, ua, ua + 0.8 * P), B = edge(j, ub - 0.8 * P, ub);
    tail[a] = ua;
    head[j] = ub;
    // a tooth is looked at whole, with a little of the edge on either side of it
    const before = edge(a, ua - 0.3 * P, ua).slice(0, -1), after = edge(j, ub, ub + 0.3 * P).slice(1);
    const least = (tooth: readonly Vec2[]): number => {
      const all = [...before, A[0], ...tooth, B[B.length - 1], ...after];
      let w = Infinity;
      for (let i = before.length; i < all.length - after.length; i += 8) w = Math.min(w, wholeness(all, i, 0.2 * P));
      return w / P;
    };
    let best: Vec2[] | null = null, whole = WHOLE * 0.88;
    const offer = (tooth: Vec2[]): void => {
      const w = least(tooth);
      if (w > whole) (whole = w), (best = tooth);
    };
    for (const met of crossings(A, B)) offer([...A.slice(1, met.i + 1), met.q, ...B.slice(met.k + 1, -1)]);
    if (best) {
      between[j] = best;
      continue;
    }
    // they do not meet: from tip to tip if that is about level, else the tooth stands skew on the line from notch to notch
    const v0 = A[0], v1 = B[B.length - 1], dx = v1[0] - v0[0], dy = v1[1] - v0[1], d = Math.hypot(dx, dy) || 1, nx = dy / d, ny = -dx / d;
    const tip = (e: readonly Vec2[]): number => e.reduce((m, q, i) => ((q[0] - v0[0]) * nx + (q[1] - v0[1]) * ny > (e[m][0] - v0[0]) * nx + (e[m][1] - v0[1]) * ny ? i : m), 0);
    const ta = tip(A), tb = tip(B), ax = B[tb][0] - A[ta][0], ay = B[tb][1] - A[ta][1], along = (ax * dx + ay * dy) / d, across = Math.abs(ax * nx + ay * ny);
    if (along > 0 && across < 0.4 * along) {
      offer([...A.slice(1, ta + 1), ...B.slice(tb, -1)]);
      if (best) {
        between[j] = best;
        continue;
      }
    }
    const steps = Math.max(8, Math.ceil(d / stepPx)), low = profile(a, ua, laid[a].len), high = snips[a].ampK * Math.min(1, d / P);
    for (let i = 1; i < steps; i++) {
      const t = i / steps, h = (profile(a, ua + t * P, laid[a].len) - low) * high;
      between[j].push([v0[0] + dx * t + nx * h, v0[1] + dy * t + ny * h]);
    }
  }
  return snips.map((_, j) => {
    const body = tail[j] > head[j] ? edge(j, head[j], tail[j]) : [];
    return [...between[j], ...body];
  });
}
