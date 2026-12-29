/**
 * Scissors v2, the cut plan (the scissors v2 design notes (not in repo) section 4): the line the hand INTENDS, before
 * any hand error (the executor, snips.ts / holes.ts, adds those).
 *
 *   4.1 subject holes      holePlan.ts: found once, decided without a seed, ranked, technique per hole
 *   4.2 field stage        region.ts scissorsRegion: the outer silhouette (holes filled for m >= 0), no margin noise,
 *                          a closing only below Weekend crafter; the field is kept (width queries, subject distance)
 *   4.3 aim margin         m_a = m + beta x h_b x clamp(m / 2, 0, 1), one beta per piece
 *   4.4 polygon stage      per ring: grain-anchored start, one mitre / flat rule per convex corner, thin spikes
 *                          blunted, pockets bridged by bowed chords or entered (shoulders), V points at concave
 *                          corners, then annotations (kind, turn, radius, awkwardness, floor, arc)
 *   4.5 small work         lettering-size pieces get smaller gap / slack / rough-width / spike limits
 *   4.6 ring order         outer rings, then holes, each by area, perimeter, centroid distance, angle to the grain
 *   4.7 width queries      plan.widthAt over the kept field and the holes' local fields
 *
 * Each cut hole (m >= 0) is planned in its own fine local grid at its hole margin m_h; a hole whose plan comes within
 * .25 mm of the outer plan ring is filled (holeStats.wallFilled).
 *
 * Coordinates are mask px; lengths in mm unless named Px. Deterministic: hash32 / hashU01 / arcSeed streams only.
 * Rotation invariant: every start, order and seed is grain-relative or geometric.
 */
