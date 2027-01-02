/**
 * How a steady hand cuts a curve (CUT-235; pieces made from now on, drawV 7): it turns the paper while the blades close, so the cut
 * follows the curve in long arcs. Now and then a snip runs straight or the hand takes a new grip, and there the arc has a flat or a
 * lump: few, of very uneven length. Measured on some twenty circles in real photos: some 6 to 12 soft corners in a turn, the parts
 * between them bent three quarters as much as the arc. cut/handSnips.ts, for older pieces, made every snip straight: a circle was a polygon.
 *
 * Straight sides are cut as before. A mark of a new grip is rare and has no square step: the first cut runs out of the line to a
 * point, or the second one bites in. From Kindergarten (ladder .25, which keeps handSnips.ts as it is) the steering comes in up to
 * Weekend crafter (.5). God-like is left as it is.
 */
import { rdp, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { at, LONG_MM, TOL_MM, type SnipStraightOptions } from './handSnips';

/** Below and at this ladder value the hand does not steer (Daycare, Kindergarten); from STEADY on it does so all the way. */
export const STEER_FROM = 0.25;
/** Scissors in a hand that does not: pieces from drawV 12 have other marks where its snips meet (cut/clumsyJoins.ts). */
export const snipsClumsily = (cut: { tool: string; skill: number }): boolean => cut.tool === 'scissors' && cut.skill <= STEER_FROM;
const STEADY = 0.5;
/** At Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like: how often a snip on a curve runs flat... */
const FLAT_P = [0.5, 0.5, 0.5, 0.17, 0];
/** ... how much of the curve such a snip still follows (0 = a straight line), at least; up to 0.3 more... */
const FLAT_BEND = [0.1, 0.1, 0.12, 0.45, 1];
/** ... and how far it may stand off the curve (mm). */
const FLAT_MM = [1.3, 1, 0.6, 0.2, 0];
/** Close to a photo a flat stands off this share of it, and all else that is off lies outside the line: beside the subject, not in it. */
const CLOSE_FLAT = 0.2;
/** Any other snip follows the curve, a little less or more than it asks: by how much (share). */
const BEND_OFF = [0.2, 0.2, 0.15, 0.05, 0];
/** How far the line is off at the end of a snip (mm, one standard deviation): the lumps. */
const OFF_MM = [0.3, 0.3, 0.2, 0.07, 0];
/** Marks of a new grip: chance at the end of a snip, height (mm), and the least cut line there is to one mark (mm). */
const MARK_P = [0.14, 0.12, 0.06, 0.02, 0];
const MARK_MM = [1.2, 1, 0.4, 0.2, 0];
const MARK_GAP_MM = [35, 35, 70, 140, 1e9];
/** From here up a side between two corners shorter than this (mm) has no mark in its middle. */
const CALM_FROM = 0.375, SHORT_SIDE_MM = 60;
/** Point spacing while working, and what the finished line may differ from it (mm). */
const STEP_MM = 0.4, KEEP_MM = 0.015;
/** The pixel steps and tiny facets of the line that comes in are evened out over this length (mm). */
const EVEN_MM = 1.7;
/** A side between two corners that leaves its chord by less than this share of the tolerance is a straight one, wobble and all. */
const STRAIGHT = 0.65;
/** Turns below this (tangent of 0.35 rad) need no looking at in the search for corners. */
const BLUNT = 0.365;

const DEG = Math.PI / 180;
const ease = (t: number): number => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, x: number): number => ease(Math.min(1, Math.max(0, (x - a) / (b - a))));

/**
 * Smoothing over `sigma` steps done twice and the loss given back (2G - GG), so that a small circle does not shrink; the two passes
 * joined in one kernel. Its middle is at [2r], and `line` needs 2r points on either side of what is asked for.
 */
