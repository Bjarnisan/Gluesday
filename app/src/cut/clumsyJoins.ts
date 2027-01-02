/**
 * Where two snips of a clumsy hand meet (pieces made from now on, drawV 12; up to Kindergarten, above it cut/steered.ts). Owner, 1 Jan: some of the jagged shapes "you would have to
 * try on purpose" to cut. cut/handSnips.ts lifted a whole snip off the line, with a square step at either end, and let others begin a hair beside the last one's end: the edge was a
 * saw, here and there with a tab on it. Scissors cut from where they are to where they go and never jump sideways. So each mark here is a movement:
 *
 *   past     the blades close once more the way they were going before the hand turns the sheet: a blunt corner that stands out a little further on
 *   sliver   the hand runs out of the line into the waste, notices, and cuts back in from there: a thin wedge of waste stays, rising slowly to where the
 *            new cut comes in across it, aslant. The other way round where a cut is begun in the waste and nears the line slowly
 *   nick     the blades head into the paper, are backed out and set on again further out: a shallow dent, and the cut they made goes on into the paper as a slit
 *
 * Everywhere else one snip begins where the last one ended, and the edge only turns there. What the first hand (cut/snips.ts) left as a step is laid aslant as well
 * (noSteps), unless the drawing has a step there.
 */
import type { Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import type { Rng } from '../util/random';
import type { Slit } from './path';

/** One straight snip: from `a` to `b` (px), and whether it begins or ends at a corner of what was drawn. */
export interface Snip { a: Vec2; b: Vec2; cornerA: boolean; cornerB: boolean }

/** At Daycare and at Kindergarten: how often (per meeting of two snips) each happens... */
const PAST_P = [0.12, 0.1], SLIVER_P = [0.15, 0.12], NICK_P = [0.1, 0.08];
/** ... and how far: the cut that runs on, how high the wedge gets, how deep the dent and how long the slit (mm). */
const PAST_MM = [[1.5, 4.5], [1.2, 3.5]], SLIVER_MM = [[0.8, 2], [0.6, 1.5]], NICK_MM = [[0.4, 1.1], [0.3, 0.8]], SLIT_MM = [[1, 4], [0.8, 3]];
/** A new cut comes in across the waste at this angle to the line (degrees): blades are set on aslant, never square to where they are to go. */
const COMES_IN = [22, 42] as const;
/** Snips shorter than this have no mark at their ends, and two marks are this far apart (mm). */
const SHORT_MM = 4, APART_MM = 14;

const DEG = Math.PI / 180;
const way = (a: Vec2, b: Vec2): Vec2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const along = (p: Vec2, d: Vec2, t: number): Vec2 => [p[0] + d[0] * t, p[1] + d[1] * t];

/** Where the lines of two snips cross, if that is near to where they meet; else half way between their ends. */
function meeting(s: Snip, t: Snip, near: number): Vec2 {
  const d = way(s.a, s.b), e = way(t.a, t.b), mid: Vec2 = [(s.b[0] + t.a[0]) / 2, (s.b[1] + t.a[1]) / 2], det = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(det) < 0.05) return mid;
  const u = ((t.a[0] - s.b[0]) * e[1] - (t.a[1] - s.b[1]) * e[0]) / det, p = along(s.b, d, u);
  return Math.hypot(p[0] - mid[0], p[1] - mid[1]) < near ? p : mid;
}

/**
 * The edge that these snips leave, one after another round the piece. `slits`: gets the cuts that went on into the paper. `level`: 0 Daycare .. 1 Kindergarten.
 * (The paper lies so that a turn to the left of [dy, -dx] is out of it, for an outline and a hole alike.)
 */
