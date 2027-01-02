/**
 * What scissors really leave (CUT-015; pieces from drawV 4 on, and from drawV 7 only up to Kindergarten: cut/steered.ts): the edge is a chain of straight snips with a small turn
 * from each to the next, not a curve. The hand first cuts roughly round, then close: here and there a stretch of the first, long
 * cut is left standing proud of the line, with a step where the close cut started and stopped. A perfect hand (God-like) is left as
 * it is. Pieces from drawV 12 have no such steps: cut/clumsyJoins.ts. From drawV 13 on this is for pieces without a round side: cut/roundByHand.ts.
 */
import { centroid, removeSelfIntersections, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { joinSnips, noSteps, type Snip } from './clumsyJoins';
import type { Slit } from './path';

/** At Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like: how far one straight snip may stand off a curve (mm)... */
export const TOL_MM = [1.3, 1, 0.55, 0.14, 0];
/** ... the longest snip (mm: small scissors and a turned sheet make the good hand's short)... */
export const LONG_MM = [16, 18, 20, 13, 0];
/** ... how often a stretch of the rough cut stays (per snip) and how far out (mm). */
const LEFT_P = [0.11, 0.08, 0.05, 0.012, 0];
const LEFT_MM = [2, 1.6, 1, 0.45, 0];
/** How often the next snip starts a hair beside the end of the last one, and by how much (mm). */
const STEP_P = [0.22, 0.18, 0.1, 0.03, 0];
const STEP_MM = [0.6, 0.5, 0.3, 0.12, 0];

/**
 * From Weekend crafter (ladder .375) up a leftover is a thin wedge: the second cut misses the first at a small angle, so it runs out
 * of the line to nothing and ends in one small step. Its height at the thick end (mm), and how often (per snip).
 */
const WEDGE_FROM = 0.375;
const WEDGE_MM = [0.5, 0.5, 0.48, 0.25, 0];
const WEDGE_P = [0.025, 0.025, 0.025, 0.01, 0];
/** A side between two corners shorter than this (mm) has its leftover at a corner, never in its middle. */
const SHORT_SIDE_MM = 60;
/** Up to about Weekend crafter (ladder .375 to .625) a round hole is 12 to 16 short snips: it reads as an uneven circle. */
const HOLE_SNIP_MM = 2.4;

export const at = (table: number[], ladder: number): number => {
  const t = Math.min(1, Math.max(0, ladder)) * 4, i = Math.min(3, Math.floor(t));
  return table[i] + (table[i + 1] - table[i]) * (t - i);
};

export interface SnipStraightOptions {
  pxPerMm: number;
  ladder: number;
  seed: number;
  /** A photo cut close to its subject by a practised hand: nothing of the rough cut stays and the snips hug the line. */
  close?: boolean;
  /** Pieces from drawV 12, up to Kindergarten: where two snips meet only what scissors can do is left (cut/clumsyJoins.ts). `slits` gets the cuts that go on into the paper, `drawn` gives the corners of the intended line. */
  joins?: { slits: Slit[]; drawn: () => readonly number[] };
  /** Pieces from drawV 13, above Kindergarten: the hand steers all the way there already (cut/steered.ts). */
  round?: boolean;
}

/** A round hole in short snips of uneven length with small turns. Null: the ring is not a round hole (a window, a star). */
function roundHole(pts: Ring, mm: number, rng: Rng): Ring | null {
  if (signedArea(pts) >= 0) return null;
  const c = centroid(pts), far = pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
  if (Math.max(...far) > 1.25 * Math.min(...far)) return null;
  // (the facets of the first hand are evened out: their sharp joints would show as the corners of a figure)
  const smooth = smoothRing(pts, 1.6 * mm, 0.4 * mm), n = smooth.length;
  const arc = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) arc[i] = arc[i - 1] + Math.hypot(smooth[i % n][0] - smooth[i - 1][0], smooth[i % n][1] - smooth[i - 1][1]);
  const around = arc[n];
  const count = Math.max(12, Math.min(16, Math.round(around / (HOLE_SNIP_MM * mm))), Math.round(around / (5 * mm)));
  const lengths = Array.from({ length: count }, () => rng.range(0.7, 1.3)), all = lengths.reduce((a, b) => a + b, 0);
  const from = rng.float() * around;
  const out: Ring = [];
  let s = 0;
  for (const len of lengths) {
    const want = (from + (s / all) * around) % around;
    let k = 0;
    while (k < n - 1 && arc[k + 1] < want) k++;
    const t = (want - arc[k]) / (arc[k + 1] - arc[k] || 1), a = smooth[k], b = smooth[(k + 1) % n];
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, grow = 1 + rng.range(-0.012, 0.015);
    out.push([c[0] + (x - c[0]) * grow, c[1] + (y - c[1]) * grow]);
    s += len;
  }
  return out;
}