let usual: { sigma: number; w: Float64Array } | null = null; // (nearly every side takes the same one)
function kernel(sigma: number): Float64Array {
  if (usual?.sigma === sigma) return usual.w;
  const r = Math.max(1, Math.ceil(3 * sigma)), g = new Float64Array(2 * r + 1), out = new Float64Array(4 * r + 1);
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += g[k + r] = Math.exp(-(k * k) / (2 * sigma * sigma));
  for (let k = 0; k <= 2 * r; k++) g[k] /= sum;
  for (let i = 0; i <= 2 * r; i++) {
    out[i + r] += 2 * g[i];
    for (let k = 0; k <= 2 * r; k++) out[i + k] -= g[i] * g[k];
  }
  if (sigma === EVEN_MM / STEP_MM) usual = { sigma, w: out };
  return out;
}

/** The line between corners without its pixel steps. */
function evened(pts: Ring, sharp: Uint8Array, mm: number): Ring {
  const n = pts.length, most = EVEN_MM / STEP_MM, out = pts.slice();
  /** Points i+1 .. i+m-1 anew, from the line of which `get` gives point k of the side in x and y. */
  const side = (i: number, from: number, to: number, w: Float64Array, get: (k: number, xy: Float64Array, at: number) => void): void => {
    const r = (w.length - 1) / 2, xy = new Float64Array(2 * (to - from + 2 * r));
    for (let k = from - r, q = 0; k < to + r; k++, q += 2) get(k, xy, q);
    for (let k = from; k < to; k++) {
      let x = 0, y = 0;
      for (let q = 0, z = 2 * (k - from); q < w.length; q++, z += 2) {
        x += xy[z] * w[q];
        y += xy[z + 1] * w[q];
      }
      out[(i + k) % n] = [x, y];
    }
  };
  const first = sharp.indexOf(1);
  if (first < 0) {
    side(0, 0, n, kernel(Math.min(most, n / 16)), (k, xy, q) => {
      const p = pts[(k + n) % n];
      xy[q] = p[0];
      xy[q + 1] = p[1];
    });
    return out;
  }
  for (let i = first; i < first + n; ) {
    let j = i + 1;
    while (j < first + n && !sharp[j % n]) j++;
    const m = j - i, a = pts[i % n], b = pts[j % n];
    // (the side goes on past its corners, turned round them, so that the corners stay where they are)
    if (m >= 6) side(i, 1, m, kernel(Math.min(most, m / 8)), (k, xy, q) => {
      const c = k < 0 ? a : k > m ? b : null, p = pts[(i + (k < 0 ? -k : k > m ? 2 * m - k : k)) % n];
      xy[q] = c ? 2 * c[0] - p[0] : p[0];
      xy[q + 1] = c ? 2 * c[1] - p[1] : p[1];
    });
    i = j;
  }
  return out;
}

