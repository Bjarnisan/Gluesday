/**
 * What scissors really leave (CUT-015; pieces made from now on, drawV 4): the edge is a chain of straight snips with a small turn
 * from each to the next, not a curve. The hand first cuts roughly round, then close: here and there a stretch of the first, long
 * cut is left standing proud of the line, with a step where the close cut started and stopped. A perfect hand (God-like) is left as
 * it is.
 */
import { removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';

/** At Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like: how far one straight snip may stand off a curve (mm)... */
const TOL_MM = [1.3, 1, 0.55, 0.14, 0];
/** ... the longest snip (mm: small scissors and a turned sheet make the good hand's short)... */
const LONG_MM = [16, 18, 20, 13, 0];
/** ... how often a stretch of the rough cut stays (per snip) and how far out (mm). */
const LEFT_P = [0.11, 0.08, 0.05, 0.012, 0];
const LEFT_MM = [2, 1.6, 1, 0.45, 0];
/** How often the next snip starts a hair beside the end of the last one, and by how much (mm). */
const STEP_P = [0.22, 0.18, 0.1, 0.03, 0];
const STEP_MM = [0.6, 0.5, 0.3, 0.12, 0];

const at = (table: number[], ladder: number): number => {
  const t = Math.min(1, Math.max(0, ladder)) * 4, i = Math.min(3, Math.floor(t));
  return table[i] + (table[i + 1] - table[i]) * (t - i);
};

export interface SnipStraightOptions {
  pxPerMm: number;
  ladder: number;
  seed: number;
  /** A photo cut close to its subject by a practised hand: nothing of the rough cut stays and the snips hug the line. */
  close?: boolean;
}

/** The ring as straight snips. */
export function straightSnips(ring: Ring, o: SnipStraightOptions): Ring {
  const mm = o.pxPerMm, tol = at(TOL_MM, o.ladder) * (o.close ? 0.6 : 1) * mm;
  if (!(tol > 0) || ring.length < 8) return ring;
  const pts = resample(ring, 0.4 * mm, true, 25), n = pts.length;
  if (n < 16) return ring;
  const hole = signedArea(pts) < 0;
  const rng = new Rng(hashSeed(o.seed, 'straight-snips'));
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
  const out: Ring = [];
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
    let lift = 0.7 * mean;
    const long = L > 3 * mm;
    if (!o.close && long && rng.chance(at(LEFT_P, o.ladder))) lift += at(LEFT_MM, o.ladder) * mm * rng.range(0.6, 1.3) * (hole ? 0.7 : 1);
    const step = long && rng.chance(at(STEP_P, o.ladder)) ? at(STEP_MM, o.ladder) * mm * rng.range(0.5, 1.2) * (o.close ? 0.5 : 1) * (rng.chance(0.6) ? 1 : -1) : 0;
    out.push([a[0] + nx * (lift + step), a[1] + ny * (lift + step)], [b[0] + nx * lift, b[1] + ny * lift]);
    i = j;
  }
  const clean = removeSelfIntersections(out, 200);
  return clean.length >= 3 && signedArea(clean) < 0 === hole ? clean : ring;
}