/** The ring as straight snips. */
export function straightSnips(ring: Ring, o: SnipStraightOptions): Ring {
  const mm = o.pxPerMm, tol = at(TOL_MM, o.ladder) * (o.close ? 0.6 : 1) * mm;
  if (!(tol > 0) || ring.length < 8) return ring;
  const pts = resample(ring, 0.4 * mm, true, 25), n = pts.length;
  if (n < 16) return ring;
  const hole = signedArea(pts) < 0;
  const rng = new Rng(hashSeed(o.seed, 'straight-snips'));
  const wedges = o.ladder >= WEDGE_FROM;
  if (wedges && o.ladder < 0.625 && hole) {
    const round = roundHole(pts, mm, rng);
    if (round) return round;
  }
  // where the line turns sharply a snip ends: corners and points are kept
  const w = 3, sharp = new Uint8Array(n);
  const turn = (i: number): number => {
    const a = pts[(i - w + n) % n], b = pts[i], c = pts[(i + w) % n];
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const turns = Array.from({ length: n }, (_, i) => turn(i));
  for (let i = 0; i < n; i++) if (turns[i] > 0.75 && turns[i] >= turns[(i + 1) % n] && turns[i] >= turns[(i + n - 1) % n]) sharp[i] = 1;
  let start = sharp.indexOf(1);
  if (start < 0) start = Math.floor(rng.float() * n);
  const P = (i: number): Vec2 => pts[(start + i) % n];
  /** How far the line between points i and j lies from its chord. */
  const off = (i: number, j: number): number => {
    const a = P(i), b = P(j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    let worst = 0;
    for (let k = i + 1; k < j; k++) worst = Math.max(worst, Math.abs((P(k)[0] - a[0]) * dy - (P(k)[1] - a[1]) * dx) / L);
    return worst;
  };
  // (a small ring, a hole, is cut in at least five or so snips)
  let around = 0;
  for (let i = 0; i < n; i++) around += Math.hypot(P(i + 1)[0] - P(i)[0], P(i + 1)[1] - P(i)[1]);
  const longest = Math.min(at(LONG_MM, o.ladder) * mm, Math.max(2 * mm, around / 5));
  // how long the side is that each stretch belongs to: from one corner to the next
  const side = new Float64Array(n).fill(around);
  if (sharp.includes(1)) {
    for (let i = 0; i < n; ) {
      let j = i + 1, len = Math.hypot(P(j)[0] - P(i)[0], P(j)[1] - P(i)[1]);
      while (j < n && !sharp[(start + j) % n]) {
        len += Math.hypot(P(j + 1)[0] - P(j)[0], P(j + 1)[1] - P(j)[1]);
        j++;
      }
      side.fill(len, i, j);
      i = j;
    }
  }
  const out: Ring = [], snips: Snip[] = [];
  let stepped = false;
  for (let i = 0; i < n; ) {
    const most = longest * rng.range(0.65, 1.25), may = tol * rng.range(0.6, 1.4);
    let j = i + 1, len = 0;
    while (j < n && !sharp[(start + j) % n]) {
      len += Math.hypot(P(j + 1)[0] - P(j)[0], P(j + 1)[1] - P(j)[1]);
      if (len > most || (len > 1.6 * mm && off(i, j + 1) > may)) break;
      j++;
    }
    const a = P(i), b = P(j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    // away from the paper (on an outline out of it, on a hole into the hole)
    const nx = dy / L, ny = -dx / L;
    // the chord lies inside a bulge and outside a hollow: it is moved to straddle the line
    let mean = 0;
    for (let k = i + 1; k < j; k++) mean += (P(k)[0] - a[0]) * nx + (P(k)[1] - a[1]) * ny;
    mean = j - i > 1 ? mean / (j - i - 1) : 0;
    const lift = 0.7 * mean;
    if (o.joins && !wedges) {
      snips.push({ a: [a[0] + nx * lift, a[1] + ny * lift], b: [b[0] + nx * lift, b[1] + ny * lift], cornerA: !!sharp[(start + i) % n], cornerB: !!sharp[(start + j) % n] });
      i = j;
      continue;
    }
    const long = L > 3 * mm;
    /** What stays of the first cut, at the start and at the end of this snip. */
    let atA = 0, atB = 0, step = 0;
    const startsAtCorner = !!sharp[(start + i) % n], endsAtCorner = !!sharp[(start + j) % n];
    const short = side[i] < SHORT_SIDE_MM * mm;
    if (!wedges) {
      if (!o.close && long && rng.chance(at(LEFT_P, o.ladder))) atA = atB = at(LEFT_MM, o.ladder) * mm * rng.range(0.6, 1.3) * (hole ? 0.7 : 1);
    } else if (!o.close && L > 6 * mm && (!short || startsAtCorner || endsAtCorner) && rng.chance(at(WEDGE_P, o.ladder))) {
      const high = at(WEDGE_MM, o.ladder) * mm * rng.range(0.65, 1);
      if (startsAtCorner || (!endsAtCorner && rng.chance(0.5))) atA = high;
      else atB = high;
    }
    // (no second step beside a wedge, and from Weekend crafter up none in the middle of a short side)
    const free = !wedges || (!atA && !atB && !stepped && (!short || startsAtCorner));
    if (long && free && rng.chance(at(STEP_P, o.ladder))) step = at(STEP_MM, o.ladder) * mm * rng.range(0.5, 1.2) * (o.close ? 0.5 : 1) * (rng.chance(0.6) ? 1 : -1);
    stepped = wedges && atB > 0;
    out.push([a[0] + nx * (lift + atA + step), a[1] + ny * (lift + atA + step)], [b[0] + nx * (lift + atB), b[1] + ny * (lift + atB)]);
    i = j;
  }
  if (o.joins && snips.length) {
    const own = new Rng(hashSeed(o.seed, 'clumsy-joins'));
    out.push(...noSteps(joinSnips(snips, { mm, level: o.ladder / 0.25, rng: own, slits: o.joins.slits }), { mm, rng: own, drawn: o.joins.drawn }));
  }
  const clean = removeSelfIntersections(out, 200);
  return clean.length >= 3 && signedArea(clean) < 0 === hole ? clean : ring;
}