import type { Research } from '../model/skill';
import type { PieceSource } from '../build/types';
import type { PaperTypeId, Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import { beyondHumanScale } from '../model/skill';
import { area, bounds, centroid, nestingDepths, normalizeOrientation, perimeter, pointInRing, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import { marchingSquares } from '../geometry/contour';
import { lap, now } from './context';
import { D_CUTOUT_TRACED, decideHoles, findHoles, PointHash, refineHoleField, sampleLocal, scissorsAutoHoleMm, slitTargets, type HoleDecision, type LocalField, type SubjectHole } from './holePlan';
import { sampleGrid, scissorsRegion, type ScissorsPrepared, type WorkGrid } from './region';
import { arcSeed, atLevel, grossHalfBandMm, hash32, hashU01, minFeatureMm, roughFactor, skillRow, type Level7 } from './scale';
import { PK_CHORD, PK_FLAT, PK_MITRE, PK_RUN, PK_SHOULDER, PK_V, type HolePlan, type PlanRing, type ScissorsPlan } from './planTypes';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const clamp01 = (x: number): number => clamp(x, 0, 1);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

// ---------------------------------------------------------------------------------------------------------------
// Tables (section 7, "Plan"), at LEVELS; God-like follows by the row kind (scale.ts skillRow)
// ---------------------------------------------------------------------------------------------------------------

/** beta range (x h_b x clamp(m/2, 0, 1)), row kind J. */
export const BETA_LO: Level7 = [-0.4, -0.35, -0.3, -0.15, -0.05, -0.03, -0.02];
export const BETA_HI: Level7 = [0.3, 0.3, 0.3, 0.2, 0.1, 0.06, 0.03];
/** Pocket mouths at least this wide are always entered (mm), kind P. */
export const W_ROUGH: Level7 = [20, 18, 16, 10, 6.5, 4.5, 3];
/** Pockets shallower than this are bridged (mm), kind P. */
export const SLACK: Level7 = [6, 4.75, 3.5, 1.5, 0.6, 0.3, 0.12];
/** Share of the mid-size pockets (gapMin <= w < W_rough) that are entered, kind Q. */
export const REFINE: Level7 = [0, 0.1, 0.2, 0.5, 0.8, 0.9, 1];
/** How far the cut may go into the subject (mm), kind J (the executor's floor cap). */
export const INWARD: Level7 = [1.5, 1.25, 1, 0.5, 0.2, 0.15, 0.1];
/** Entered V left short: probability (M) and max depth (mm, J). Applied by the executor at PK_V vertices. */
export const UNDERSHOOT_P: Level7 = [0.25, 0.22, 0.2, 0.1, 0.05, 0.03, 0.01];
export const UNDERSHOOT_MAX: Level7 = [3, 2.5, 2, 0.8, 0.3, 0.2, 0.1];
/** Subjects whose typical stroke is at most this (mm) are lettering when cut on the line (30 mm capitals: ~9 mm). */
export const LETTER_STROKE_MM = 12;

/** Within this of a corner of the subject (mm) the outline belongs to the corner, not to the side (evenOut, fitCorner). */
const BEND_MM = 0.35;

/** Mitre limit factor at God-like. */
export const MITRE_K_FULL = 10;

export interface ScissorsPlanParams {
  /** Smallest radius the blade steers (mm): minFeatureMm x physics. */
  rMin: number;
  /** Narrowest protrusion kept (mm). */
  spike: number;
  /** Narrowest pocket mouth ever entered (mm). */
  gapMin: number;
  /** Pocket mouths at least this wide are always entered (mm). */
  wRough: number;
  /** Pockets shallower than this are bridged (mm). */
  slack: number;
  /** Share of mid-size pockets entered. */
  refine: number;
  inward: number;
  undershootP: number;
  undershootMax: number;
  betaLo: number;
  betaHi: number;
  /** Work cell (mm) of the field stage. */
  cellMm: number;
  /** Closing radius (mm, before region.ts clampCloseMm): .5 x gapMin below Weekend crafter, else 0. */
  closeMm: number;
  minIslandMm2: number;
  /** Plan vertex spacing (mm): min(.5, featureMm / 6), >= .1. */
  spacingMm: number;
  /** Mitre limit factor: D_max = |m| x mitreK + .5 mm. */
  mitreK: number;
  /** Tips are measured finely instead of once per plan vertex: only beyond Master, where a point ends by its width alone. */
  fineTips: boolean;
  smallWork: boolean;
  /** Lettering cut on the line: every notch that shapes the letter is entered, whatever the hand (never bridged). */
  letters: boolean;
  /** Lettering below ladder .4: the chance this letter's notches and counters are bridged or skipped (0 above). */
  letterSkip: number;
  /** ... and how hard this particular letter comes out, 0..1 (0 above ladder .4). */
  letterMess: number;
}

/** The plan parameters at one ladder value (section 7 "Plan" plus the small-work limits of section 4.5). */
export function scissorsPlanParams(ladder: number, r: Research, physics: number, featureMm: number, marginMm: number, seed = 0, textLetter = false): ScissorsPlanParams {
  const mf = minFeatureMm('scissors', r);
  let spike = mf.spikeMm * physics, gapMin = mf.gapMm * physics;
  let wRough = skillRow('P', ladder, W_ROUGH), slack = skillRow('P', ladder, SLACK), refine = skillRow('Q', ladder, REFINE, 1);
  const smallWork = Math.abs(marginMm) < 0.5 && featureMm < 3;
  if (smallWork) {
    gapMin = Math.min(gapMin, Math.max(0.3, lerp(1, 0.3, r) * featureMm));
    slack = Math.min(slack, Math.max(0.25, 0.5 * featureMm));
    wRough = Math.min(wRough, 3 * featureMm);
    spike = Math.min(spike, Math.max(0.3, 0.5 * featureMm));
    if (ladder >= 0.375) refine = 1;
  }
  // cutting ON the line (lettering, any stroke width): a child follows a printed letter more closely than an outline
  // it invents. Without this, 3-6 mm strokes at Daycare/Kindergarten were rounded off and bridged like a blob
  // (verify G1/G10); the stroke caps in snips.ts then keep every executed term within the stroke.
  if (Math.abs(marginMm) < 0.5 && Number.isFinite(featureMm) && featureMm > 0) {
    wRough = Math.min(wRough, 3 * featureMm);
    gapMin = Math.min(gapMin, Math.max(0.3, lerp(0.6, 0.3, r) * featureMm));
    slack = Math.min(slack, Math.max(0.25, 0.4 * featureMm));
    if (ladder < 0.375) refine = Math.max(refine, lerp(0.7, 1, ladder / 0.375));
  }
  // Lettering (on the line, stroke-sized features): a notch is part of the letter. A clumsy hand shows in how it is
  // cut (the executor), never in whether it is there, so nothing deeper than a small dent is closed or bridged.
  const letters = Math.abs(marginMm) < 0.5 && featureMm > 0 && featureMm <= LETTER_STROKE_MM;
  if (letters) slack = Math.min(slack, Math.max(0.25, 0.12 * featureMm));
  // Below about ladder .4 a child's letters get hard to read, and unevenly so (each letter its own draw): openings
  // skipped or bridged with one straight cut, corners lopped off, blob-like outlines, a snip into a stroke.
  const small = letters && textLetter ? clamp01((0.4 - ladder) / 0.4) : 0;
  // (every Daycare letter is at risk; at Kindergarten only about one in ten)
  const kid = hashU01(hash32(seed, 0x1e7a), 1) < Math.pow(small, 2.3) ? small : 0;
  const u = hashU01(hash32(seed, 0x1e77), 1);
  const letterSkip = kid * kid * (0.1 + 0.7 * u);
  const letterMess = kid * kid * (0.15 + 0.7 * u);
  const f = Number.isFinite(featureMm) && featureMm > 0 ? featureMm : Infinity;
  return {
    rMin: mf.radiusMm * physics,
    spike,
    gapMin,
    wRough,
    slack,
    refine,
    inward: skillRow('J', ladder, INWARD),
    undershootP: skillRow('M', ladder, UNDERSHOOT_P),
    undershootMax: skillRow('J', ladder, UNDERSHOOT_MAX),
    betaLo: skillRow('J', ladder, BETA_LO),
    betaHi: skillRow('J', ladder, BETA_HI),
    cellMm: lerp(0.45, 0.14, r),
    closeMm: ladder < 0.5 ? (letters ? Math.min(0.5 * gapMin, 0.06 * featureMm) + 0.18 * featureMm * letterMess : 0.5 * gapMin) : 0,
    minIslandMm2: lerp(8, 2, r),
    spacingMm: Math.max(0.1, Math.min(0.5, f / 6)),
    // God-like: a point ends where the paper gets too narrow (spikeStage), not at a length. MITRE_K_FULL reaches the tip of any
    // corner down to ~11.5 deg; sharper ones are all but parallel lines, which meet anywhere
    mitreK: lerp(lerp(1.6, 3.2, r), MITRE_K_FULL, 1 - beyondHumanScale(ladder)),
    fineTips: beyondHumanScale(ladder) < 1,
    smallWork,
    letters,
    letterSkip,
    letterMess,
  };
}

/** D_max: a mitre longer than this (mm, from the subject corner) is cut flat. */
export const mitreLimitMm = (marginMm: number, p: ScissorsPlanParams): number => Math.abs(marginMm) * p.mitreK + 0.5;

/** Aim margin m_a (section 4.3). sizeMm = max Feret diameter of the largest outer ring. */
export function aimMarginMm(marginMm: number, beta: number, r: Research, sizeMm: number): number {
  if (!(marginMm > 0)) return marginMm;
  const hb = grossHalfBandMm('scissors', r) * Math.pow(Math.max(1, sizeMm) / 100, 0.6);
  return marginMm + beta * hb * clamp(marginMm / 2, 0, 1);
}

// ---------------------------------------------------------------------------------------------------------------
// Small geometry helpers
// ---------------------------------------------------------------------------------------------------------------

/** Indices of the convex hull (positive orientation) of the points. */
function hullIndices(pts: readonly Vec2[]): number[] {
  const idx = pts.map((_p, i) => i).sort((a, b) => pts[a][0] - pts[b][0] || pts[a][1] - pts[b][1]);
  if (idx.length < 3) return idx;
  const cr = (o: number, a: number, b: number) => (pts[a][0] - pts[o][0]) * (pts[b][1] - pts[o][1]) - (pts[a][1] - pts[o][1]) * (pts[b][0] - pts[o][0]);
  const lower: number[] = [];
  for (const q of idx) {
    while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: number[] = [];
  for (let k = idx.length - 1; k >= 0; k--) {
    const q = idx[k];
    while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Max Feret diameter (mm) of the largest-|area| ring (rotation invariant). 0 for no rings. */
export function largestFeretMm(rings: readonly Ring[], pxPerMm: number): number {
  let best: Ring | null = null, ba = -1;
  for (const r of rings) {
    const a = Math.abs(signedArea(r));
    if (a > ba) {
      ba = a;
      best = r;
    }
  }
  if (!best || best.length < 2) return 0;
  const h = hullIndices(best).map((i) => best![i]);
  let d2 = 0;
  for (let i = 0; i < h.length; i++)
    for (let j = i + 1; j < h.length; j++) {
      const dx = h[i][0] - h[j][0], dy = h[i][1] - h[j][1];
      if (dx * dx + dy * dy > d2) d2 = dx * dx + dy * dy;
    }
  return Math.sqrt(d2) / pxPerMm;
}

/** Proper crossing of segments ab and cd (touching / collinear does not count). */
function segCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const s = Math.max(Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]), Math.abs(d[0] - c[0]) + Math.abs(d[1] - c[1]));
  const eps = 1e-9 * s * s + 1e-12;
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
}

/** Uniform grid of ring segments for crossing tests. Entries are ring * 2^21 + segment. */
class SegGrid {
  private cells = new Map<number, number[]>();
  private inv: number;
  constructor(readonly rings: readonly (readonly Vec2[])[], cell: number) {
    this.inv = 1 / Math.max(1e-6, cell);
    rings.forEach((r, ri) => {
      for (let k = 0; k < r.length; k++) this.addSeg(ri, k, r[k], r[(k + 1) % r.length]);
    });
  }
  private key(ix: number, iy: number): number {
    return (ix + 32768) * 65536 + (iy + 32768);
  }
  private addSeg(ri: number, k: number, a: readonly number[], b: readonly number[]): void {
    const x0 = Math.floor(Math.min(a[0], b[0]) * this.inv), x1 = Math.floor(Math.max(a[0], b[0]) * this.inv);
    const y0 = Math.floor(Math.min(a[1], b[1]) * this.inv), y1 = Math.floor(Math.max(a[1], b[1]) * this.inv);
    const id = ri * 2097152 + k;
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        const kk = this.key(ix, iy);
        let l = this.cells.get(kk);
        if (!l) this.cells.set(kk, (l = []));
        l.push(id);
      }
  }
  /** Does segment ab properly cross a stored segment (skip(ring, seg) excludes some)? */
  crosses(a: Vec2, b: Vec2, skip: (ring: number, seg: number) => boolean): boolean {
    const x0 = Math.floor(Math.min(a[0], b[0]) * this.inv), x1 = Math.floor(Math.max(a[0], b[0]) * this.inv);
    const y0 = Math.floor(Math.min(a[1], b[1]) * this.inv), y1 = Math.floor(Math.max(a[1], b[1]) * this.inv);
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        const l = this.cells.get(this.key(ix, iy));
        if (!l) continue;
        for (const id of l) {
          const ri = Math.floor(id / 2097152), k = id - ri * 2097152;
          if (skip(ri, k)) continue;
          const r = this.rings[ri];
          if (segCross(a, b, r[k] as Vec2, r[(k + 1) % r.length] as Vec2)) return true;
        }
      }
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Subject corners
// ---------------------------------------------------------------------------------------------------------------

interface Corner {
  c: Vec2;
  /** Unit tangents before / after the corner. */
  t1: Vec2;
  t2: Vec2;
  /** Signed turn (rad): + convex for the paper, - concave. */
  turn: number;
}

/**
 * Corners of subject rings (paper on the left of travel: outers positive, holes negative): turn >= 25 deg within a
 * window of +-w (w = clamp(featureMm / 4, .2, .75) mm, at least 1.5 work cells on traced subjects), concentrated
 * (the turn within +-w/2 is >= .6 of it: a circle of any radius is no corner), local maxima only.
 */
function subjectCorners(rings: readonly Ring[], pxPerMm: number, featureMm: number, minWinMm: number, designed: boolean): Corner[] {
  const out: Corner[] = [];
  const wMm = Math.max(minWinMm, clamp(0.25 * (Number.isFinite(featureMm) ? featureMm : 3), 0.2, 0.75));
  const stepMm = Math.min(0.1, wMm / 4);
  const thr = 25 * RAD;
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const P = ring.length >= 3 ? resample(ring, stepMm * pxPerMm, true, designed ? 20 : undefined) : ring;
    const n = P.length;
    if (n < 8) continue;
    const k = Math.max(2, Math.round(wMm / stepMm)), k2 = Math.max(1, Math.round(k / 2));
    const turnAt = (i: number, kk: number): number => {
      const a = P[(i - kk + n * 4) % n], c = P[i], b = P[(i + kk) % n];
      const ax = c[0] - a[0], ay = c[1] - a[1], bx = b[0] - c[0], by = b[1] - c[1];
      return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    };
    const t = new Float64Array(n);
    for (let i = 0; i < n; i++) t[i] = turnAt(i, k);
    for (let i = 0; i < n; i++) {
      const ti = t[i];
      if (Math.abs(ti) < thr) continue;
      // local maximum of |turn| among same-sign neighbours within +-k (ties: first index)
      let isMax = true;
      for (let d = -k; d <= k && isMax; d++) {
        if (d === 0) continue;
        const tj = t[(i + d + n * 4) % n];
        if (Math.sign(tj) !== Math.sign(ti)) continue;
        if (Math.abs(tj) > Math.abs(ti) || (Math.abs(tj) === Math.abs(ti) && d < 0)) isMax = false;
      }
      if (!isMax) continue;
      const th = turnAt(i, k2);
      if (Math.sign(th) !== Math.sign(ti) || Math.abs(th) < 0.6 * Math.abs(ti)) continue;
      const a = P[(i - k + n * 4) % n], c = P[i], b = P[(i + k) % n];
      const l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, l2 = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1;
      out.push({ c: [c[0], c[1]], t1: [(c[0] - a[0]) / l1, (c[1] - a[1]) / l1], t2: [(b[0] - c[0]) / l2, (b[1] - c[1]) / l2], turn: ti });
    }
  }
  // strongest first (rotation invariant processing order; ties by position along the corner's own bisector)
  out.sort((p, q) => Math.abs(q.turn) - Math.abs(p.turn) || p.c[0] - q.c[0] || p.c[1] - q.c[1]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Working ring + modifications
// ---------------------------------------------------------------------------------------------------------------

interface WRing {
  pts: Vec2[];
  kind: number[];
  /** Signed subject turn (deg) at MITRE / FLAT / V. */
  turn: number[];
  /** Depth (mm) inside entered pockets (0 elsewhere). */
  pocket: number[];
  /** 1 near the bottom of an entered pocket. */
  bottom: number[];
}

interface Ins {
  p: Vec2;
  kind: number;
  turn?: number;
}

/** Replace the vertices strictly between a and b (cyclic, a -> b forward) by `ins`; a and b are kept. */
interface Mod {
  a: number;
  b: number;
  ins: Ins[];
}

function makeW(pts: Vec2[]): WRing {
  const n = pts.length;
  return { pts, kind: new Array<number>(n).fill(PK_RUN), turn: new Array<number>(n).fill(0), pocket: new Array<number>(n).fill(0), bottom: new Array<number>(n).fill(0) };
}

function applyMods(w: WRing, mods: Mod[]): WRing {
  if (!mods.length) return w;
  const n = w.pts.length;
  const covered = new Uint8Array(n);
  const at = new Map<number, Mod>();
  for (const m of mods) {
    at.set(m.a, m);
    for (let k = (m.a + 1) % n; k !== m.b; k = (k + 1) % n) covered[k] = 1;
  }
  let s = 0;
  while (s < n && (covered[s] || false)) s++;
  if (s >= n) return w;
  const out: WRing = { pts: [], kind: [], turn: [], pocket: [], bottom: [] };
  let k = s, guard = 0;
  do {
    out.pts.push(w.pts[k]);
    out.kind.push(w.kind[k]);
    out.turn.push(w.turn[k]);
    out.pocket.push(w.pocket[k]);
    out.bottom.push(w.bottom[k]);
    const m = at.get(k);
    if (m) {
      const pk = Math.min(w.pocket[m.a], w.pocket[m.b]);
      for (const q of m.ins) {
        out.pts.push(q.p);
        out.kind.push(q.kind);
        out.turn.push(q.turn ?? 0);
        out.pocket.push(pk);
        out.bottom.push(0);
      }
      k = m.b;
    } else k = (k + 1) % n;
  } while (k !== s && guard++ < 4 * n);
  return out;
}

/** Interior points of the segment p -> q at spacing sp (end points excluded). */
function linePts(p: Vec2, q: Vec2, sp: number, kind: number, out: Ins[]): void {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const cnt = Math.max(1, Math.round(L / sp));
  for (let i = 1; i < cnt; i++) {
    const t = i / cnt;
    out.push({ p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], kind });
  }
}

/** Arc lengths (px) along a closed ring from vertex 0; arc[n] = perimeter. */
function arcs(pts: readonly Vec2[]): Float64Array {
  const n = pts.length;
  const a = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const p = pts[i - 1], q = pts[i % n];
    a[i] = a[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return a;
}

/** Point at arc s (px, any real: wraps) on a closed ring, with the index of the segment start. */
function pointAtArc(pts: readonly Vec2[], A: Float64Array, s: number): { p: Vec2; i: number } {
  const n = pts.length, L = A[n];
  let t = ((s % L) + L) % L;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (A[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo], b = pts[(lo + 1) % n];
  const seg = A[lo + 1] - A[lo];
  t = seg > 0 ? (t - A[lo]) / seg : 0;
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i: lo };
}

/**
 * Start of a ring (section 4.4.1): the support point in the direction n = (cos theta_g, sin theta_g); points within
 * tolPx of the maximum tie and the midpoint of the tied arc is used (several tied arcs: the one furthest along the
 * grain perpendicular). Returns the arc position (px from vertex 0).
 */
function supportArc(pts: readonly Vec2[], A: Float64Array, grain: number, tolPx: number): number {
  const n = pts.length;
  const nx = Math.cos(grain), ny = Math.sin(grain);
  let mx = -Infinity;
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    d[i] = pts[i][0] * nx + pts[i][1] * ny;
    if (d[i] > mx) mx = d[i];
  }
  // tied runs (cyclic)
  let s0 = 0;
  while (s0 < n && d[s0] >= mx - tolPx) s0++;
  if (s0 >= n) return 0;
  let best = { mid: 0, key: -Infinity };
  for (let k = 1; k <= n; k++) {
    const i = (s0 + k) % n;
    if (d[i] < mx - tolPx) continue;
    let j = i, len = 0;
    while (d[(j + 1) % n] >= mx - tolPx && len < n) {
      j = (j + 1) % n;
      len++;
      k++;
    }
    const a0 = A[i], a1 = j >= i ? A[j] : A[j] + A[n];
    const mid = 0.5 * (a0 + a1);
    const q = pointAtArc(pts, A, mid).p;
    const key = -q[0] * ny + q[1] * nx;
    if (key > best.key + 1e-9) best = { mid, key };
  }
  return ((best.mid % A[n]) + A[n]) % A[n];
}

/** Rotate a working ring so it starts at arc s (inserting the point as a vertex when needed). */
function rotateW(w: WRing, s: number, sp: number): WRing {
  const A = arcs(w.pts);
  const n = w.pts.length;
  const { p, i } = pointAtArc(w.pts, A, s);
  let start = i;
  const d0 = Math.hypot(p[0] - w.pts[i][0], p[1] - w.pts[i][1]);
  const j = (i + 1) % n;
  const d1 = Math.hypot(p[0] - w.pts[j][0], p[1] - w.pts[j][1]);
  let ins: { at: number; p: Vec2 } | null = null;
  if (d0 <= 0.05 * sp) start = i;
  else if (d1 <= 0.05 * sp) start = j;
  else ins = { at: i, p };
  const out: WRing = { pts: [], kind: [], turn: [], pocket: [], bottom: [] };
  const push = (k: number, q?: Vec2) => {
    out.pts.push(q ?? w.pts[k]);
    out.kind.push(q ? (w.kind[k] === PK_CHORD && w.kind[(k + 1) % n] === PK_CHORD ? PK_CHORD : PK_RUN) : w.kind[k]);
    out.turn.push(q ? 0 : w.turn[k]);
    out.pocket.push(w.pocket[k]);
    out.bottom.push(q ? 0 : w.bottom[k]);
  };
  if (ins) {
    push(ins.at, ins.p);
    for (let k = 1; k <= n; k++) push((ins.at + k) % n);
  } else for (let k = 0; k < n; k++) push((start + k) % n);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The polygon stage of one ring
// ---------------------------------------------------------------------------------------------------------------

interface RingJob {
  /** Beyond Master, outer rings: the subject outline, to even out the border (evenOut). */
  near?: NearestOnOutline;
  /** Raw ring (region contour or local hole contour), mask px; outers positive, holes negative. */
  pts: Ring;
  hole: boolean;
  /** Planned inside a cut hole (local grid): holes and the islands in them. */
  local: boolean;
  /** The margin this ring was offset by (m_a for outer rings, m_h for holes), mm. */
  marginMm: number;
  /** Closing radius used for this ring (mm). */
  closeMm: number;
  /** Signed distance to the subject at a point, mm (+ = in the waste beyond the subject). */
  floorAt: (x: number, y: number) => number;
  corners: Corner[];
  /** Index into the hole list (hole rings only). */
  holeIdx?: number;
  areaPx: number;
  perimPx: number;
  centroid: Vec2;
}

interface StageCtx {
  pxPerMm: number;
  p: ScissorsPlanParams;
  spPx: number;
  cellPx: number;
  seed: number;
  grainAngle: number;
  anisotropy: number;
  pieceCentroid: Vec2;
  sizeMm: number;
  others: SegGrid | null;
  jobIndex: number;
  /** look.cut.seed: hand habits shared by every piece and copy of the look (pocket decisions per size class). */
  lookSeed: number;
  /** Ladder value and beyond-human scale h (margin variation). */
  ladder: number;
  human: number;
  /** Letters keep an even border (PieceSource.lettering). */
  lettering: boolean;
  /** look.cut.roughness 0..1. */
  rough: number;
  /** The subject's stroke width (mm). */
  strokeMm: number;
}

/** Crossing test for an inserted polyline a -> ins -> b on ring w (own segments a..b-1 skipped), other rings, and earlier mods. */
function modCrosses(w: WRing, own: SegGrid, ctx: StageCtx, a: number, b: number, ins: readonly Ins[], accepted: readonly Vec2[][]): boolean {
  const n = w.pts.length;
  const poly: Vec2[] = [w.pts[a], ...ins.map((q) => q.p), w.pts[b]];
  const inSpan = (k: number): boolean => {
    // segment k = k -> k+1 replaced when k in [a, b)
    const d = (k - a + n) % n, span = (b - a + n) % n;
    return d < span;
  };
  for (let i = 0; i + 1 < poly.length; i++) {
    const p = poly[i], q = poly[i + 1];
    if (own.crosses(p, q, (_r, k) => inSpan(k))) return true;
    if (ctx.others && ctx.others.crosses(p, q, (r) => r === ctx.jobIndex)) return true;
    for (const o of accepted) for (let j = 0; j + 1 < o.length; j++) if (segCross(p, q, o[j], o[j + 1])) return true;
  }
  return false;
}

/** Signed angle between two unit-ish vectors (rad, |.|). */
const angleBetween = (u: Vec2, v: Vec2): number => Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));

/** Intersection of p + t u and q + s v. */
function lineX(p: Vec2, u: Vec2, q: Vec2, v: Vec2): { x: Vec2; t: number; s: number } | null {
  const den = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(den) < 1e-9) return null;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const t = (dx * v[1] - dy * v[0]) / den;
  const s = (dx * u[1] - dy * u[0]) / den;
  return { x: [p[0] + u[0] * t, p[1] + u[1] * t], t, s };
}