/** The ring as a hand cuts it that steers. Only above STEER_FROM. */
export function steeredSnips(ring: Ring, o: SnipStraightOptions): Ring {
  const mm = o.pxPerMm, close = o.close ? 0.6 : 1, tol = at(TOL_MM, o.ladder) * close * mm;
  if (!(tol > 0) || ring.length < 8) return ring;
  const raw = resample(ring, STEP_MM * mm, true, 25), n = raw.length;
  if (n < 16) return ring;
  const hole = signedArea(raw) < 0, steer = ramp(STEER_FROM, STEADY, o.ladder);
  // two streams: the first is the one handSnips.ts uses, so that a straight side keeps its snips
  const rng = new Rng(hashSeed(o.seed, 'straight-snips')), own = new Rng(hashSeed(o.seed, 'steered'));

  // where the line turns sharply a snip ends: corners and points are kept
  const w = 3, sharp = new Uint8Array(n);
  const turnAt = (i: number, w: number): number => {
    const a = raw[(i - w + n) % n], b = raw[i], c = raw[(i + w) % n];
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    const cross = Math.abs(ux * vy - uy * vx), dot = ux * vx + uy * vy;
    return cross < BLUNT * dot ? 0 : Math.atan2(cross, dot);
  };
  const turns = Array.from({ length: n }, (_, i) => turnAt(i, w));
  // (or the whole of a blunter turn is in one point: a corner cut off at a slant is two of those)
  const stands = (i: number): boolean => turns[i] > 0.75 || (turns[i] > 0.45 && turnAt(i, 1) > 0.8 * turns[i]);
  for (let i = 0; i < n; i++) if (turns[i] >= turns[(i + 1) % n] && turns[i] > turns[(i + n - 1) % n] && stands(i)) sharp[i] = 1;
  const pts = evened(raw, sharp, mm);
  let start = sharp.indexOf(1);
  const corners = start >= 0;
  if (!corners) start = Math.floor(rng.float() * n);
  const P = (i: number): Vec2 => pts[(start + i) % n];
  const isSharp = (i: number): boolean => !!sharp[(start + i) % n];

  // length, turning and the direction away from the paper, along the line from `start`
  const arc = new Float64Array(n + 1), bend = new Float64Array(n + 1), out1: Vec2[] = [];
  let was = 0;
  for (let i = 0; i <= n; i++) {
    const a = P(i), b = P(i + 1), c = P(i + n - 1), dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (i > 0) {
      arc[i] = arc[i - 1] + Math.hypot(a[0] - c[0], a[1] - c[1]);
      let t = dir - was;
      t -= 2 * Math.PI * Math.round(t / (2 * Math.PI));
      bend[i] = bend[i - 1] + (isSharp(i) ? 0 : t);
    }
    was = dir;
    const tx = b[0] - c[0], ty = b[1] - c[1], l = Math.hypot(tx, ty) || 1;
    out1.push([ty / l, -tx / l]);
  }
  const around = arc[n], longest = Math.min(at(LONG_MM, o.ladder) * mm, Math.max(2 * mm, around / 5));
  const across = Math.sqrt((4 * Math.abs(signedArea(pts))) / Math.PI);
  const side = new Float64Array(n + 1).fill(around), ends: number[] = [];
  if (corners) {
    for (let i = 0; i < n; ) {
      let j = i + 1;
      while (j < n && !isSharp(j)) j++;
      side.fill(arc[j] - arc[i], i, j);
      ends.push(j);
      i = j;
    }
  }
  /** How far the line between i and j lies from its chord. */
  const off = (i: number, j: number): number => {
    const a = P(i), b = P(j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    let worst = 0;
    for (let k = i + 1; k < j; k++) worst = Math.max(worst, Math.abs((P(k)[0] - a[0]) * dy - (P(k)[1] - a[1]) * dx) / L);
    return worst;
  };

  const straight = new Uint8Array(n);
  for (let q = 0, i = 0; q < ends.length; i = ends[q++]) {
    // (a round edge with one corner in it ends where it began: its chord is nothing, and it is not straight)
    const a = P(i), b = P(ends[q]);
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.9 * (arc[ends[q]] - arc[i]) && off(i, ends[q]) < STRAIGHT * tol) straight.fill(1, i, ends[q]);
  }

  // ---- the snips: where each ends, how much of the curve it follows, how far its chord is moved to straddle the line
  interface Snip { i: number; j: number; follow: number; curvy: number; lift: number }
  const snips: Snip[] = [];
  for (let i = 0; i < n; ) {
    const most = longest * rng.range(0.65, 1.25), may = tol * rng.range(0.6, 1.4);
    const flat = own.chance(at(FLAT_P, o.ladder)), turn = (flat ? own.range(20, 40) : own.range(22, 75)) * DEG;
    const wish = flat ? at(FLAT_BEND, o.ladder) + own.range(0, 0.3) : 1 + at(BEND_OFF, o.ladder) * own.range(-1.2, 0.8);
    let j = i + 1;
    while (j < n && !isSharp(j)) {
      const len = arc[j + 1] - arc[i];
      if (len > most) break;
      if (len > 1.6 * mm && ((steer > 0 && Math.abs(bend[j + 1] - bend[i]) > turn) || (steer < 1 && off(i, j + 1) * (1 - steer) > may))) break;
      j++;
    }
    // (no sliver of a snip before the end of the round or a corner)
    if (steer > 0 && j < n && !isSharp(j)) {
      let e = j;
      while (e < n && !isSharp(e)) e++;
      if (arc[e] - arc[j] < 0.35 * (arc[j] - arc[i])) j = e;
    }
    const a = P(i), b = P(j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    let mean = 0, sag = 0;
    for (let k = i + 1; k < j; k++) {
      const d = ((P(k)[0] - a[0]) * dy - (P(k)[1] - a[1]) * dx) / L;
      mean += d;
      if (Math.abs(d) > sag) sag = Math.abs(d);
    }
    mean = j - i > 1 ? mean / (j - i - 1) : 0;
    const curvy = straight[i] ? 0 : steer * ramp(5 * DEG, 16 * DEG, Math.abs(bend[j] - bend[i]));
    const least = 1 - (at(FLAT_MM, o.ladder) * (o.close ? CLOSE_FLAT : 1) * mm) / Math.max(1e-6, sag);
    const follow = curvy * Math.max(wish, least);
    snips.push({ i, j, follow, curvy, lift: 0.7 * mean * (1 - follow) });
    i = j;
  }

  // ---- how far off the line each snip begins (the last one's end): one place for both, so no step comes of it
  const m = snips.length;
  const offMm = Math.min(at(OFF_MM, o.ladder) * close * mm, 0.02 * across);
  const begins = snips.map((s, q): Vec2 => {
    const g = Math.max(-2, Math.min(2, own.gauss())), e = (o.close ? 0.7 * Math.abs(g) : g) * offMm;
    if (isSharp(s.i)) return [0, 0];
    const before = snips[(q + m - 1) % m], d = 0.5 * (s.lift + before.lift) + e * Math.min(1, 0.4 + 0.6 * Math.max(s.curvy, before.curvy));
    return [out1[s.i][0] * d, out1[s.i][1] * d];
  });
  // ---- the marks of a new grip: +h the first cut ran out past the line, -h the second one bit in
  const marks = new Float64Array(m);
  let left = Math.max(1, Math.round(around / (at(MARK_GAP_MM, o.ladder) * mm))), last = -9;
  const tall = Math.min(at(MARK_MM, o.ladder) * close * mm, 0.05 * across);
  for (let q = 0; q < m; q++) {
    const s = snips[q], hit = own.chance(at(MARK_P, o.ladder)), size = own.range(0.55, 1), out = own.chance(0.6) || !!o.close;
    if (!hit || left <= 0 || q - last < 3 || isSharp(s.j) || arc[s.j] - arc[s.i] < 3 * mm) continue;
    if (o.ladder >= CALM_FROM && side[s.i] < SHORT_SIDE_MM * mm) continue;
    marks[q] = tall * size * (out ? 1 : -0.7);
    left--;
    last = q;
  }

  // ---- the line
  const out: Ring = [];
  for (let q = 0; q < m; q++) {
    const s = snips[q], a = P(s.i), b = P(s.j), len = arc[s.j] - arc[s.i] || 1, A = begins[q], B = begins[(q + 1) % m];
    const run = Math.min(len, own.range(5, 11) * mm), ends = Math.max(0, marks[q]), bites = Math.min(0, marks[(q + m - 1) % m]);
    const line: Ring = [];
    const last1 = s.follow > 0 || ends || bites ? s.j - s.i : 1;
    for (let k = 0; k <= last1; k++) {
      const g = last1 === 1 && k ? s.j : s.i + k, p = P(g), u = arc[g] - arc[s.i], t = u / len, e = t + (ease(t) - t) * s.curvy;
      const cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      let h = 0;
      if (ends && len - u < run) h += ends * (1 - (len - u) / run) ** 1.6;
      if (bites && u < run) h += bites * (1 - u / run) ** 1.6;
      const N = out1[g];
      line.push([cx + (p[0] - cx) * s.follow + A[0] + (B[0] - A[0]) * e + N[0] * h, cy + (p[1] - cy) * s.follow + A[1] + (B[1] - A[1]) * e + N[1] * h]);
    }
    // the mark comes to a point: the tip leans on ahead, and the line goes back under it
    const tip = marks[q];
    if (tip) {
      const N = out1[s.j], lean = 0.6 * Math.abs(tip), z = line[line.length - 1];
      line[line.length - 1] = [z[0] - N[1] * lean, z[1] + N[0] * lean];
    }
    out.push(...(line.length > 3 ? rdp(line, KEEP_MM * mm, false) : line));
  }
  const clean = removeSelfIntersections(out, 200);
  return clean.length >= 3 && signedArea(clean) < 0 === hole ? clean : ring;
}