export function joinSnips(snips: readonly Snip[], o: { mm: number; level: number; rng: Rng; slits?: Slit[] }): Ring {
  const { mm, rng } = o, n = snips.length, t = Math.min(1, Math.max(0, o.level)), by = ([a, b]: readonly number[]): number => a + (b - a) * t;
  const size = ([a, b]: readonly (readonly number[])[]): number => { const lo = a[0] + (b[0] - a[0]) * t, hi = a[1] + (b[1] - a[1]) * t; return rng.range(lo, hi) * mm; };
  const at = snips.map((s, i) => meeting(s, snips[(i + 1) % n], 2.5 * mm)), out: Ring = [];
  let since = Infinity;
  for (let i = 0; i < n; i++) {
    const V = at[i], from = at[(i + n - 1) % n], to = at[(i + 1) % n], dIn = way(from, V), dOut = way(V, to), long = Math.min(Math.hypot(V[0] - from[0], V[1] - from[1]), Math.hypot(to[0] - V[0], to[1] - V[1]));
    since += Math.hypot(V[0] - from[0], V[1] - from[1]);
    // (drawn whatever comes of them: a mark that finds no room leaves the others where they are)
    const roll = rng.float(), past = size(PAST_MM), high = size(SLIVER_MM), deep = size(NICK_MM), slit = size(SLIT_MM), aslant = rng.range(...COMES_IN) * DEG, back = rng.chance(0.3), goesOn = rng.chance(0.6);
    const corner = snips[i].cornerB || snips[(i + 1) % n].cornerA;
    if (corner || long < SHORT_MM * mm || since < APART_MM * mm) { out.push(V); continue; }
    /** Out of the paper, half way between the two snips. */
    const nx = dIn[1] + dOut[1], ny = -dIn[0] - dOut[0], l = Math.hypot(nx, ny) || 1, N: Vec2 = [nx / l, ny / l], turn = dIn[0] * dOut[1] - dIn[1] * dOut[0];
    const pPast = by(PAST_P), pSliver = pPast + by(SLIVER_P), pNick = pSliver + by(NICK_P);
    if (roll < pPast) {
      // (out of a hollow the blades would run on into the paper: that is a slit)
      if (turn > 0.06) out.push(along(V, dIn, Math.min(past, 0.3 * long)));
      else { out.push(V); if (turn < -0.06) o.slits?.push(cutOn(V, dIn, Math.min(slit, 0.5 * long), mm, rng)); }
      since = 0;
    } else if (roll < pSliver) {
      // (where the edge bends, out of the paper is not square to the next snip: what it leans by comes on top, or the cut came in too steeply)
      const h = Math.min(high, 0.14 * long), d = back ? dIn : dOut, lean = (N[0] * d[0] + N[1] * d[1]) * (back ? -1 : 1), run = h * (1 / Math.tan(aslant) + Math.max(0, lean)), P = along(V, N, h);
      if (back) out.push(along(V, dIn, -run), P);
      else out.push(P, along(V, dOut, run));
      since = 0;
    } else if (roll < pNick) {
      const g = Math.min(deep, 0.12 * long), P = along(V, N, -g), d = way(from, P), e = way(P, to);
      out.push(P);
      if (goesOn && d[0] * e[1] - d[1] * e[0] < -0.03) o.slits?.push(cutOn(P, d, Math.min(slit, 0.5 * long), mm, rng));
      since = 0;
    } else out.push(V);
  }
  return out;
}

/** A piece of the edge of this length (mm) that turns by this much (radians) one way and back the other is a step; turns past the last are a barb, a sliver that hangs on. */
const STEP_MM = [0.35, 4], STEP_TURN = 0.8, BARB_TURN = 2.2;
/** A corner of the drawing is looked for this far from where the hand cut it (mm). */
const DRAWN_MM = 4;

/** Where an intended line has its corners: x, y (px) and the turn there, in threes. */
export function cornersOf(rings: readonly Ring[], mm: number): number[] {
  const out: number[] = [], reach = 1.2 * mm;
  for (const r of rings) {
    const n = r.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const b = r[i];
      // (a ring smaller than that is walked round once, and no more)
      let back = 1, on = 1;
      while (back < n && Math.hypot(r[(i + n - back) % n][0] - b[0], r[(i + n - back) % n][1] - b[1]) < reach) back++;
      while (on < n && Math.hypot(r[(i + on) % n][0] - b[0], r[(i + on) % n][1] - b[1]) < reach) on++;
      const turn = turnAt(r[(i + n - back) % n], b, r[(i + on) % n]);
      if (Math.abs(turn) > 0.7) out.push(b[0], b[1], turn);
    }
  }
  return out;
}

function turnAt(a: Vec2, b: Vec2, c: Vec2): number {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
}

/** The edge with no square step in it but those that were drawn (`drawn`: cornersOf the intended line, asked for only when there is a step). */
export function noSteps(ring: Ring, o: { mm: number; rng: Rng; drawn: () => readonly number[] }): Ring {
  const { mm, rng } = o, pts = ring.slice();
  const corner = (p: Vec2, way: number): boolean => {
    const c = o.drawn();
    for (let i = 0; i < c.length; i += 3) if (c[i + 2] * way > 0 && Math.hypot(c[i] - p[0], c[i + 1] - p[1]) < DRAWN_MM * mm) return true;
    return false;
  };
  for (let i = 0; i < pts.length && pts.length > 4; i++) {
    const n = pts.length, a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n], h = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (h < STEP_MM[0] * mm || h > STEP_MM[1] * mm) continue;
    const s = turnAt(a, b, c), t = turnAt(b, c, d);
    if (s * t >= 0 || Math.min(Math.abs(s), Math.abs(t)) < STEP_TURN || Math.max(Math.abs(s), Math.abs(t)) > BARB_TURN) continue;
    if (corner(b, s) && corner(c, t)) continue;
    // the end that lies further in slides along its own snip, away from the step: a wedge of waste stays, or a cut that began in the waste comes in
    const first = s < 0, from = first ? b : c, to = first ? a : d, turn = Math.abs(first ? s : t), high = h * Math.sin(turn), room = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const more = high / Math.tan(rng.range(...COMES_IN) * DEG) - h * Math.cos(turn), at = along(from, way(from, to), Math.min(Math.max(0, more), 0.7 * room));
    pts[first ? i : (i + 1) % n] = at;
  }
  return pts;
}

/** The blades went on into the paper, a hair to one side. */
export function cutOn(from: Vec2, d: Vec2, long: number, mm: number, rng: Rng): Slit {
  const bend = rng.range(-0.06, 0.06);
  return { points: [0, 0.5, 1].map((t): Vec2 => [from[0] + d[0] * long * t - d[1] * bend * long * t * t, from[1] + d[1] * long * t + d[0] * bend * long * t * t]), widthPx: rng.range(0.1, 0.16) * mm };
}