/**
 * Grows the span around vertex k until the plan runs along t1 (backwards) and t2 (forwards) within 8 deg.
 * Returns null when a side does not settle within maxSteps.
 */
function cornerSpan(w: WRing, k: number, t1: Vec2, t2: Vec2, q: number, maxSteps: number): { i0: number; i1: number } | null {
  const n = w.pts.length;
  const P = (i: number) => w.pts[((i % n) + n) % n];
  const dir = (a: Vec2, b: Vec2): Vec2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const tol = 8 * RAD;
  let i0 = k, s = 0;
  while (s < maxSteps && angleBetween(dir(P(i0 - q), P(i0)), t1) > tol) {
    i0--;
    s++;
  }
  if (s >= maxSteps) return null;
  let i1 = k;
  s = 0;
  while (s < maxSteps && angleBetween(dir(P(i1), P(i1 + q)), t2) > tol) {
    i1++;
    s++;
  }
  if (s >= maxSteps) return null;
  if (i0 >= k) i0 = k - 1;
  if (i1 <= k) i1 = k + 1;
  if (i1 - i0 >= n / 2) return null;
  return { i0, i1 };
}

const spanFree = (used: Uint8Array, i0: number, i1: number): boolean => {
  const n = used.length;
  for (let i = i0; i <= i1; i++) if (used[((i % n) + n) % n]) return false;
  return true;
};
const markUsed = (used: Uint8Array, i0: number, i1: number): void => {
  const n = used.length;
  for (let i = i0; i <= i1; i++) used[((i % n) + n) % n] = 1;
};
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Turn (rad) of the ring between the chords (v - k -> v) and (v -> v + k). */
function turnK(pts: readonly Vec2[], v: number, k: number): number {
  const n = pts.length;
  const a = pts[wrap(v - k, n)], c = pts[wrap(v, n)], b = pts[wrap(v + k, n)];
  const ax = c[0] - a[0], ay = c[1] - a[1], bx = b[0] - c[0], by = b[1] - c[1];
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}

interface CornerFit {
  /** Kept vertices around the bend (unwrapped indices, i0 < i1). */
  i0: number;
  i1: number;
  /** Intersection of the plan's own runs before i0 and after i1. */
  X: Vec2;
  /** Where the offset of the corner itself lies, and how far X may be from it (px). */
  E: Vec2;
  tolPx: number;
  /** Directions of those runs. */
  d1: Vec2;
  d2: Vec2;
  /** Signed turn between the runs (rad). */
  turn: number;
}

/**
 * Finds where the plan turns a subject corner and fits the corner point from the PLAN's own runs (the subject's
 * tangents are a few degrees off on traced outlines, which moves a sharp V by millimetres). The apex is the plan
 * vertex with the strongest turn of the corner's sign within reach of the corner (in a cone around the bisector when
 * the offset is a sharp corner); the bend is grown while the plan still bends; the runs are measured over ~1 mm
 * beyond it.
 */
function fitCorner(w: WRing, hash: PointHash, c: Corner, job: RingJob, ctx: StageCtx): CornerFit | null {
  const n = w.pts.length;
  const mm = ctx.pxPerMm, sp = ctx.spPx;
  const sign = c.turn > 0 ? 1 : -1;
  const th = Math.min(Math.abs(c.turn), 170 * RAD);
  const mPx = job.marginMm * mm;
  const rcPx = sign < 0 ? Math.max(0, job.closeMm) * mm : 0;
  // the offset of a convex corner outward / a concave corner inward is an arc of radius |m|; the other two cases
  // are sharp corners on the bisector, |m| / sin(wedge / 2) away
  const sharp = (sign > 0 && mPx < 0) || (sign < 0 && mPx > 0);
  const half = Math.max((Math.PI - th) / 2 - 5 * RAD, 6 * RAD);
  const tolPx = 3 * ctx.cellPx + 0.3 * mm + rcPx * (1 / Math.cos(Math.min(th, 160 * RAD) / 2) - 1);
  const R = (sharp ? Math.abs(mPx) / Math.sin(half) : Math.abs(mPx)) + tolPx + rcPx;
  // expected direction from the corner: the waste bisector for m > 0, the paper side for m < 0
  let bx = c.t1[1] + c.t2[1], by = -(c.t1[0] + c.t2[0]);
  const bl = Math.hypot(bx, by);
  if (bl > 1e-6) {
    bx /= bl;
    by /= bl;
  }
  const dirS = mPx >= 0 ? 1 : -1;
  const useCone = bl > 1e-6 && Math.abs(mPx) > 3 * ctx.cellPx;
  // a closing fillet (concave corners below Weekend crafter) rounds even the sharp case: radius ~rc (and up to 2 rc
  // where the closing also fills the wedge)
  const arcLen = (sharp ? 0 : Math.abs(mPx) * th) + 2 * rcPx * th;
  const kw = Math.max(1, Math.ceil((Math.max(0.5 * mm, 2 * sp) + 0.5 * arcLen) / sp));
  const cand = hash.within(c.c[0], c.c[1], R);
  let apex = -1, best = -Infinity;
  for (const i of cand) {
    if (useCone) {
      const dx = w.pts[i][0] - c.c[0], dy = w.pts[i][1] - c.c[1];
      const d = Math.hypot(dx, dy);
      if (d > tolPx && (dx * bx + dy * by) * dirS < Math.cos(40 * RAD) * d) continue;
    }
    const t = sign * turnK(w.pts, i, kw);
    if (t > best + 1e-9 || (Math.abs(t - best) <= 1e-9 && i < apex)) {
      best = t;
      apex = i;
    }
  }
  if (apex < 0 || best < 0.4 * th) return null;
  // grow the bend while the plan still bends
  const rArc = Math.max(sp, sharp ? 0 : Math.abs(mPx), rcPx);
  const tau = Math.max(3 * RAD, Math.min((0.35 * sp) / rArc, 10 * RAD));
  const maxSteps = Math.ceil((arcLen + 1.5 * mm) / sp) + 2;
  let i0 = apex - 1, s = 0;
  while (s < maxSteps && sign * turnK(w.pts, i0, 1) > tau) {
    i0--;
    s++;
  }
  if (s >= maxSteps) return null;
  let i1 = apex + 1;
  s = 0;
  while (s < maxSteps && sign * turnK(w.pts, i1, 1) > tau) {
    i1++;
    s++;
  }
  if (s >= maxSteps || i1 - i0 >= n / 3) return null;
  // beyond Master the runs start where the border was measured against the side itself (evenOut), not in the bend beside it
  if (job.near && !job.hole) {
    const inBend = (i: number): boolean => {
      const q = w.pts[wrap(i, n)], h = job.near!(q[0], q[1], Math.abs(mPx) + 2 * ctx.cellPx);
      return !!h && Math.hypot(h.x - c.c[0], h.y - c.c[1]) < BEND_MM * mm;
    };
    const most = Math.ceil((2 * BEND_MM * mm) / sp) + 1;
    for (let k = 0; k < most && inBend(i0); k++) i0--;
    for (let k = 0; k < most && inBend(i1); k++) i1++;
  }
  // the runs: up to 3 mm of plan beyond the bend, stopping where they bend more than 4 deg (the next feature)
  const Lmax = Math.max(2, Math.round((3 * mm) / sp)), Lmin = Math.max(2, Math.round((0.5 * mm) / sp));
  const P = (i: number) => w.pts[wrap(i, n)];
  const unit = (a: Vec2, b: Vec2): Vec2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const runLen = (from: number, dir: 1 | -1): number => {
    let acc = 0, l = 0;
    while (l < Lmax && l < n / 4) {
      acc += turnK(w.pts, from + dir * (l + 1), 1);
      if (Math.abs(acc) > 4 * RAD && l >= Lmin) break;
      l++;
    }
    return Math.max(1, l);
  };
  const d1 = unit(P(i0 - runLen(i0, -1)), P(i0)), d2 = unit(P(i1), P(i1 + runLen(i1, 1)));
  const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
  if (sign * turn < 20 * RAD) return null;
  const X = lineX(P(i0), d1, P(i1), d2);
  if (!X || X.t < -sp || X.s > sp) return null;
  // where the offset of the corner itself lies
  const e = bl > 1e-6 ? (dirS * Math.abs(mPx)) / (sharp ? Math.sin(half) : 1) : 0;
  return { i0, i1, X: X.x, E: [c.c[0] + bx * e, c.c[1] + by * e], tolPx: 0.4 * mm + rcPx * (1 / Math.cos(Math.min(th, 160 * RAD) / 2) - 1), d1, d2, turn };
}

/**
 * A corner point may lie up to one step behind the kept vertex before it (or beyond the one after it): the line would run on and
 * come back, a spur as long as that step. Beyond Master the span gives way instead. Returns the span [i0, i1] to replace.
 */
function giveWay(w: WRing, i0: number, i1: number, X: Vec2, d1: Vec2, d2: Vec2, ctx: StageCtx): [number, number] {
  if (!ctx.p.fineTips) return [i0, i1];
  const P = (i: number) => w.pts[wrap(i, w.pts.length)];
  const behind = (p: Vec2, q: Vec2, d: Vec2) => (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1] <= 0;
  for (let k = 0; k < 3 && behind(P(i0), X, d1); k++) i0--;
  for (let k = 0; k < 3 && behind(X, P(i1), d2); k++) i1++;
  return [i0, i1];
}

/** Step 2: convex corners -> one mitre (MITRE) or a flat at D_max (two FLATs). */
function cornerStage(w: WRing, job: RingJob, ctx: StageCtx): WRing {
  const n = w.pts.length;
  if (n < 8) return w;
  const mm = ctx.pxPerMm, sp = ctx.spPx;
  const hash = new PointHash(w.pts, Math.max(1, mm));
  const own = new SegGrid([w.pts], Math.max(2, 2 * mm));
  const used = new Uint8Array(n);
  const mods: Mod[] = [];
  const accepted: Vec2[][] = [];
  const dMax = mitreLimitMm(job.marginMm, ctx.p) * mm;
  for (const c of job.corners) {
    if (c.turn < 25 * RAD) continue;
    const fit = fitCorner(w, hash, c, job, ctx);
    if (!fit) continue;
    const { X, d1, d2 } = fit;
    const [i0, i1] = giveWay(w, fit.i0, fit.i1, X, d1, d2, ctx);
    if (!spanFree(used, i0, i1)) continue;
    const A = w.pts[wrap(i0, n)], B = w.pts[wrap(i1, n)];
    const ins: Ins[] = [];
    const tdeg = fit.turn * DEG;
    const dM = Math.hypot(X[0] - c.c[0], X[1] - c.c[1]);
    if (dM <= dMax) {
      linePts(A, X, sp, PK_RUN, ins);
      ins.push({ p: X, kind: PK_MITRE, turn: tdeg });
      linePts(X, B, sp, PK_RUN, ins);
    } else {
      const bx = (X[0] - c.c[0]) / dM, by = (X[1] - c.c[1]) / dM;
      const tb1 = d1[0] * bx + d1[1] * by, tb2 = d2[0] * bx + d2[1] * by;
      if (!(tb1 > 1e-3) || !(tb2 < -1e-3)) continue;
      const s1 = (dMax - ((A[0] - c.c[0]) * bx + (A[1] - c.c[1]) * by)) / tb1;
      const s2 = (dMax - ((B[0] - c.c[0]) * bx + (B[1] - c.c[1]) * by)) / tb2;
      if (s1 < 0 || s2 > 0) continue;
      const F1: Vec2 = [A[0] + d1[0] * s1, A[1] + d1[1] * s1], F2: Vec2 = [B[0] + d2[0] * s2, B[1] + d2[1] * s2];
      linePts(A, F1, sp, PK_RUN, ins);
      ins.push({ p: F1, kind: PK_FLAT, turn: tdeg });
      linePts(F1, F2, sp, PK_RUN, ins);
      ins.push({ p: F2, kind: PK_FLAT, turn: tdeg });
      linePts(F2, B, sp, PK_RUN, ins);
    }
    const a = wrap(i0, n), b = wrap(i1, n);
    if (modCrosses(w, own, ctx, a, b, ins, accepted)) continue;
    mods.push({ a, b, ins });
    accepted.push([A, ...ins.map((x) => x.p), B]);
    markUsed(used, i0, i1);
  }
  return applyMods(w, mods);
}
/**
 * Step 2b (blind-judge F3): a convex arc of radius ~ the margin (.6-1.6 m) turning >= 20 deg is the field's offset of
 * a corner the corner stage did not catch (traced outlines, slightly rounded subject corners). Nobody steers scissors
 * round a 2 mm arc at a tree tip: two straight cuts meet there (a mitre), or a flat cut at D_max.
 */
function roundTipStage(w: WRing, job: RingJob, ctx: StageCtx): WRing {
  const n = w.pts.length;
  const m = job.marginMm;
  if (n < 12 || job.hole || !(m >= 0.4)) return w;
  const mm = ctx.pxPerMm, sp = ctx.spPx;
  const rLo = 0.6 * m * mm, rHi = 1.6 * m * mm;
  const own = new SegGrid([w.pts], Math.max(2, 2 * mm));
  const mods: Mod[] = [];
  const accepted: Vec2[][] = [];
  const dMax = mitreLimitMm(m, ctx.p) * mm;
  const P = (i: number) => w.pts[wrap(i, n)];
  const unit = (a: Vec2, b: Vec2): Vec2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  // per-vertex local radius over +-1 step (px; + convex)
  const onArc = new Uint8Array(n);
  const tv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (w.kind[i] !== PK_RUN) continue;
    const t = turnK(w.pts, i, 1);
    tv[i] = t;
    if (t <= 1e-3) continue;
    const L = 0.5 * (Math.hypot(P(i + 1)[0] - P(i)[0], P(i + 1)[1] - P(i)[1]) + Math.hypot(P(i)[0] - P(i - 1)[0], P(i)[1] - P(i - 1)[1]));
    const r = L / t;
    if (r >= rLo && r <= rHi) onArc[i] = 1;
  }
  // start the scan at a vertex off any arc
  let s0 = -1;
  for (let i = 0; i < n; i++)
    if (!onArc[i]) {
      s0 = i;
      break;
    }
  if (s0 < 0) return w;
  const kRun = Math.max(2, Math.round((1 * mm) / sp));
  for (let j = 1; j <= n; j++) {
    const i = s0 + j;
    if (!onArc[wrap(i, n)]) continue;
    let e = i;
    while (e + 1 < s0 + n && onArc[wrap(e + 1, n)]) e++;
    j = e - s0;
    let T = 0;
    for (let k = i; k <= e; k++) T += tv[wrap(k, n)];
    if (T < 20 * RAD || e - i > n / 3) continue;
    let i0 = i - 1, i1 = e + 1;
    let A = P(i0), B = P(i1);
    const d1 = unit(P(i0 - kRun), A), d2 = unit(B, P(i1 + kRun));
    const X = lineX(A, d1, B, d2);
    if (!X || X.t < -sp || X.s > sp) continue;
    [i0, i1] = giveWay(w, i0, i1, X.x, d1, d2, ctx);
    A = P(i0);
    B = P(i1);
    const M = P((i0 + i1) >> 1);
    const ub = unit(M, X.x);
    const cosH = Math.cos(Math.min(T, 170 * RAD) / 2);
    // How far the two cuts meet from the subject's corner. The bend of the arc tells it, but not for a needle: there the sides are nearly
    // parallel, a degree of error puts the meeting point metres away, and only the arc itself still tells where the corner is.
    const bent = (m * mm) / Math.max(0.05, cosH), seen = Math.hypot(X.x[0] - M[0], X.x[1] - M[1]) + m * mm;
    const dM = seen - bent > m * mm ? seen : bent;
    const C: Vec2 = [X.x[0] - ub[0] * dM, X.x[1] - ub[1] * dM];
    const tdeg = T * DEG;
    const ins: Ins[] = [];
    if (dM <= dMax) {
      linePts(A, X.x, sp, PK_RUN, ins);
      ins.push({ p: X.x, kind: PK_MITRE, turn: tdeg });
      linePts(X.x, B, sp, PK_RUN, ins);
    } else {
      const tb1 = d1[0] * ub[0] + d1[1] * ub[1], tb2 = d2[0] * ub[0] + d2[1] * ub[1];
      if (!(tb1 > 1e-3) || !(tb2 < -1e-3)) continue;
      const s1 = (dMax - ((A[0] - C[0]) * ub[0] + (A[1] - C[1]) * ub[1])) / tb1;
      const s2 = (dMax - ((B[0] - C[0]) * ub[0] + (B[1] - C[1]) * ub[1])) / tb2;
      if (s1 < 0 || s2 > 0) continue;
      const F1: Vec2 = [A[0] + d1[0] * s1, A[1] + d1[1] * s1], F2: Vec2 = [B[0] + d2[0] * s2, B[1] + d2[1] * s2];
      linePts(A, F1, sp, PK_RUN, ins);
      ins.push({ p: F1, kind: PK_FLAT, turn: tdeg });
      linePts(F1, F2, sp, PK_RUN, ins);
      ins.push({ p: F2, kind: PK_FLAT, turn: tdeg });
      linePts(F2, B, sp, PK_RUN, ins);
    }
    const a = wrap(i0, n), b = wrap(i1, n);
    if (modCrosses(w, own, ctx, a, b, ins, accepted)) continue;
    mods.push({ a, b, ins });
    accepted.push([A, ...ins.map((x) => x.p), B]);
  }
  return applyMods(w, mods);
}

/**
 * Step 3: thin protrusions. A tip whose width c(d) (chord between the points d before and after it along the ring) is
 * below spike for every d <= 2 spike is blunted by a flat where its width reaches .5 spike, provided the flat stays
 * in the waste (it never cuts into the subject).
 */
function spikeStage(w: WRing, job: RingJob, ctx: StageCtx): WRing {
  const n = w.pts.length;
  if (n < 12) return w;
  const mm = ctx.pxPerMm, sp = ctx.spPx;
  const spike = ctx.p.spike * mm;
  const A = arcs(w.pts);
  if (A[n] < 6 * spike) return w;
  // candidate tips: MITREs and sharp convex vertices (turn over +-max(.5 mm, 2 sp) >= 90 deg)
  const kq = Math.max(1, Math.round(Math.max(0.5 * mm, 2 * sp) / sp));
  const cands: number[] = [];
  for (let i = 0; i < n; i++) {
    if (w.kind[i] === PK_MITRE) {
      cands.push(i);
      continue;
    }
    if (w.kind[i] !== PK_RUN) continue;
    const a = w.pts[wrap(i - kq, n)], c = w.pts[i], b = w.pts[wrap(i + kq, n)];
    const ax = c[0] - a[0], ay = c[1] - a[1], bx = b[0] - c[0], by = b[1] - c[1];
    const t = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    if (t < 90 * RAD) continue;
    let isMax = true;
    for (let d = -kq; d <= kq && isMax; d++) {
      if (!d) continue;
      const j = wrap(i + d, n);
      const a2 = w.pts[wrap(j - kq, n)], c2 = w.pts[j], b2 = w.pts[wrap(j + kq, n)];
      const t2 = Math.atan2((c2[0] - a2[0]) * (b2[1] - c2[1]) - (c2[1] - a2[1]) * (b2[0] - c2[0]), (c2[0] - a2[0]) * (b2[0] - c2[0]) + (c2[1] - a2[1]) * (b2[1] - c2[1]));
      if (t2 > t || (t2 === t && d < 0)) isMax = false;
    }
    if (isMax) cands.push(i);
  }
  if (!cands.length) return w;
  const own = new SegGrid([w.pts], Math.max(2, 2 * mm));
  const used = new Uint8Array(n);
  const mods: Mod[] = [];
  const accepted: Vec2[][] = [];
  // (one look per plan vertex can miss how fast a point widens and cut a good one flat, at twice the width meant)
  const step = ctx.p.fineTips ? spike / 20 : Math.max(sp, spike / 20);
  for (const t of cands) {
    const at = A[t];
    let dStar = -1, thin = true;
    for (let d = step; d <= 2 * spike; d += step) {
      const pa = pointAtArc(w.pts, A, at - d).p, pb = pointAtArc(w.pts, A, at + d).p;
      const c = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      if (c >= spike) {
        thin = false;
        break;
      }
      if (dStar < 0 && c >= 0.5 * spike) dStar = d;
    }
    if (!thin || dStar < 0) continue;
    const Pa = pointAtArc(w.pts, A, at - dStar), Pb = pointAtArc(w.pts, A, at + dStar);
    // a paper protrusion: the tip lies right of the chord a -> b (the path bulges toward the waste)
    const tip = w.pts[t];
    const cr = (Pb.p[0] - Pa.p[0]) * (tip[1] - Pa.p[1]) - (Pb.p[1] - Pa.p[1]) * (tip[0] - Pa.p[0]);
    if (cr >= 0) continue;
    // the flat stays in the waste
    let clear = true;
    for (let s = 0; s <= 6 && clear; s++) {
      const u = s / 6;
      if (!(job.floorAt(Pa.p[0] + (Pb.p[0] - Pa.p[0]) * u, Pa.p[1] + (Pb.p[1] - Pa.p[1]) * u) > 0)) clear = false;
    }
    if (!clear) continue;
    const a = Pa.i, b = wrap(Pb.i + 1, n);
    const span0 = a, span1 = a + wrap(b - a, n);
    if (wrap(b - a, n) < 2 || wrap(b - a, n) > n / 2 || !spanFree(used, span0, span1)) continue;
    const ins: Ins[] = [];
    const tdeg = (w.turn[t] || 0) || 120;
    linePts(w.pts[a], Pa.p, sp, PK_RUN, ins);
    ins.push({ p: Pa.p, kind: PK_FLAT, turn: tdeg });
    linePts(Pa.p, Pb.p, sp, PK_RUN, ins);
    ins.push({ p: Pb.p, kind: PK_FLAT, turn: tdeg });
    linePts(Pb.p, w.pts[b], sp, PK_RUN, ins);
    if (modCrosses(w, own, ctx, a, b, ins, accepted)) continue;
    mods.push({ a, b, ins });
    accepted.push([w.pts[a], ...ins.map((x) => x.p), w.pts[b]]);
    markUsed(used, span0, span1);
  }
  return applyMods(w, mods);
}

interface Notch {
  /** Mouth vertex indices, unwrapped (a < b, b may exceed n). */
  a: number;
  b: number;
  wPx: number;
  hPx: number;
}

/**
 * Bitangent notches of the chain c0..c1 (unwrapped indices): walks a rope along the waste side of the chain; from
 * each rope vertex the next is the farthest vertex j that sees every vertex in between on its paper side (angle
 * record, the angular spread stays below pi) and is a tangent point (the chain turns back after it). A start that
 * is not a rope vertex must be a tangent point too, so a plain concave corner is never a notch. Mouths >= wLimPx are
 * not reported (they are entered anyway).
 */
function scanNotches(pts: readonly Vec2[], A: Float64Array, c0: number, c1: number, wLimPx: number, aLimPx: number, minDepthPx: number, out: Notch[], inside = false, minAspect = 0): void {
  const n = pts.length;
  // the chain c0 - 1 .. c1 + 1 unwrapped into flat arrays (local index = unwrapped index - c0 + 1)
  const m = c1 - c0 + 3;
  const X = new Float64Array(m), Y = new Float64Array(m), AR = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const u = c0 - 1 + k, w = ((u % n) + n) % n;
    X[k] = pts[w][0];
    Y[k] = pts[w][1];
    AR[k] = A[w] + Math.floor(u / n) * A[n];
  }
  const L0 = 1 - c0;
  const wl2 = wLimPx * wLimPx;
  // inside a pocket: a chord spanning (nearly) the whole pocket is the pocket itself, not a notch in it
  const a0 = AR[L0 + c0], a1 = AR[L0 + c1];
  const chainArc = a1 - a0;
  const nearlyParent = (i: number, j: number): boolean => inside && AR[L0 + i] - a0 < 0.1 * chainArc && a1 - AR[L0 + j] < 0.1 * chainArc;
  // angles as "diamond angles" (0..4 for 0..2 pi): monotone in the true angle, and a half turn is exactly 2, so the
  // record and spread tests below are the same as with atan2, without the cost
  const dAng = (dx: number, dy: number): number =>
    dy >= 0 ? (dx >= 0 ? dy / (dx + dy) : 1 - dx / (dy - dx)) : dx < 0 ? 2 - dy / (-dx - dy) : 3 + dx / (dx - dy);
  let i = c0, rope = true;
  while (i < c1 - 1) {
    const li = L0 + i;
    const pix = X[li], piy = Y[li], ppx = X[li - 1], ppy = Y[li - 1];
    let best = -1;
    let phi = 0, prevAng = 0, minPhi = Infinity, maxPhi = -Infinity, has = false;
    const ai = AR[li];
    for (let j = i + 1; j <= c1; j++) {
      const lj = L0 + j;
      const dx = X[lj] - pix, dy = Y[lj] - piy;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-12) continue;
      const ang = dAng(dx, dy);
      if (!has) {
        phi = 0;
        has = true;
      } else {
        let dA = ang - prevAng;
        if (dA > 2) dA -= 4;
        else if (dA < -2) dA += 4;
        phi += dA;
      }
      prevAng = ang;
      if (phi <= minPhi + 1e-9 && maxPhi - phi <= 2) {
        if (j > i + 1 && d2 < wl2 && !nearlyParent(i, j)) {
          // tangent at j: the next vertex turns back (counter-clockwise of this direction)
          const crN = dx * (Y[lj + 1] - piy) - dy * (X[lj + 1] - pix);
          const crP = dx * (ppy - piy) - dy * (ppx - pix);
          if (crN > 0 && (rope || crP >= 0)) best = j;
        }
      }
      if (phi < minPhi) minPhi = phi;
      if (phi > maxPhi) maxPhi = phi;
      if (maxPhi - minPhi > 4) break;
      if (AR[lj] - ai > aLimPx) break;
    }
    if (best > 0) {
      const lb = L0 + best;
      const dx = X[lb] - pix, dy = Y[lb] - piy;
      const L = Math.hypot(dx, dy) || 1;
      let h = 0;
      for (let k = i + 1; k < best; k++) {
        const d = (dx * (Y[L0 + k] - piy) - dy * (X[L0 + k] - pix)) / L;
        if (d > h) h = d;
      }
      if (h >= minDepthPx && h >= minAspect * L) {
        out.push({ a: i, b: best, wPx: L, hPx: h });
        i = best;
        rope = true;
        continue;
      }
      // a shallow rope edge: nothing under it is a notch either; go on from its far end (a rope vertex)
      if (rope && h < minDepthPx) {
        i = best;
        continue;
      }
    }
    i++;
    rope = false;
  }
}

/**
 * Step 4: pockets. Outer rings: the convex-hull pockets (level 1), then bitangent notches inside entered pockets
 * (levels 2, 3). Hole rings: bitangent notches of the whole ring (level 1). Per pocket (mouth w, depth h):
 * h < slack bridge; w >= W_rough enter; gapMin <= w < W_rough enter with p = refine x .7^(level-1) (seeded by the
 * mouth's arc position; both shoulders marked) else bridge; w < gapMin bridge. Chords are bowed (sagitta
 * U(.01, .03) w, seeded sign); a chord that would cross a ring enters the pocket instead.
 */
function pocketStage(w: WRing, job: RingJob, ctx: StageCtx, ringSeed: number): WRing {
  const n = w.pts.length;
  if (n < 8) return w;
  const mm = ctx.pxPerMm, sp = ctx.spPx, P0 = ctx.p;
  const A = arcs(w.pts);
  const minDepth = Math.max(0.05 * mm, 0.25 * sp);
  const own = new SegGrid([w.pts], Math.max(2, 2 * mm));
  const mods: Mod[] = [];
  const accepted: Vec2[][] = [];
  const sClass = hash32(ctx.lookSeed, 0x7e0), sBow = hash32(ringSeed, 0x7b0);
  const P = (i: number) => w.pts[wrap(i, n)];
  const arcMm = (i: number) => A[wrap(i, n)] / mm;
  const aLim = Math.max(4 * P0.wRough, 40) * mm;

  const markEntered = (nt: Notch, shoulders: boolean) => {
    const pa = P(nt.a), pb = P(nt.b);
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    const L = Math.hypot(dx, dy) || 1;
    for (let k = nt.a + 1; k < nt.b; k++) {
      const q = P(k), kk = wrap(k, n);
      const d = (dx * (q[1] - pa[1]) - dy * (q[0] - pa[0])) / L;
      if (d / mm > w.pocket[kk]) w.pocket[kk] = d / mm;
      if (d >= 0.75 * nt.hPx) w.bottom[kk] = 1;
    }
    if (shoulders) {
      if (w.kind[wrap(nt.a, n)] === PK_RUN) w.kind[wrap(nt.a, n)] = PK_SHOULDER;
      if (w.kind[wrap(nt.b, n)] === PK_RUN) w.kind[wrap(nt.b, n)] = PK_SHOULDER;
    }
  };

  const bridge = (nt: Notch): boolean => {
    const a = wrap(nt.a, n), b = wrap(nt.b, n);
    const pa = P(nt.a), pb = P(nt.b);
    const u1 = hashU01(arcSeed(sBow, arcMm(nt.a), 1), 1), u2 = hashU01(arcSeed(sBow, arcMm(nt.a), 1), 2);
    const sag = (0.01 + 0.02 * u1) * nt.wPx * (u2 < 0.5 ? 1 : -1);
    const L = nt.wPx || 1;
    // left normal of the chord (toward the paper / into the pocket)
    const lx = -(pb[1] - pa[1]) / L, ly = (pb[0] - pa[0]) / L;
    for (const s of [sag, -sag, 0]) {
      const ins: Ins[] = [];
      const cnt = Math.max(1, Math.round(L / sp));
      for (let i = 1; i < cnt; i++) {
        const t = i / cnt, o = s * 4 * t * (1 - t);
        ins.push({ p: [pa[0] + (pb[0] - pa[0]) * t + lx * o, pa[1] + (pb[1] - pa[1]) * t + ly * o], kind: PK_CHORD });
      }
      if (modCrosses(w, own, ctx, a, b, ins, accepted)) continue;
      mods.push({ a, b, ins });
      accepted.push([pa, ...ins.map((x) => x.p), pb]);
      return true;
    }
    return false;
  };

  const visit = (nt: Notch, level: number) => {
    const wMm = nt.wPx / mm, hMm = nt.hPx / mm;
    // a dip this shallow is a straight cut either way: no chord, nothing inside
    if (hMm < 0.15) return;
    let enter: 'no' | 'yes' | 'refine' = 'no';
    if (hMm < P0.slack) enter = 'no';
    else if (P0.letters) enter = hashU01(hash32(sBow, Math.round(arcMm(nt.a))), 7) < P0.letterSkip ? 'no' : 'refine';
    else if (wMm >= P0.wRough) enter = 'yes';
    else if (wMm >= P0.gapMin) {
      // deeper levels are skipped more often; small work (lettering) goes into every notch it can
      const p = P0.smallWork ? P0.refine : P0.refine * Math.pow(0.7, level - 1);
      // one decision per pocket size class (.5 mm in width and depth) for the whole look (F7): the same hand treats
      // the same notch the same way on every tier, letter and copy, instead of a coin toss per notch
      const u = hashU01(hash32(sClass, Math.round(wMm / 0.5) * 997 + Math.round(hMm / 0.5)), level);
      enter = u < p ? 'refine' : 'no';
    }
    if (enter === 'no' && bridge(nt)) return;
    markEntered(nt, enter === 'refine');
    if (level >= 3) return;
    const sub: Notch[] = [];
    // every notch inside (wide ones too: they are entered, and their bottoms get the V points)
    scanNotches(w.pts, A, nt.a, nt.b, Infinity, aLim, minDepth, sub, true);
    for (const s of sub) visit(s, level + 1);
  };

  const top: Notch[] = [];
  if (!job.hole) {
    const h = hullIndices(w.pts).sort((x, y) => x - y);
    for (let k = 0; k < h.length; k++) {
      const a = h[k], b0 = h[(k + 1) % h.length];
      const b = k + 1 < h.length ? b0 : b0 + n;
      if (b - a < 2) continue;
      const pa = P(a), pb = P(b);
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
      const L = Math.hypot(dx, dy) || 1;
      let hh = 0;
      for (let i = a + 1; i < b; i++) {
        const q = P(i);
        const d = (dx * (q[1] - pa[1]) - dy * (q[0] - pa[0])) / L;
        if (d > hh) hh = d;
      }
      if (hh >= minDepth) top.push({ a, b, wPx: L, hPx: hh });
    }
  } else {
    // a hole: start the cyclic scan at the most convex (paper) vertex
    let s0 = 0, bt = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = P(i - 1), c = P(i), b = P(i + 1);
      const t = Math.atan2((c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0]), (c[0] - a[0]) * (b[0] - c[0]) + (c[1] - a[1]) * (b[1] - c[1]));
      if (t > bt + 1e-9) {
        bt = t;
        s0 = i;
      }
    }
    // every arc of a hole bulges into the paper: only a finger (deeper than ~.6 x its mouth, under .45 of the ring)
    // is a pocket; a round side is cut round (its facets are the executor's)
    scanNotches(w.pts, A, s0, s0 + n, P0.wRough * mm, Math.min(aLim, 0.45 * A[n]), minDepth, top, false, 0.6);
  }
  for (const nt of top) visit(nt, 1);
  const out = applyMods(w, mods);
  // a hole never collapses because of its pockets
  if (job.hole && Math.abs(signedArea(out.pts)) < 0.5 * Math.abs(signedArea(w.pts))) return w;
  return out;
}

/**
 * Step 5: concave subject corners. Where the plan follows a concave corner it gets a V point (re-sharpening a
 * closing fillet at an entered pocket bottom, and every hole corner); a kid's closing fillet elsewhere becomes a
 * chord across the corner.
 */
function vStage(w: WRing, job: RingJob, ctx: StageCtx): WRing {
  const n = w.pts.length;
  if (n < 8) return w;
  const mm = ctx.pxPerMm, sp = ctx.spPx;
  const hash = new PointHash(w.pts, Math.max(1, mm));
  const own = new SegGrid([w.pts], Math.max(2, 2 * mm));
  const used = new Uint8Array(n);
  const mods: Mod[] = [];
  const accepted: Vec2[][] = [];
  const rcPx = Math.max(0, job.closeMm) * mm;
  const A = arcs(w.pts);
  for (const c of job.corners) {
    if (c.turn > -25 * RAD) continue;
    const fit = fitCorner(w, hash, c, job, ctx);
    if (!fit) continue;
    const { i0, i1 } = fit;
    if (!spanFree(used, i0, i1)) continue;
    // in a narrow wedge the two runs are nearly parallel and cross far beyond the corner (the counter of a Q, between the wall and
    // the tail, ran out through the stroke): the point stays at the corner
    const far = Math.hypot(fit.X[0] - fit.E[0], fit.X[1] - fit.E[1]), kX = far > fit.tolPx && Math.abs(fit.turn) > 120 * RAD ? fit.tolPx / far : 1;
    const X: Vec2 = kX < 1 ? [fit.E[0] + (fit.X[0] - fit.E[0]) * kX, fit.E[1] + (fit.X[1] - fit.E[1]) * kX] : fit.X;
    let skip = false, bottom = false;
    for (let i = i0; i <= i1; i++) {
      const k = w.kind[wrap(i, n)];
      if (k === PK_CHORD || k === PK_MITRE || k === PK_FLAT || k === PK_V) skip = true;
      if (w.bottom[wrap(i, n)]) bottom = true;
    }
    if (skip) continue;
    const Ap = w.pts[wrap(i0, n)], Bp = w.pts[wrap(i1, n)];
    let spanArc = A[wrap(i1, n)] - A[wrap(i0, n)];
    if (spanArc < 0) spanArc += A[n];
    const ins: Ins[] = [];
    const sharpen = job.hole || job.local || bottom || spanArc < 0.5 * mm + 2 * sp || rcPx <= 0;
    if (sharpen) {
      linePts(Ap, X, sp, PK_RUN, ins);
      ins.push({ p: X, kind: PK_V, turn: fit.turn * DEG });
      linePts(X, Bp, sp, PK_RUN, ins);
    } else linePts(Ap, Bp, sp, PK_CHORD, ins);
    const a = wrap(i0, n), b = wrap(i1, n);
    if (modCrosses(w, own, ctx, a, b, ins, accepted)) continue;
    mods.push({ a, b, ins });
    accepted.push([Ap, ...ins.map((x) => x.p), Bp]);
    markUsed(used, i0, i1);
  }
  return applyMods(w, mods);
}
/** Step 8: annotations. */
function annotate(w: WRing, job: RingJob, ctx: StageCtx, rank: number): PlanRing {
  const n = w.pts.length;
  const mm = ctx.pxPerMm;
  const A = arcs(w.pts);
  const arcMm = new Float64Array(n);
  for (let i = 0; i < n; i++) arcMm[i] = A[i] / mm;
  const radiusMm = new Float32Array(n), awkward = new Float32Array(n), floorMm = new Float32Array(n), turnDeg = new Float32Array(n);
  const kind = new Uint8Array(n);
  const k = Math.max(1, Math.round(Math.max(mm, 2 * ctx.spPx) / Math.max(1e-6, A[n] / n)));
  const half = 0.5 * ctx.sizeMm * mm;
  const ga = ctx.grainAngle;
  for (let i = 0; i < n; i++) {
    kind[i] = w.kind[i];
    turnDeg[i] = w.kind[i] === PK_MITRE || w.kind[i] === PK_FLAT || w.kind[i] === PK_V ? w.turn[i] : 0;
    const a = w.pts[wrap(i - k, n)], c = w.pts[i], b = w.pts[wrap(i + k, n)];
    const ax = c[0] - a[0], ay = c[1] - a[1], bx = b[0] - c[0], by = b[1] - c[1];
    const t = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    const L = (Math.hypot(ax, ay) + Math.hypot(bx, by)) / mm;
    const R = t > 1e-3 ? L / t : Infinity;
    radiusMm[i] = n >= 2 * k + 1 ? R : Infinity;
    // awkwardness
    const tight = Number.isFinite(R) ? clamp01((1.5 * ctx.p.rMin) / Math.max(1e-3, R)) : 0;
    const pocket = job.local || job.hole ? 1 : w.pocket[i] / (w.pocket[i] + 10);
    const reach = half > 0 ? clamp01(Math.hypot(c[0] - ctx.pieceCentroid[0], c[1] - ctx.pieceCentroid[1]) / half) : 0;
    const e = w.pts[wrap(i + 1, n)], d = w.pts[wrap(i - 1, n)];
    const edge = Math.atan2(e[1] - d[1], e[0] - d[0]);
    const across = Math.abs(Math.sin(edge - ga)) * ctx.anisotropy;
    awkward[i] = clamp01(0.45 * tight + 0.25 * pocket + 0.2 * reach + 0.1 * across);
    floorMm[i] = clamp(job.floorAt(c[0], c[1]), -100, 100);
  }
  return { pts: w.pts, kind, turnDeg, radiusMm, awkward, floorMm, arcMm, rank };
}

/**
 * A small child's letter (lettering below ladder .4): straight lazy cuts across a stretch of the outline (an arm end or
 * a corner lopped off, a dip bridged) and now and then a snip into a stroke. Sizes follow the stroke width.
 */
function childCuts(w: WRing, ctx: StageCtx, seed: number): WRing {
  const n = w.pts.length;
  if (n < 24) return w;
  const mm = ctx.pxPerMm, mess = ctx.p.letterMess, stroke = ctx.strokeMm * mm;
  const A = arcs(w.pts);
  const at = (arc: number): number => {
    let i = 0;
    while (i < n - 1 && A[i + 1] <= arc) i++;
    return i;
  };
  let pts: Vec2[] = w.pts.map((q) => [q[0], q[1]] as Vec2);
  const cuts = Math.floor(3.5 * mess + hashU01(seed, 0));
  for (let c = 0; c < cuts; c++) {
    const a = Math.floor(hashU01(seed, 10 + c) * n);
    const span = (0.8 + 1.2 * hashU01(seed, 20 + c)) * stroke;
    const b = at((A[a] + span) % A[n]);
    const len = (b - a + n) % n;
    if (len < 3 || len > n / 4) continue;
    const pa = pts[a], pb = pts[b];
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L = Math.hypot(dx, dy) || 1;
    let far = 0;
    for (let k = 1; k < len; k++) {
      const q = pts[(a + k) % n];
      far = Math.max(far, Math.abs(dx * (q[1] - pa[1]) - dy * (q[0] - pa[0])) / L);
    }
    if (far > 0.8 * stroke) continue;
    for (let k = 1; k < len; k++) {
      const t = k / len;
      pts[(a + k) % n] = [pa[0] + dx * t, pa[1] + dy * t];
    }
  }
  // a snip into the piece: a narrow V, never through the stroke
  if (hashU01(seed, 1) < 0.6 * mess) {
    const i = Math.floor(hashU01(seed, 2) * n);
    const half = Math.max(1, Math.round((0.5 * mm) / Math.max(1e-6, A[n] / n)));
    const p0 = pts[(i - 4 * half + 4 * n) % n], p1 = pts[(i + 4 * half) % n];
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    // inward = into the paper of an outer ring
    const sign = signedArea(w.pts) > 0 ? 1 : -1;
    const nx = (-(p1[1] - p0[1]) / l) * sign, ny = ((p1[0] - p0[0]) / l) * sign;
    const depth = (0.35 + 0.3 * hashU01(seed, 3)) * stroke;
    pts = pts.map((q, k) => {
      const d = Math.min((k - i + n) % n, (i - k + n) % n);
      const s = d < half ? depth * (1 - d / half) : 0;
      return [q[0] + nx * s, q[1] + ny * s] as Vec2;
    });
  }
  return { ...w, pts };
}

/**
 * Slow unevenness of the paper border: sigma as a share of the margin, by level (kind J). The owner's rule: very uneven at
 * Daycare and Kindergarten, close to even at Weekend crafter, even above, smooth in between.
 */
export const BORDER_SLOW: Level7 = [0.6, 0.6, 0.6, 0.2, 0.08, 0.05, 0.02];
/** The Roughness setting at which BORDER_SLOW holds (the default style's); above it the border gets more uneven, below it less. */
export const BORDER_ROUGH = 0.12;
/** The border stays within these multiples of the margin. */
export const BORDER_MIN = 0.2, BORDER_MAX = 2.2;

/**
 * The slow part of the border error (docs/research/REALISM_GAPS.md G5): people leave a wide border here and hardly any there.
 * Smooth noise with irregular knots 7.5 to 20 mm apart (wavelength 15 to 40 mm). Returns the shift (mm, + outwards) per vertex,
 * limited so that the border stays within BORDER_MIN .. BORDER_MAX x margin (measured to the subject) and so that the two sides
 * of a notch never meet; the limits themselves change gently along the line, so no kink appears where one takes hold.
 */
function slowBorder(pts: readonly Vec2[], A: ArrayLike<number>, nrmOut: (i: number) => Vec2, job: RingJob, sigma: number, mm: number, seed: number): Float64Array {
  const n = pts.length, m = job.marginMm, L = A[n] / mm;
  const s = hash32(seed, 0x51b7);
  const at: number[] = [0];
  for (let k = 0; at[k] < L && k < 400; k++) at.push(at[k] + 7.5 + 12.5 * hashU01(s, 2 * k));
  let nk = at.length - 1;
  if (nk < 3) {
    nk = 3;
    at.length = 0;
    for (let k = 0; k <= 3; k++) at.push(k);
  }
  const sc = L / at[nk];
  const val = (k: number) => {
    const u = hashU01(s, 1000 + 2 * (k % nk)), v = hashU01(s, 1001 + 2 * (k % nk));
    return clamp(Math.sqrt(-2 * Math.log(1 - 0.9999 * u)) * Math.cos(2 * Math.PI * v), -2.2, 2.2);
  };
  const lo = new Float64Array(n), hi = new Float64Array(n), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = pts[i], nv = nrmOut(i);
    const b = job.floorAt(p[0], p[1]);
    lo[i] = Math.min(0, BORDER_MIN * m - b);
    let free = 0;
    for (let d = 0.4; d <= BORDER_MAX * m + 0.8; d += 0.4) {
      if (job.floorAt(p[0] + nv[0] * d * mm, p[1] + nv[1] * d * mm) < b + 0.7 * d) break;
      free = d;
    }
    hi[i] = Math.max(0, Math.min(BORDER_MAX * m - b, free - 0.6));
  }
  const ds = L / n;
  for (let q = 0; q < 2 * n; q++) {
    const i = q % n, j = (i + 1) % n, a = n - 1 - i, b = (a + 1) % n;
    hi[j] = Math.min(hi[j], hi[i] + 0.35 * ds);
    lo[j] = Math.max(lo[j], lo[i] - 0.35 * ds);
    hi[a] = Math.min(hi[a], hi[b] + 0.35 * ds);
    lo[a] = Math.max(lo[a], lo[b] - 0.35 * ds);
  }
  for (let i = 0, k = 0; i < n; i++) {
    const x = A[i] / mm / sc;
    while (k + 1 < nk && at[k + 1] <= x) k++;
    const f = clamp01((x - at[k]) / (at[k + 1] - at[k])), t = f * f * (3 - 2 * f);
    out[i] = clamp((val(k) * (1 - t) + val(k + 1) * t) * sigma * m * 1.2, lo[i], hi[i]);
  }
  return out;
}

/**
 * Blind-judge F3: nobody holds a margin constant. Below Master the planned margin wanders by a smooth error
 * (value noise, knots every ~5 mm, sigma .3 / .3 / .3 / .25 / .18 / .18 / .15 mm over the plan levels, x h, x m / .5
 * up to m = .5), never more than .3 m or .4 mm, along the plan normal; corners, V points, chords and lettering (m < .5)
 * stay on the plan. Outer rings only; the floor is re-annotated after. The slow part (slowBorder) moves every vertex,
 * corners too, or they would stick out of a border that narrows beside them; from Weekend crafter up only a trace is left.
 */
function marginWander(w: WRing, job: RingJob, ctx: StageCtx, seed: number): WRing {
  const m = job.marginMm;
  const h = clamp01(ctx.human);
  if (job.hole || !(m >= 0.5) || h <= 0) return w;
  const n = w.pts.length;
  if (n < 12) return w;
  const mm = ctx.pxPerMm;
  const sigma = ctx.ladder >= 0.75 ? 0 : atLevel(ctx.ladder, [0.3, 0.3, 0.3, 0.25, 0.18, 0.18, 0.15]) * h * clamp01(m / 0.5);
  const cap = Math.min(0.3 * m, 0.4);
  const slow = ctx.lettering ? 0 : skillRow('J', ctx.ladder, BORDER_SLOW) * h * Math.sqrt(roughFactor(ctx.rough) / roughFactor(BORDER_ROUGH));
  if (!(sigma > 0.005) && !(slow > 0.005)) return w;
  const A = arcs(w.pts);
  const knot = 5 * mm;
  const s = hash32(seed, 0x3a26);
  const nk = Math.max(3, Math.round(A[n] / knot));
  const kl = A[n] / nk;
  const val = (i: number) => 2 * hashU01(s, ((i % nk) + nk) % nk) - 1;
  // outward normal sign: the vertex with the largest x has its outward normal pointing to +x
  let ix = 0;
  for (let i = 1; i < n; i++) if (w.pts[i][0] > w.pts[ix][0]) ix = i;
  const nrm = (i: number): Vec2 => {
    const a = w.pts[wrap(i - 1, n)], b = w.pts[wrap(i + 1, n)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  const sgn = nrm(ix)[0] >= 0 ? 1 : -1;
  let pts: Vec2[] = w.pts.map((q) => [q[0], q[1]] as Vec2);
  if (slow > 0.005) {
    const v = slowBorder(w.pts, A, (i) => { const q = nrm(i); return [sgn * q[0], sgn * q[1]]; }, job, slow, mm, seed);
    // (where the moved line would cross itself or another ring, or come nearer to the picture than the least border, it moves
    // less, in the end not at all)
    const least = w.pts.map((q) => Math.min(0.9 * BORDER_MIN * m, job.floorAt(q[0], q[1]) - 0.01));
    const win = Math.max(1, Math.round((3 * n * mm) / A[n]));
    for (let tries = 0; tries < 7; tries++) {
      const moved = w.pts.map((q, i) => { const nv = nrm(i); return [q[0] + sgn * nv[0] * v[i] * mm, q[1] + sgn * nv[1] * v[i] * mm] as Vec2; });
      const own = new SegGrid([moved], Math.max(2, 2 * mm));
      const bad: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = moved[i], b = moved[(i + 1) % n];
        if (own.crosses(a, b, (_r, q) => q === i || q === (i + 1) % n || q === (i + n - 1) % n) || (ctx.others && ctx.others.crosses(a, b, (r) => r === ctx.jobIndex)) || job.floorAt(a[0], a[1]) < least[i]) bad.push(i);
      }
      if (!bad.length) { pts = moved; break; }
      const keep = new Float64Array(n).fill(1);
      for (const i of bad) for (let d = -win; d <= win; d++) {
        const j = wrap(i + d, n), x = Math.abs(d) / win;
        keep[j] = Math.min(keep[j], (tries < 4 ? 0.5 : 0) + (tries < 4 ? 0.5 : 1) * x * x * (3 - 2 * x));
      }
      for (let i = 0; i < n; i++) v[i] *= keep[i];
    }
  }
  if (!(sigma > 0.005)) return { ...w, pts };
  for (let i = 0; i < n; i++) {
    const kd = w.kind[i];
    if (kd !== PK_RUN && kd !== PK_SHOULDER) continue;
    // fade to 0 within 2 vertices of a corner / chord so they stay where the stages put them
    let near = false;
    for (let d = -2; d <= 2 && !near; d++) {
      const kk = w.kind[wrap(i + d, n)];
      if (kk !== PK_RUN && kk !== PK_SHOULDER) near = true;
    }
    if (near) continue;
    const x = A[i] / kl, i0 = Math.floor(x), f = x - i0;
    const t = f * f * (3 - 2 * f);
    const v = clamp((val(i0) * (1 - t) + val(i0 + 1) * t) * sigma * 1.7, -cap, cap);
    const nv = nrm(i);
    const q: Vec2 = [pts[i][0] + sgn * nv[0] * v * mm, pts[i][1] + sgn * nv[1] * v * mm];
    // (on a border that is already narrow the quick error may not go below the least one)
    if (slow > 0.005 && v < 0 && job.floorAt(q[0], q[1]) < BORDER_MIN * m) continue;
    pts[i] = q;
  }
  return { ...w, pts };
}

/** Nearest point of the subject outline: (x, y, reach px) -> its distance and place (px), or null when nothing lies within reach. */
type NearestOnOutline = (x: number, y: number, reach: number) => { d: number; x: number; y: number } | null;
function nearestOnOutline(rings: readonly Ring[], cell: number): NearestOnOutline {
  const buckets = new Map<string, Vec2[][]>();
  const at = (v: number) => Math.floor(v / cell);
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      for (let j = at(Math.min(a[1], b[1])); j <= at(Math.max(a[1], b[1])); j++)
        for (let k = at(Math.min(a[0], b[0])); k <= at(Math.max(a[0], b[0])); k++) {
          const key = `${k},${j}`, l = buckets.get(key);
          if (l) l.push([a, b]);
          else buckets.set(key, [[a, b]]);
        }
    }
  return (x, y, reach) => {
    let d2 = reach * reach, ox = 0, oy = 0, hit = false;
    for (let j = at(y - reach); j <= at(y + reach); j++)
      for (let k = at(x - reach); k <= at(x + reach); k++)
        for (const [a, b] of buckets.get(`${k},${j}`) ?? []) {
          const dx = b[0] - a[0], dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          const px = a[0] + t * dx, py = a[1] + t * dy, e = (px - x) * (px - x) + (py - y) * (py - y);
          if (e < d2) {
            d2 = e;
            ox = px;
            oy = py;
            hit = true;
          }
        }
    return hit ? { d: Math.sqrt(d2), x: ox, y: oy } : null;
  };
}

/**
 * Beyond Master the border is exactly as wide everywhere. The field it comes from measures between cell centres, so a straight side
 * comes out up to half a cell (0.08 mm) wide or narrow, depending on where it falls on the grid: the foot of a trunk had another
 * border than its sides. Every point of the line moves by its own error; round a corner of the subject the error
 * of one side goes over into that of the next, so that the points keep the shape the corner stages fit.
 */
function evenOut(pts: Vec2[], job: RingJob, near: NearestOnOutline, cellPx: number, mm: number): Vec2[] {
  const n = pts.length, m = job.marginMm * mm;
  const err = new Float64Array(n).fill(NaN);
  const away = (BEND_MM * mm) * (BEND_MM * mm);
  let any = false;
  for (let i = 0; i < n; i++) {
    const h = near(pts[i][0], pts[i][1], m + 2 * cellPx);
    if (!h || Math.abs(m - h.d) > cellPx) continue;
    if (job.corners.some((c) => (c.c[0] - h.x) * (c.c[0] - h.x) + (c.c[1] - h.y) * (c.c[1] - h.y) < away)) continue;
    err[i] = m - h.d;
    any = true;
  }
  if (!any) return pts;
  // round a corner the error of one side goes over into that of the next, without a step (a step is a small corner of its own)
  const fill = Float64Array.from(err);
  const s0 = err.findIndex((v) => Number.isFinite(v));
  for (let s = 1, last = 0; s <= n; s++) {
    if (!Number.isFinite(err[wrap(s0 + s, n)])) continue;
    const a = err[wrap(s0 + last, n)], b = err[wrap(s0 + s, n)];
    for (let k = last + 1; k < s; k++) fill[wrap(s0 + k, n)] = a + (b - a) * clamp01(((k - last) / (s - last) - 0.1) / 0.8);
    last = s;
  }
  return pts.map((q, i) => {
    const a = pts[wrap(i - 1, n)], b = pts[wrap(i + 1, n)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // (outer rings run with the paper on the left: outwards is right of the direction)
    return [q[0] + ((b[1] - a[1]) / l) * fill[i], q[1] - ((b[0] - a[0]) / l) * fill[i]] as Vec2;
  });
}

function planRing(job: RingJob, ctx0: StageCtx, rank: number, seed: number): PlanRing {
  // a small hole gets >= 40 plan vertices, so its facets (P/5 at most) can vary in length (G11 facet-length CV)
  const ctx = job.hole && job.perimPx / 40 < ctx0.spPx ? { ...ctx0, spPx: Math.max(0.05 * ctx0.pxPerMm, job.perimPx / 40) } : ctx0;
  const sp = ctx.spPx;
  let pts = resample(job.pts, sp);
  if (pts.length < 4) pts = job.pts.map((p) => [p[0], p[1]] as Vec2);
  const tolPx = 0.1 * ctx.pxPerMm;
  if (job.near && pts.length >= 12) pts = evenOut(pts, job, job.near, ctx.cellPx, ctx.pxPerMm);
  let w = makeW(pts);
  w = rotateW(w, supportArc(w.pts, arcs(w.pts), ctx.grainAngle, tolPx), sp);
  const rs = hash32(seed, 0x5100 + rank);
  if (w.pts.length >= 8) {
    w = cornerStage(w, job, ctx);
    w = roundTipStage(w, job, ctx);
    w = spikeStage(w, job, ctx);
    w = pocketStage(w, job, ctx, rs);
    w = vStage(w, job, ctx);
    if (!job.hole && ctx.p.letterMess > 0) w = childCuts(w, ctx, hash32(rs, 0x1e79));
    w = marginWander(w, job, ctx, hash32(rs, 0x3a));
    w = rotateW(w, supportArc(w.pts, arcs(w.pts), ctx.grainAngle, tolPx), sp);
  }
  return annotate(w, job, ctx, rank);
}

// ---------------------------------------------------------------------------------------------------------------
// planScissors
// ---------------------------------------------------------------------------------------------------------------

export interface PlanScissorsOptions {
  /** Requested margin m (mm, slider range). */
  marginMm: number;
  /** The piece's cut seed (per copy). */
  seed: number;
  /** look.cut.seed (shared by copies: hole techniques). */
  lookSeed: number;
  ladder: number;
  r: Research;
  human: number;
  physics: number;
  fillHoles: boolean | 'auto';
  featureMm: number;
  bounds?: { x0: number; y0: number; x1: number; y1: number } | null;
  grainAngle: number;
  anisotropy: number;
  /** Sideways pull toward the grain, mm (model/grain.ts grainPullMm); absent or 0 = none. */
  grainPullMm?: number;
  /** look.cut.roughness 0..1 (how uneven the paper border is); absent = BORDER_ROUGH. */
  rough?: number;
  paper: PaperTypeId | string;
}

interface HoleWork {
  h: SubjectHole;
  dec: HoleDecision;
  /** Plan rings of this hole (negative) and of the islands in it (positive). */
  holeRings: Ring[];
  islandRings: Ring[];
  field?: LocalField;
  /** Local field iso (cells) of the hole plan: waste where sdf > iso. */
  iso: number;
  wallFilled: boolean;
}

const smoothLocal = (r: Ring, cellPx: number): Ring => {
  const sp = 0.5 * cellPx;
  const rr = resample(r, sp);
  return rr.length >= 8 ? smoothRing(rr, cellPx, sp) : r;
};

/**
 * The scissors cut plan of one piece (section 4). Returns null for an empty subject. All rings are mask px.
 */
export function planScissors(src: PieceSource, pxPerMm: number, o: PlanScissorsOptions): ScissorsPlan | null {
  let tt = now();
  const mm = pxPerMm;
  const m = o.marginMm;
  const P = scissorsPlanParams(o.ladder, o.r, o.physics, o.featureMm, m, o.seed, !!src.lettering);
  const designed = !!(src.outline && src.outline.length);
  const thicknessMm = getPaperType(o.paper as PaperTypeId)?.thicknessMm ?? 0.1;
  const beta = lerp(P.betaLo, P.betaHi, hashU01(o.seed >>> 0, 0x6265));
  // grid extent: the largest aim margin any beta could give (size bounded by the subject's bounding-box diagonal)
  const b0 = o.bounds;
  const diagMm = b0 ? Math.hypot(b0.x1 - b0.x0, b0.y1 - b0.y0) / mm + 2 * Math.max(0, m) : 100;
  const maxAim = Math.max(m, aimMarginMm(m, Math.max(0, P.betaHi), o.r, diagMm));

  let holes: SubjectHole[] = [];
  let decisions: HoleDecision[] = [];
  let sizeMm = 0;
  let pieceC: Vec2 = [0, 0];
  let mA = m;
  let outlineRings: Ring[] = [];
  let outlineDepth: number[] = [];
  const reg = scissorsRegion(src, pxPerMm, {
    marginMm: m,
    maxAimMarginMm: maxAim,
    cellMm: P.cellMm,
    closeMm: P.closeMm,
    minIslandMm2: P.minIslandMm2,
    featureMm: o.featureMm,
    bounds: o.bounds,
    prepare(g: WorkGrid, cov: Float32Array | null, subject: Ring[]): ScissorsPrepared {
      let t1 = now();
      const outers = subject.filter((r) => signedArea(r) > 0);
      sizeMm = largestFeretMm(outers, mm) + 2 * Math.max(0, m);
      mA = aimMarginMm(m, beta, o.r, sizeMm);
      // the piece's area centroid (holes subtract)
      let sa = 0, sx = 0, sy = 0;
      for (const r of subject) {
        const a = signedArea(r);
        const c = centroid(r);
        sa += a;
        sx += a * c[0];
        sy += a * c[1];
      }
      pieceC = Math.abs(sa) > 1e-9 ? [sx / sa, sy / sa] : [0, 0];
      const dAuto = scissorsAutoHoleMm(o.r, o.physics);
      const minUseful = o.fillHoles === true ? Infinity : o.fillHoles === false ? (designed ? 0.5 : skillRow('P', o.ladder, D_CUTOUT_TRACED)) : dAuto * (designed ? 1 : 1.3);
      holes = findHoles(src, mm, designed ? { minUsefulDiameterMm: minUseful } : { grid: g, cov: cov ?? undefined, traced: subject, minUsefulDiameterMm: minUseful });
      decisions = decideHoles(holes, {
        fillHoles: o.fillHoles,
        ladder: o.ladder,
        r: o.r,
        human: o.human,
        physics: o.physics,
        marginMm: m,
        aimMarginMm: mA,
        lookSeed: o.lookSeed,
        cutSeed: o.seed,
        grainAngle: o.grainAngle,
        pieceCentroid: pieceC,
        thicknessMm,
        pxPerMm: mm,
      });
      // a small child leaves counters in (or hacks only some out)
      if (P.letterSkip > 0) decisions = decisions.map((d, i) => (d.cut && hashU01(hash32(o.seed, 0x1e78), i) < 0.7 * P.letterSkip ? { ...d, cut: false } : d));
      t1 = lap(t1, 'p.holes');
      const prep: ScissorsPrepared = { aimMarginMm: mA };
      if (designed) {
        outlineRings = subject;
        outlineDepth = nestingDepths(subject);
        const cover: Ring[] = subject.filter((_r, i) => outlineDepth[i] === 0);
        if (m < 0)
          holes.forEach((h, i) => {
            if (!decisions[i].cut) return;
            cover.push(h.ring, ...h.islands);
          });
        prep.coverRings = cover;
      } else {
        prep.fillRings = holes.filter((_h, i) => m >= 0 || !decisions[i].cut).map((h) => h.ring);
        // measured holes were re-traced on their local grid (cell <= .25 mm)
        prep.fillSlackPx = 0.3 * mm;
      }
      if (m < 0) prep.keepHoleAt = holes.filter((_h, i) => decisions[i].cut).map((h) => h.interior);
      return prep;
    },
  });
  tt = lap(tt, 'p.region');
  if (!reg || !reg.rings.length) return null;
  const g = reg.g;
  const f = g.f;
  const cellPx = f;
  const spPx = P.spacingMm * mm;
  const globalFloor = (x: number, y: number): number => (-sampleGrid(reg.S, g, x, y, -1e3) * f) / mm;
  const minWin = designed ? 0 : (1.5 * f) / mm;

  // ---- holes planned in their own local grids (m >= 0) ----
  const outerRaw = reg.rings.filter((r) => signedArea(r) > 0);
  const work: HoleWork[] = [];
  let wallFilled = 0;
  holes.forEach((h, i) => {
    const dec = decisions[i];
    if (!dec.cut || m < 0) return;
    const D = Number.isFinite(h.diameterMm) ? h.diameterMm : h.diameterUpperMm;
    // H6 cell clamp(D/24, .03 mm, work cell), at most ~6000 cells (an SDF iso-line is still sub-cell accurate there;
    // the polygon stage re-sharpens the corners); the detection field is reused when it already has that cell
    const hb = bounds([h.ring]);
    const cellMm = Math.max(clamp(D / 24, 0.03, f / mm), Math.sqrt(((hb.maxX - hb.minX) * (hb.maxY - hb.minY)) / 6000) / mm);
    const lf = h.field && Math.abs(h.field.cellPx / mm - cellMm) <= 0.15 * cellMm ? h.field : (refineHoleField(h, src, mm, f, cellMm) ?? h.field);
    const hw: HoleWork = { h, dec, holeRings: [], islandRings: [], field: lf, iso: 0, wallFilled: false };
    work.push(hw);
    if (!lf) {
      hw.wallFilled = true;
      return;
    }
    hw.iso = (dec.marginMm * mm) / lf.cellPx;
    const rings = marchingSquares(lf.sdf, lf.gw, lf.gh, hw.iso, { ox: lf.ox + 0.5 * lf.cellPx, oy: lf.oy + 0.5 * lf.cellPx, cell: lf.cellPx });
    const mm2 = mm * mm;
    for (const r of rings) {
      const a = signedArea(r);
      if (a > 0 && a >= 0.4 * mm2) hw.holeRings.push(smoothLocal(r, lf.cellPx).reverse());
      else if (a < 0 && -a >= Math.max(0.2, Math.min(P.minIslandMm2, 1)) * mm2) hw.islandRings.push(smoothLocal(r, lf.cellPx).reverse());
    }
    if (!hw.holeRings.length) {
      hw.wallFilled = true;
      return;
    }
    // the wall to the outer plan line: the outer field (holes filled) is the signed distance to it, in cells
    if (!outerRaw.some((r) => pointInRing(h.interior[0], h.interior[1], r))) {
      hw.wallFilled = true;
      return;
    }
    const wallCells = (0.25 * mm) / f;
    for (const hr of hw.holeRings) {
      for (const p of hr)
        if (!(sampleGrid(reg.F, g, p[0], p[1], -1e3) >= wallCells)) {
          hw.wallFilled = true;
          break;
        }
      if (hw.wallFilled) break;
    }
  });
  for (const hw of work) if (hw.wallFilled) wallFilled++;
  tt = lap(tt, 'p.holeGrids');

  // ---- ring jobs ----
  const globalCorners = subjectCorners(designed ? outlineRings : reg.subject, mm, o.featureMm, minWin, designed);
  const jobs: RingJob[] = [];
  let nearest: NearestOnOutline | undefined;
  const mkJob = (pts: Ring, hole: boolean, local: boolean, marginMm: number, closeMm: number, floorAt: RingJob['floorAt'], corners: Corner[], holeIdx?: number): RingJob => ({
    pts,
    hole,
    local,
    marginMm,
    closeMm,
    floorAt,
    corners,
    holeIdx,
    areaPx: Math.abs(signedArea(pts)),
    perimPx: perimeter(pts),
    centroid: centroid(pts),
  });
  for (const r of reg.rings) {
    if (signedArea(r) > 0) {
      const j = mkJob(r, false, false, mA, reg.closeMm, globalFloor, globalCorners);
      if (P.fineTips && mA * mm > 3 * cellPx) j.near = nearest ??= nearestOnOutline(reg.subject, Math.max(4 * cellPx, 0.5 * mA * mm));
      jobs.push(j);
    }
    else {
      // m < 0: a kept offset hole holds a cut subject hole
      let hi = -1;
      holes.forEach((h, i) => {
        if (hi < 0 && decisions[i].cut && pointInRing(h.interior[0], h.interior[1], r)) hi = i;
      });
      if (hi >= 0) jobs.push(mkJob(r, true, false, m, reg.closeMm, globalFloor, globalCorners, hi));
    }
  }
  for (const hw of work) {
    if (hw.wallFilled || !hw.field) continue;
    const lf = hw.field;
    const floorL = (x: number, y: number): number => (sampleLocal(lf, x, y) * lf.cellPx) / mm;
    const corners = subjectCorners([hw.h.ring, ...hw.h.islands], mm, o.featureMm, hw.h.designed ? 0 : (1.5 * lf.cellPx) / mm, hw.h.designed);
    const hi = holes.indexOf(hw.h);
    for (const r of hw.holeRings) jobs.push(mkJob(r, true, true, hw.dec.marginMm, 0, floorL, corners, hi));
    for (const r of hw.islandRings) jobs.push(mkJob(r, false, true, hw.dec.marginMm, 0, floorL, corners));
  }

  // ---- ring order (section 4.6) ----
  const ga = o.grainAngle;
  const key = (j: RingJob) => {
    const dx = j.centroid[0] - pieceC[0], dy = j.centroid[1] - pieceC[1];
    let ang = Math.atan2(dy, dx) - ga;
    ang = ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return { a: j.areaPx, p: j.perimPx, d: Math.round(Math.hypot(dx, dy) / mm / 0.25), ang };
  };
  const order = jobs.map((_j, i) => i);
  const keys = jobs.map(key);
  order.sort((i, j) => {
    const A = jobs[i], B = jobs[j];
    if (A.hole !== B.hole) return A.hole ? 1 : -1;
    const ka = keys[i], kb = keys[j];
    if (Math.abs(ka.a - kb.a) > 0.005 * Math.max(ka.a, kb.a)) return kb.a - ka.a;
    if (Math.abs(ka.p - kb.p) > 0.005 * Math.max(ka.p, kb.p)) return kb.p - ka.p;
    if (ka.d !== kb.d) return ka.d - kb.d;
    if (Math.abs(ka.ang - kb.ang) > 1e-6) return ka.ang - kb.ang;
    return i - j;
  });
  tt = lap(tt, 'p.jobs');

  // ---- polygon stage ----
  const others = jobs.length > 1 ? new SegGrid(jobs.map((j) => j.pts), Math.max(2, 2 * mm)) : null;
  const rings: PlanRing[] = [];
  order.forEach((ji, rank) => {
    const job = jobs[ji];
    const ctx: StageCtx = { pxPerMm: mm, p: P, spPx: spPx, cellPx, seed: o.seed, grainAngle: ga, anisotropy: o.anisotropy, pieceCentroid: pieceC, sizeMm, others, jobIndex: ji, lookSeed: o.lookSeed >>> 0, lettering: src.lettering === true, rough: o.rough ?? BORDER_ROUGH, ladder: o.ladder, human: o.human, strokeMm: o.featureMm };
    rings.push(planRing(job, ctx, rank, o.seed >>> 0));
  });
  tt = lap(tt, 'p.polygon');

  // ---- hole plans: outer index, technique, slit targets ----
  const outerIdx: number[] = [];
  rings.forEach((r, i) => {
    if (signedArea(r.pts) > 0) outerIdx.push(i);
  });
  const slitList: { ring: number; outer: number }[] = [];
  order.forEach((ji, i) => {
    const job = jobs[ji];
    if (!job.hole || job.holeIdx === undefined) return;
    const h = holes[job.holeIdx], dec = decisions[job.holeIdx];
    const p0 = rings[i].pts[0];
    let outer = -1, oa = Infinity;
    for (const k of outerIdx) {
      const a = Math.abs(signedArea(rings[k].pts));
      if (a < oa && pointInRing(p0[0], p0[1], rings[k].pts)) {
        outer = k;
        oa = a;
      }
    }
    if (outer < 0 && outerIdx.length) outer = outerIdx[0];
    const D = Number.isFinite(h.diameterMm) ? h.diameterMm : h.diameterUpperMm;
    const hp: HolePlan = { technique: dec.technique, diameterMm: D, designed: h.designed, rank: dec.rank, seed: dec.seed, outerIndex: outer };
    if (dec.fold) hp.fold = { p: [dec.fold.p[0], dec.fold.p[1]], d: [dec.fold.d[0], dec.fold.d[1]], across: dec.fold.across };
    rings[i].hole = hp;
    if (dec.technique === 'slit' && outer >= 0) slitList.push({ ring: i, outer });
  });
  if (slitList.length) {
    const targets = slitTargets(
      rings.map((r) => r.pts),
      slitList,
      spPx,
    );
    for (const [ri, t] of targets) {
      const hp = rings[ri].hole;
      if (!hp) continue;
      hp.slitAnchor = t.anchor;
      hp.slitDir = t.dir;
      hp.slitTo = t.to;
    }
  }

  // ---- stats ----
  let cut = 0, filledSmall = 0;
  const cutSet = new Set<number>();
  for (const r of rings) if (r.hole) cutSet.add(r.hole.rank);
  holes.forEach((_h, i) => {
    const d = decisions[i];
    if (d.cut && cutSet.has(d.rank)) cut++;
    else if (d.reason === 'small' || d.reason === 'tiny') filledSmall++;
  });
  let perimeterMm = 0, grossPerimeterMm = 0;
  for (const r of rings) {
    const per = perimeter(r.pts) / mm;
    if (signedArea(r.pts) > 0) perimeterMm += per;
    if (per >= Math.PI * 15) grossPerimeterMm += per;
  }
  const planSize = largestFeretMm(
    rings.filter((r) => signedArea(r.pts) > 0).map((r) => r.pts),
    mm,
  );

  // ---- width queries (section 4.7) ----
  const holeRegions = work
    .filter((hw) => !hw.wallFilled && hw.field)
    .map((hw) => {
      const lf = hw.field as LocalField;
      return { lf, iso: hw.iso, x0: lf.ox, y0: lf.oy, x1: lf.ox + lf.gw * lf.cellPx, y1: lf.oy + lf.gh * lf.cellPx };
    });
  const inPaper = (x: number, y: number): boolean => {
    if (!(sampleGrid(reg.F, g, x, y, -1e3) > 0)) return false;
    for (const hr of holeRegions) {
      if (x < hr.x0 || y < hr.y0 || x > hr.x1 || y > hr.y1) continue;
      if (sampleLocal(hr.lf, x, y) > hr.iso) return false;
    }
    return true;
  };
  const stepPx = Math.max(0.35 * f, 0.02 * mm);
  const widthAt = (x: number, y: number, nx: number, ny: number, maxPx: number, side: 'paper' | 'waste'): number => {
    const s = side === 'paper' ? -1 : 1;
    const dx = nx * s, dy = ny * s;
    const want = side === 'paper';
    // leave the line first (half a step), then march until the side changes
    let t = 0.5 * stepPx;
    let prev = t;
    while (t <= maxPx) {
      if (inPaper(x + dx * t, y + dy * t) !== want) {
        // bisect between prev and t
        let lo = prev, hi = t;
        for (let it = 0; it < 6; it++) {
          const mid = 0.5 * (lo + hi);
          if (inPaper(x + dx * mid, y + dy * mid) === want) lo = mid;
          else hi = mid;
        }
        return t === 0.5 * stepPx ? 0 : 0.5 * (lo + hi);
      }
      prev = t;
      t += stepPx;
    }
    return maxPx;
  };

  const holeStats = { subject: holes.length, cut, filled: holes.length - cut, filledSmall, wallFilled };
  lap(tt, 'p.finish');
  return {
    rings,
    subject: reg.subject,
    designed,
    sizeMm: planSize || sizeMm,
    perimeterMm,
    grossPerimeterMm,
    marginMm: m,
    aimMarginMm: mA,
    ladder: o.ladder,
    r: o.r,
    human: o.human,
    physics: o.physics,
    grainAngle: ga,
    anisotropy: o.anisotropy,
    ...(o.grainPullMm ? { grainPullMm: o.grainPullMm } : {}),
    featureMm: o.featureMm,
    smallWork: P.smallWork,
    widthAt,
    holeStats,
  };
}

/** Bounds helper re-export for tests (plan rings of a plan). */
export const planBounds = (plan: ScissorsPlan) => bounds(plan.rings.map((r) => r.pts));
/** Mean area of the plan's outer rings (debug / tests). */
export const planOuterArea = (plan: ScissorsPlan): number => plan.rings.filter((r) => signedArea(r.pts) > 0).reduce((s, r) => s + area(r.pts), 0);
/** Normalised subject rings of a designed outline (tests). */
export const normalizedOutline = (src: PieceSource): Ring[] => (src.outline ? normalizeOrientation(src.outline) : []);
