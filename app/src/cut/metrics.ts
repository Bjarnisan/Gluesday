/**
 * Cut-outline metrics (verify role; the scissors v2 design notes (not in repo), section 10.1).
 *
 * Pure geometry on CutResult rings in mask px, reported in mm. Nothing here cuts: callers pass the cut, the line the
 * tool intended (scissors: the plan rings; knife / torn / burned / pinking / deckle: the region rings; folded: its
 * fold plan; laser: subject + m - k/2 via `offsetMm`), the subject outline and pxPerMm.
 *
 * Conventions
 *  - Rings: outers positive (signedArea > 0), holes negative; the paper is on the LEFT of every properly oriented
 *    ring (math sense), so a point's side follows from the nearest segment (pseudo-normal at vertices).
 *  - dev = signed distance from cut-outline samples (every 0.1 mm) to the intended line, + toward the WASTE.
 *  - margin = signed distance from cut samples (every 0.25 mm) to the subject, + outside the subject.
 *  - "per 100 mm" always counts against the cut perimeter that was measured.
 *
 * Definitions follow section 10.1; where the design leaves a choice open the reference scripts
 * (the reference-analysis scripts of the scissors study, not in repo: cutlib.py facet_analysis / facet_refine, margin.py, events.py) are matched so
 * our numbers compare with the [M] measurements:
 *  - joints: peaks of |turning summed over +-smooth| above max(minJoint, 2.5 x median) (cutlib.facet_analysis),
 *    facets = runs between joints, sagitta and joint turns as cutlib.facet_refine (middle 60 % directions);
 *  - margin acf half-length: margin smoothed at sigma 1 mm, linear autocorrelation, first lag below 0.5;
 *  - small events: residual of the 0.1 mm outline against itself smoothed at sigma 2 mm (events.py), with the
 *    section 10.1 size limits (tags < 0.6 mm wide and >= 0.3 mm high, bites >= 0.15 mm deep and < 3 mm long).
 */
import { asResearch } from '../model/skill';
import type { Research } from '../model/skill';
import type { CutResult, Ring } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, pointInRing, segmentIntersection, signedArea } from '../geometry/polygon';
import { PK_CHORD, PK_FLAT, PK_MITRE, PK_V, type PlanRing } from './planTypes';

// ---------------------------------------------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------------------------------------------

export function quantile(values: ArrayLike<number>, q: number): number {
  const n = values.length;
  if (!n) return NaN;
  const s = Float64Array.from(values as ArrayLike<number>).sort();
  const i = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
export function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : NaN;
}
export function rms(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i] * values[i];
  return values.length ? Math.sqrt(s / values.length) : NaN;
}
export function sd(values: ArrayLike<number>): number {
  const m = mean(values);
  let s = 0;
  for (let i = 0; i < values.length; i++) s += (values[i] - m) * (values[i] - m);
  return values.length ? Math.sqrt(s / values.length) : NaN;
}
const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
const DEG = 180 / Math.PI;

/**
 * Gaussian smoothing of a cyclic series, sigma in samples. With `w` (0/1 weights) it is a normalised convolution:
 * excluded samples neither contribute nor get a value of their own (NaN where no weight is in reach).
 */
export function gaussCyclic(v: ArrayLike<number>, sigma: number, w?: ArrayLike<number>): Float64Array {
  const n = v.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  const r = Math.min(Math.floor((n - 1) / 2), Math.ceil(3 * sigma));
  if (r < 1 || sigma <= 0) {
    for (let i = 0; i < n; i++) out[i] = w && !w[i] ? NaN : v[i];
    return out;
  }
  const k = new Float64Array(2 * r + 1);
  for (let j = -r; j <= r; j++) k[j + r] = Math.exp(-(j * j) / (2 * sigma * sigma));
  for (let i = 0; i < n; i++) {
    let s = 0, ws = 0;
    for (let j = -r; j <= r; j++) {
      const q = (i + j + n) % n;
      const wt = w ? w[q] * k[j + r] : k[j + r];
      if (!wt) continue;
      s += v[q] * wt;
      ws += wt;
    }
    out[i] = ws > 0 ? s / ws : NaN;
  }
  return out;
}

/** A closed ring resampled at a uniform arc step (cutlib.resample: n = max(8, floor(L / step))). */
export interface Samples {
  x: Float64Array;
  y: Float64Array;
  n: number;
  /** Actual step (px). */
  step: number;
  /** Perimeter (px). */
  length: number;
}
export function sampleRing(ring: readonly Vec2[], stepPx: number): Samples {
  const m = ring.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = ring[i], b = ring[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const L = cum[m];
  const n = Math.max(8, Math.floor(L / Math.max(1e-9, stepPx)));
  const step = L / n;
  const x = new Float64Array(n), y = new Float64Array(n);
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const t = k * step;
    while (seg < m - 1 && cum[seg + 1] < t) seg++;
    const a = ring[seg], b = ring[(seg + 1) % m];
    const len = cum[seg + 1] - cum[seg];
    const u = len > 0 ? Math.min(1, Math.max(0, (t - cum[seg]) / len)) : 0;
    x[k] = a[0] + (b[0] - a[0]) * u;
    y[k] = a[1] + (b[1] - a[1]) * u;
  }
  return { x, y, n, step, length: L };
}

/** Per-sample turning (rad, + = left = convex for the paper of a properly oriented ring). */
function sampleTurning(s: Samples): Float64Array {
  const { x, y, n } = s;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n, q = (i + 1) % n;
    const ax = x[i] - x[p], ay = y[i] - y[p], bx = x[q] - x[i], by = y[q] - y[i];
    out[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Segment index: nearest segment + signed side for a set of rings
// ---------------------------------------------------------------------------------------------------------------

export interface Nearest {
  /** Distance (px). */
  d: number;
  /** Ring index and segment index (segment i runs from vertex i to i+1). */
  ring: number;
  seg: number;
  /** Parameter along the segment 0..1. */
  t: number;
  /** +1 when the query point is on the paper side (left), -1 on the waste side. */
  side: number;
}

/** Uniform-grid index over the segments of a ring set (CSR buckets). */
export class SegIndex {
  readonly rings: readonly (readonly Vec2[])[];
  private ax: Float64Array;
  private ay: Float64Array;
  private bx: Float64Array;
  private by: Float64Array;
  private segRing: Int32Array;
  private segIdx: Int32Array;
  private ringStart: Int32Array;
  private cell: number;
  private x0: number;
  private y0: number;
  private gw: number;
  private gh: number;
  private start: Int32Array;
  private items: Int32Array;
  readonly count: number;

  constructor(rings: readonly (readonly Vec2[])[], cellPx: number) {
    this.rings = rings;
    let total = 0;
    for (const r of rings) total += r.length >= 2 ? r.length : 0;
    this.count = total;
    this.ax = new Float64Array(total);
    this.ay = new Float64Array(total);
    this.bx = new Float64Array(total);
    this.by = new Float64Array(total);
    this.segRing = new Int32Array(total);
    this.segIdx = new Int32Array(total);
    this.ringStart = new Int32Array(rings.length + 1);
    let k = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    rings.forEach((r, ri) => {
      this.ringStart[ri] = k;
      if (r.length < 2) return;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        this.ax[k] = a[0];
        this.ay[k] = a[1];
        this.bx[k] = b[0];
        this.by[k] = b[1];
        this.segRing[k] = ri;
        this.segIdx[k] = i;
        if (a[0] < minX) minX = a[0];
        if (a[1] < minY) minY = a[1];
        if (a[0] > maxX) maxX = a[0];
        if (a[1] > maxY) maxY = a[1];
        k++;
      }
    });
    this.ringStart[rings.length] = k;
    if (!isFinite(minX)) {
      minX = minY = 0;
      maxX = maxY = 1;
    }
    const span = Math.max(maxX - minX, maxY - minY, 1);
    this.cell = Math.max(cellPx, span / 1024);
    this.x0 = minX - this.cell;
    this.y0 = minY - this.cell;
    this.gw = Math.ceil((maxX - minX) / this.cell) + 3;
    this.gh = Math.ceil((maxY - minY) / this.cell) + 3;
    const counts = new Int32Array(this.gw * this.gh + 1);
    const visit = (s: number, fn: (c: number) => void) => {
      const cx0 = Math.floor((Math.min(this.ax[s], this.bx[s]) - this.x0) / this.cell), cx1 = Math.floor((Math.max(this.ax[s], this.bx[s]) - this.x0) / this.cell);
      const cy0 = Math.floor((Math.min(this.ay[s], this.by[s]) - this.y0) / this.cell), cy1 = Math.floor((Math.max(this.ay[s], this.by[s]) - this.y0) / this.cell);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) fn(cy * this.gw + cx);
    };
    for (let s = 0; s < total; s++) visit(s, (c) => counts[c + 1]++);
    for (let c = 0; c < counts.length - 1; c++) counts[c + 1] += counts[c];
    this.start = counts;
    this.items = new Int32Array(counts[counts.length - 1]);
    const fill = counts.slice();
    for (let s = 0; s < total; s++) visit(s, (c) => (this.items[fill[c]++] = s));
  }

  /** Nearest segment within maxPx (null if none). */
  nearest(px: number, py: number, maxPx = Infinity, skipRing = -1): Nearest | null {
    if (!this.count) return null;
    const ci = Math.floor((px - this.x0) / this.cell), cj = Math.floor((py - this.y0) / this.cell);
    let best = Infinity, bs = -1, bt = 0;
    const maxK = Math.min(Math.max(this.gw, this.gh), Math.ceil(maxPx / this.cell) + 1);
    for (let k = 0; k <= maxK; k++) {
      for (let j = cj - k; j <= cj + k; j++) {
        if (j < 0 || j >= this.gh) continue;
        const edge = j === cj - k || j === cj + k;
        for (let i = ci - k; i <= ci + k; i += edge ? 1 : 2 * k) {
          if (i < 0 || i >= this.gw) {
            if (!edge && k === 0) break;
            continue;
          }
          const c = j * this.gw + i;
          for (let q = this.start[c]; q < this.start[c + 1]; q++) {
            const s = this.items[q];
            if (this.segRing[s] === skipRing) continue;
            const ax = this.ax[s], ay = this.ay[s], dx = this.bx[s] - ax, dy = this.by[s] - ay;
            const l2 = dx * dx + dy * dy;
            let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = ax + dx * t - px, ey = ay + dy * t - py;
            const d2 = ex * ex + ey * ey;
            if (d2 < best) {
              best = d2;
              bs = s;
              bt = t;
            }
          }
          if (k === 0) break;
        }
      }
      // every segment in the unvisited cells is farther than k * cell
      if (bs >= 0 && Math.sqrt(best) <= k * this.cell) break;
    }
    if (bs < 0) return null;
    const d = Math.sqrt(best);
    if (d > maxPx) return null;
    return { d, ring: this.segRing[bs], seg: this.segIdx[bs], t: bt, side: this.side(px, py, bs, bt) };
  }

  /** +1 paper side (left), -1 waste side, using the vertex pseudo-normal at segment ends. */
  private side(px: number, py: number, s: number, t: number): number {
    const r = this.segRing[s];
    const r0 = this.ringStart[r], r1 = this.ringStart[r + 1], n = r1 - r0;
    const lnx = (k: number) => {
      const dx = this.bx[k] - this.ax[k], dy = this.by[k] - this.ay[k];
      const l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l];
    };
    let vx: number, vy: number, nx: number, ny: number;
    const eps = 1e-6;
    if (t <= eps || t >= 1 - eps) {
      const other = t <= eps ? r0 + ((s - r0 - 1 + n) % n) : r0 + ((s - r0 + 1) % n);
      const a = lnx(s), b = lnx(other);
      nx = a[0] + b[0];
      ny = a[1] + b[1];
      vx = t <= eps ? this.ax[s] : this.bx[s];
      vy = t <= eps ? this.ay[s] : this.by[s];
    } else {
      [nx, ny] = lnx(s);
      vx = this.ax[s];
      vy = this.ay[s];
    }
    return (px - vx) * nx + (py - vy) * ny >= 0 ? 1 : -1;
  }

  /** Vertex index of the ring closest to a nearest-hit. */
  static vertexOf(h: Nearest, ringLength: number): number {
    return h.t < 0.5 ? h.seg : (h.seg + 1) % ringLength;
  }

  /** Does the segment a-b properly cross any indexed segment (excluding ring `skipRing`)? */
  crosses(a: Vec2, b: Vec2, skipRing = -1): boolean {
    const cx0 = Math.floor((Math.min(a[0], b[0]) - this.x0) / this.cell), cx1 = Math.floor((Math.max(a[0], b[0]) - this.x0) / this.cell);
    const cy0 = Math.floor((Math.min(a[1], b[1]) - this.y0) / this.cell), cy1 = Math.floor((Math.max(a[1], b[1]) - this.y0) / this.cell);
    for (let cy = Math.max(0, cy0); cy <= Math.min(this.gh - 1, cy1); cy++)
      for (let cx = Math.max(0, cx0); cx <= Math.min(this.gw - 1, cx1); cx++) {
        const c = cy * this.gw + cx;
        for (let q = this.start[c]; q < this.start[c + 1]; q++) {
          const s = this.items[q];
          if (this.segRing[s] === skipRing) continue;
          if (segmentIntersection(a, b, [this.ax[s], this.ay[s]], [this.bx[s], this.by[s]])) return true;
        }
      }
    return false;
  }
}

/** Even-odd inside test over a ring set (paper of a CutResult). */
export function insidePaper(x: number, y: number, rings: readonly (readonly Vec2[])[]): boolean {
  let c = 0;
  for (const r of rings) if (pointInRing(x, y, r)) c++;
  return c % 2 === 1;
}

// ---------------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------------

/** A debug event of the cut (ctx.debug.events). `spanMm` (optional) = arc extent of a gross excursion. */
export interface CutEvent {
  kind: string;
  x: number;
  y: number;
  spanMm?: number;
}

/** Event kinds that are part of the hand trace (jogs, joins): never excluded from dev. */
const TRACE_KINDS = new Set(['snip', 'snips', 'join', 'restart', 'regrip', 'jog', 'refineJog', 'kink', 'facet', 'start']);

/** The line the tool intended: rings plus (scissors) the plan's per-vertex annotations. */
export interface IntendedLine {
  rings: Ring[];
  /** Plan rings (same order as `rings`) when the tool is scissors v2. */
  plan?: readonly PlanRing[];
}

export function intendedFromPlan(plan: readonly PlanRing[]): IntendedLine {
  return { rings: plan.map((p) => p.pts), plan };
}

export interface EdgeOptions {
  /** Requested margin (mm); margin CV is reported when >= 1. */
  marginMm?: number;
  /** Debug events (exclusions and cross-checks). */
  events?: readonly CutEvent[];
  /** Exclusion radius around discrete events (mm, default 1). */
  eventExcludeMm?: number;
  /** Exclusion radius around a gross-excursion event without spanMm (mm, default 10). */
  grossExcludeMm?: number;
  /** God-like: exclude samples whose plan radius is below this (mm). */
  excludeRadiusBelowMm?: number;
  /** Low-pass sigma (mm) applied to the cut outline before dev (torn and burned: 0.5). */
  lowPassMm?: number;
  /** Pinking / deckle: tooth-tip envelope over one period, minus the nominal tip height (NaN: the envelope median). */
  envelope?: { periodMm: number; depthMm: number };
  /** Added to every dev sample (laser: +kerf/2 measures against subject + m - k/2). */
  offsetMm?: number;
  /** Subject corner positions (mask px) excluded from joint and kink statistics (+-1 mm). */
  corners?: readonly Vec2[];
  /** Only the outer rings (positive) of the cut. */
  outerOnly?: boolean;
  /** Gross half band (mm, already size-scaled) for the gross-excursion count; default no count. */
  grossHalfBandMm?: number;
  /** Joint detection: smoothing (mm, default 0.7) and minimum joint (deg, default 8). */
  jointSmoothMm?: number;
  minJointDeg?: number;
}

export interface DevStats {
  n: number;
  meanAbs: number;
  mean: number;
  rms: number;
  p95: number;
  max: number;
  /** RMS of dev minus its sigma = 2 mm Gaussian smoothing. */
  highPass: number;
}

export interface MarginStats {
  /** cv of the outside edge alone: a cut hole has a narrower border of its own (holePlan.ts holeMarginMm), which cv mixes in. */
  cvOuter: number;
  n: number;
  mean: number;
  sd: number;
  cv: number;
  p05: number;
  p50: number;
  p95: number;
  /** Lag (mm) where the autocorrelation of the (1 mm smoothed) margin first drops below 0.5. */
  acfHalfMm: number;
}

export interface JointStats {
  n: number;
  per100: number;
  turnP90: number;
  /** Joints >= 8 deg with >= 2 mm of straight run on both sides, not at a corner, per 100 mm. */
  kinksPer100: number;
}

export interface Evenness {
  /** 95th percentile over 5 mm windows of the RMS of the high-pass (sigma 1 mm) residual (mm). */
  roughP95: number;
  /** CV of those window RMS values. */
  blotchiness: number;
}

export interface EdgeReport {
  lengthMm: number;
  dev: DevStats;
  margin: MarginStats | null;
  joints: JointStats;
  evenness: Evenness;
  /** Gross excursions per 100 mm (runs of |low-passed dev| >= 0.5 h_b), if grossHalfBandMm given. */
  grossPer100: number;
  grossCount: number;
  /** Per-sample dev of the outer rings (mm) for further analysis (tight thirds, acf...). */
  series: DevSeries[];
}

/** One cut ring sampled at 0.1 mm with its dev, inclusion mask and the nearest intended vertex. */
export interface DevSeries {
  ring: number;
  /** px per mm. */
  mm: number;
  outer: boolean;
  s: Samples;
  dev: Float64Array;
  incl: Uint8Array;
  /** Intended ring and vertex of the nearest intended point (-1 if none). */
  iRing: Int32Array;
  iVert: Int32Array;
}

// ---------------------------------------------------------------------------------------------------------------
// dev
// ---------------------------------------------------------------------------------------------------------------

function lowPassSamples(s: Samples, sigmaSamples: number): Samples {
  const x = gaussCyclic(s.x, sigmaSamples), y = gaussCyclic(s.y, sigmaSamples);
  return { ...s, x, y };
}

/** dev series of every cut ring against the intended line. */
export function devSeries(cut: CutResult, intended: IntendedLine, pxPerMm: number, o: EdgeOptions = {}): DevSeries[] {
  const mm = pxPerMm;
  const idx = new SegIndex(intended.rings, 0.75 * mm);
  const out: DevSeries[] = [];
  const evR = (o.eventExcludeMm ?? 1) * mm;
  const evs = (o.events ?? []).filter((e) => !TRACE_KINDS.has(e.kind));
  cut.rings.forEach((ring, ri) => {
    if (ring.length < 3) return;
    const outer = signedArea(ring) > 0;
    if (o.outerOnly && !outer) return;
    let s = sampleRing(ring, 0.1 * mm);
    if (o.lowPassMm && o.lowPassMm > 0) s = lowPassSamples(s, (o.lowPassMm * mm) / s.step);
    const dev = new Float64Array(s.n);
    const incl = new Uint8Array(s.n);
    const iRing = new Int32Array(s.n).fill(-1);
    const iVert = new Int32Array(s.n).fill(-1);
    for (let i = 0; i < s.n; i++) {
      const h = idx.nearest(s.x[i], s.y[i]);
      if (!h) {
        dev[i] = NaN;
        continue;
      }
      dev[i] = (-h.side * h.d) / mm + (o.offsetMm ?? 0);
      iRing[i] = h.ring;
      iVert[i] = SegIndex.vertexOf(h, intended.rings[h.ring].length);
      incl[i] = 1;
    }
    if (o.envelope) {
      // tooth tips: running max over one period, smoothed (sigma 1 mm), minus the nominal tooth depth
      const w = Math.max(1, Math.round((0.5 * o.envelope.periodMm * mm) / s.step));
      const env = new Float64Array(s.n);
      for (let i = 0; i < s.n; i++) {
        let m = -Infinity;
        for (let k = -w; k <= w; k++) {
          const v = dev[(i + k + s.n) % s.n];
          if (v > m) m = v;
        }
        env[i] = m;
      }
      const sm = gaussCyclic(env, mm / s.step);
      // the tip height above the line is a blade property: a finite depthMm subtracts that nominal value, NaN
      // subtracts the envelope's own median (what is left is the envelope's wander)
      let tip = o.envelope.depthMm;
      if (!Number.isFinite(tip)) {
        const v: number[] = [];
        for (let i = 0; i < s.n; i++) if (incl[i]) v.push(sm[i]);
        tip = v.length ? quantile(v, 0.5) : 0;
      }
      for (let i = 0; i < s.n; i++) dev[i] = sm[i] - tip;
    }
    // exclusions
    for (let i = 0; i < s.n; i++) {
      if (!incl[i]) continue;
      const x = s.x[i], y = s.y[i];
      for (const e of evs) {
        const r = e.kind === 'gross' ? (e.spanMm !== undefined ? 0.5 * e.spanMm + 1 : (o.grossExcludeMm ?? 10)) * mm : evR;
        if (Math.abs(e.x - x) <= r && Math.abs(e.y - y) <= r && Math.hypot(e.x - x, e.y - y) <= r) {
          incl[i] = 0;
          break;
        }
      }
      if (incl[i] && o.excludeRadiusBelowMm && intended.plan && iRing[i] >= 0) {
        const R = intended.plan[iRing[i]]?.radiusMm?.[iVert[i]];
        if (R !== undefined && R < o.excludeRadiusBelowMm) incl[i] = 0;
      }
      if (!Number.isFinite(dev[i])) incl[i] = 0;
    }
    out.push({ ring: ri, mm, outer, s, dev, incl, iRing, iVert });
  });
  return out;
}

export function devStats(series: readonly DevSeries[]): DevStats {
  const all: number[] = [];
  const hp: number[] = [];
  for (const d of series) {
    const smooth = gaussCyclic(d.dev, 2 / stepMmOf(d), d.incl); // sigma 2 mm
    for (let i = 0; i < d.s.n; i++) {
      if (!d.incl[i]) continue;
      all.push(d.dev[i]);
      if (Number.isFinite(smooth[i])) hp.push(d.dev[i] - smooth[i]);
    }
  }
  const abs = all.map(Math.abs);
  return { n: all.length, meanAbs: mean(abs), mean: mean(all), rms: rms(all), p95: quantile(abs, 0.95), max: abs.length ? Math.max(...abs) : NaN, highPass: rms(hp) };
}
/** Sample step of a series in mm. */
const stepMmOf = (d: DevSeries): number => d.s.step / d.mm;

// ---------------------------------------------------------------------------------------------------------------
// Margin
// ---------------------------------------------------------------------------------------------------------------

/** Margin from the subject, sampled every 0.25 mm on the cut rings (outer rings for the acf). */
export function marginStats(cut: CutResult, subject: readonly Ring[], pxPerMm: number, intended?: IntendedLine, requestedMm?: number): MarginStats | null {
  if (!subject.length) return null;
  const mm = pxPerMm;
  const sidx = new SegIndex(subject, 0.75 * mm);
  const iidx = intended?.plan ? new SegIndex(intended.rings, 0.75 * mm) : null;
  // corner neighbourhoods: around a planned mitre / flat the cut is meant to stand off further than m (out to the mitre
  // point), so those samples (within 1.2 x the corner's own stand-off) are not margin samples
  const cornerZones: { x: number; y: number; r: number }[] = [];
  if (intended?.plan)
    for (const pr of intended.plan)
      for (let k = 0; k < pr.pts.length; k++) {
        if (pr.kind[k] !== PK_MITRE && pr.kind[k] !== PK_FLAT) continue;
        const q = pr.pts[k];
        const h = sidx.nearest(q[0], q[1]);
        if (h) cornerZones.push({ x: q[0], y: q[1], r: 1.2 * h.d });
      }
  const inCorner = (x: number, y: number) => cornerZones.some((c) => Math.abs(c.x - x) <= c.r && Math.abs(c.y - y) <= c.r && Math.hypot(c.x - x, c.y - y) <= c.r);
  const vals: number[] = [], outer: number[] = [];
  let acfSum = 0, acfW = 0;
  for (const ring of cut.rings) {
    if (ring.length < 3) continue;
    const outside = signedArea(ring) > 0;
    const s = sampleRing(ring, 0.25 * mm);
    const series = new Float64Array(s.n);
    for (let i = 0; i < s.n; i++) {
      const h = sidx.nearest(s.x[i], s.y[i]);
      series[i] = h ? (-h.side * h.d) / mm : NaN;
      let chord = false;
      if (iidx && intended?.plan) {
        const hi = iidx.nearest(s.x[i], s.y[i]);
        if (hi) {
          const pr = intended.plan[hi.ring];
          chord = pr.kind[SegIndex.vertexOf(hi, pr.pts.length)] === PK_CHORD;
        }
      }
      if (!chord && Number.isFinite(series[i]) && !inCorner(s.x[i], s.y[i])) {
        vals.push(series[i]);
        if (outside) outer.push(series[i]);
      }
    }
    if (signedArea(ring) > 0 && s.length / mm >= 30) {
      const lag = acfHalfLength(series, s.step / mm);
      if (Number.isFinite(lag)) {
        acfSum += lag * s.length;
        acfW += s.length;
      }
    }
  }
  if (!vals.length) return null;
  const m = mean(vals), sdv = sd(vals), mo = mean(outer);
  return {
    cvOuter: (requestedMm ?? mo) >= 1 && mo > 0 ? sd(outer) / mo : NaN,
    n: vals.length,
    mean: m,
    sd: sdv,
    cv: (requestedMm ?? m) >= 1 && m > 0 ? sdv / m : NaN,
    p05: quantile(vals, 0.05),
    p50: quantile(vals, 0.5),
    p95: quantile(vals, 0.95),
    acfHalfMm: acfW > 0 ? acfSum / acfW : NaN,
  };
}

/** margin.py: smooth at sigma 1 mm, linear autocorrelation, first lag below 0.5 (mm). */
export function acfHalfLength(series: ArrayLike<number>, stepMm: number): number {
  const n = series.length;
  const clean = Float64Array.from(series as ArrayLike<number>, (v) => (Number.isFinite(v) ? v : 0));
  const sm = gaussCyclic(clean, 1 / stepMm);
  const m = mean(sm);
  const z = sm.map((v) => v - m);
  let c0 = 0;
  for (let i = 0; i < n; i++) c0 += z[i] * z[i];
  if (c0 <= 1e-18) return NaN;
  for (let lag = 1; lag < n; lag++) {
    let c = 0;
    for (let i = 0; i + lag < n; i++) c += z[i] * z[i + lag];
    if (c / c0 < 0.5) return lag * stepMm;
  }
  return n * stepMm;
}

// ---------------------------------------------------------------------------------------------------------------
// Joints, facets, kinks (cutlib.facet_analysis / facet_refine)
// ---------------------------------------------------------------------------------------------------------------

export interface FacetReport {
  /** Joint sample indices (on the 0.1 mm samples). */
  joints: number[];
  /** Windowed turn at each joint (deg, + convex). */
  jointTurnDeg: number[];
  /** Refined joint turns (middle 60 % directions of neighbouring facets, deg). */
  refinedTurnDeg: number[];
  /** Facet chord lengths (mm) and signed sagitta (mm, + bulging outward). */
  facetLenMm: number[];
  sagittaMm: number[];
  /** Per facet (from joint k to k + 1): direction of its middle 60 % (rad, ring direction) and that span's end points (px). */
  facetDir: number[];
  facetSpan: [Vec2, Vec2][];
  lengthMm: number;
}

/** Joint / facet analysis of one closed ring (all in mm; sign so that + = convex for the paper). */
export function facetAnalysis(ring: readonly Vec2[], pxPerMm: number, smoothMm = 0.7, minJointDeg = 8, peakRel = 2.5): FacetReport {
  const mm = pxPerMm;
  const s = sampleRing(ring, 0.1 * mm);
  const sig = (smoothMm * mm) / s.step;
  const q = lowPassSamples(s, sig);
  const n = q.n;
  const conv = signedArea(ring) >= 0 ? 1 : -1; // holes: paper outside, convex for the paper flips
  const dth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, k = (i + 2) % n;
    const a1 = Math.atan2(q.y[j] - q.y[i], q.x[j] - q.x[i]);
    const a2 = Math.atan2(q.y[k] - q.y[j], q.x[k] - q.x[j]);
    dth[(i + 1) % n] = wrapAngle(a2 - a1) * conv;
  }
  const w = Math.max(1, Math.round((smoothMm * mm) / s.step));
  const wd = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let t = 0;
    for (let k = -w; k <= w; k++) t += dth[(i + k + n) % n];
    wd[i] = t * DEG;
  }
  const aa = Array.from(wd, Math.abs);
  const thr = Math.max(minJointDeg, peakRel * quantile(aa, 0.5));
  // peaks: local maxima above thr with prominence >= thr/2 and spacing >= 2w+1
  const cand: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = aa[i];
    if (v < thr) continue;
    let isMax = true;
    for (let k = 1; k <= w; k++)
      if (aa[(i + k) % n] > v || aa[(i - k + n) % n] > v || (aa[(i - k + n) % n] === v && k === 1)) {
        isMax = false;
        break;
      }
    if (!isMax) continue;
    // prominence: minimum on both sides before a higher value (bounded walk)
    let lmin = v, rmin = v;
    for (let k = 1; k < n / 2; k++) {
      const u = aa[(i - k + n) % n];
      if (u > v) break;
      if (u < lmin) lmin = u;
    }
    for (let k = 1; k < n / 2; k++) {
      const u = aa[(i + k) % n];
      if (u > v) break;
      if (u < rmin) rmin = u;
    }
    if (v - Math.max(lmin, rmin) >= 0.5 * thr) cand.push(i);
  }
  // enforce spacing: keep the larger of peaks closer than 2w+1
  cand.sort((a, b) => aa[b] - aa[a]);
  const taken: number[] = [];
  for (const c of cand) if (taken.every((t) => Math.min(Math.abs(t - c), n - Math.abs(t - c)) > 2 * w)) taken.push(c);
  const pk = taken.sort((a, b) => a - b);
  const jointTurnDeg = pk.map((p) => wd[p]);
  // refine on the raw samples
  const facetLenMm: number[] = [], sagittaMm: number[] = [], dirs: number[] = [], spans: [Vec2, Vec2][] = [];
  if (pk.length >= 3) {
    for (let k = 0; k < pk.length; k++) {
      const a = pk[k];
      let b = pk[(k + 1) % pk.length];
      if (b <= a) b += n;
      const m = b - a + 1;
      const i0 = Math.floor((m * 0.4) / 2), i1 = Math.max(i0 + 1, Math.floor((m * 1.6) / 2) - 1);
      const P = (j: number) => (a + j) % n;
      dirs.push(Math.atan2(s.y[P(i1)] - s.y[P(i0)], s.x[P(i1)] - s.x[P(i0)]));
      spans.push([[s.x[P(i0)], s.y[P(i0)]], [s.x[P(i1)], s.y[P(i1)]]]);
      const cx = s.x[P(m - 1)] - s.x[P(0)], cy = s.y[P(m - 1)] - s.y[P(0)];
      const chl = Math.hypot(cx, cy);
      let sag = 0;
      if (chl > 1e-9) {
        let best = 0;
        for (let j = 0; j < m; j++) {
          const dv = (cx * (s.y[P(j)] - s.y[P(0)]) - cy * (s.x[P(j)] - s.x[P(0)])) / chl;
          if (Math.abs(dv) > Math.abs(best)) best = dv;
        }
        // left of the chord = paper side for convex outers; bulging outward (into the waste) = right = negative dv
        sag = -best * conv;
      }
      facetLenMm.push(chl / mm);
      sagittaMm.push(sag / mm);
    }
  }
  const refinedTurnDeg = dirs.length ? dirs.map((d1, k) => wrapAngle(d1 - dirs[(k - 1 + dirs.length) % dirs.length]) * DEG * conv) : [];
  return { joints: pk, jointTurnDeg, refinedTurnDeg, facetLenMm, sagittaMm, facetDir: dirs, facetSpan: spans, lengthMm: s.length / mm };
}

/** Joint statistics over the outer cut rings: count, joint-turn p90 and kinks (section 10.1). */
export function jointStats(cut: CutResult, pxPerMm: number, o: { corners?: readonly Vec2[]; smoothMm?: number; minJointDeg?: number; turnMinJointDeg?: number; intended?: readonly Ring[]; events?: readonly CutEvent[] } = {}): JointStats {
  const mm = pxPerMm;
  let total = 0, njoints = 0, kinks = 0;
  const turns: number[] = [];
  // discrete events (bites, tags, chops, slits...) are not joints: +-1 mm around them is skipped, as for dev
  const evs = (o.events ?? []).filter((e) => !TRACE_KINDS.has(e.kind));
  const nearCorner = (x: number, y: number) => (o.corners ?? []).some((c) => Math.hypot(c[0] - x, c[1] - y) <= 1.5 * mm) || evs.some((e) => Math.hypot(e.x - x, e.y - y) <= Math.max(1, (e.spanMm ?? 0) / 2 + 1) * mm);
  // the hand's joint is the turn in excess of the intended line's own turn between the two facets (a smooth curve
  // cut perfectly has no joints; cutlib measured faceted real cuts of mostly straight or gently curved subjects)
  const iidx = o.intended && o.intended.length ? new SegIndex(o.intended, 0.75 * mm) : null;
  const foot = (p: Vec2): Vec2 | null => {
    if (!iidx || !o.intended) return null;
    const h = iidx.nearest(p[0], p[1], 8 * mm);
    if (!h) return null;
    const r = o.intended[h.ring], a = r[h.seg], b = r[(h.seg + 1) % r.length];
    return [a[0] + (b[0] - a[0]) * h.t, a[1] + (b[1] - a[1]) * h.t];
  };
  // direction of the intended line over the same span as the cut facet's middle 60 %
  const idir = (sp: [Vec2, Vec2]): number => {
    const a = foot(sp[0]), b = foot(sp[1]);
    return a && b && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.05 * mm ? Math.atan2(b[1] - a[1], b[0] - a[0]) : NaN;
  };
  const excess = (fa: FacetReport, k: number): number => {
    const nf = fa.facetDir.length;
    if (nf !== fa.joints.length || nf < 3) return Math.abs(fa.jointTurnDeg[k]);
    const kp = (k - 1 + nf) % nf;
    let t = wrapAngle(fa.facetDir[k] - fa.facetDir[kp]);
    if (iidx) {
      const i1 = idir(fa.facetSpan[kp]), i2 = idir(fa.facetSpan[k]);
      if (Number.isFinite(i1) && Number.isFinite(i2)) t = wrapAngle(t - wrapAngle(i2 - i1));
    }
    return Math.abs(t * DEG);
  };
  for (const ring of cut.rings) {
    if (ring.length < 8) continue;
    // joint turn p90: low joint floor (2 deg) so steady hands still report their small joints
    const fa = facetAnalysis(ring, mm, o.smoothMm ?? 0.7, o.turnMinJointDeg ?? 2);
    const s = sampleRing(ring, 0.1 * mm);
    total += fa.lengthMm;
    fa.joints.forEach((p, k) => {
      const x = s.x[p % s.n], y = s.y[p % s.n];
      if (nearCorner(x, y)) return;
      njoints++;
      turns.push(excess(fa, k));
    });
    // kinks: joints >= 8 deg (reference threshold) with >= 2 mm of facet on both sides
    const fk = facetAnalysis(ring, mm, o.smoothMm ?? 0.7, o.minJointDeg ?? 8);
    const nk = fk.joints.length;
    for (let k = 0; k < nk; k++) {
      const p = fk.joints[k];
      const x = s.x[p % s.n], y = s.y[p % s.n];
      if (nearCorner(x, y)) continue;
      const prev = fk.joints[(k - 1 + nk) % nk], next = fk.joints[(k + 1) % nk];
      const before = (((p - prev + s.n) % s.n) * s.step) / mm, after = (((next - p + s.n) % s.n) * s.step) / mm;
      if (excess(fk, k) >= (o.minJointDeg ?? 8) && (nk === 1 || (before >= 2 && after >= 2))) kinks++;
    }
  }
  return { n: njoints, per100: total > 0 ? (100 * njoints) / total : 0, turnP90: turns.length ? quantile(turns, 0.9) : 0, kinksPer100: total > 0 ? (100 * kinks) / total : 0 };
}

/** Facets of a disc cut (reference [M] kid discs): facets per circle, facet / R, sagitta / len. */
export function discFacets(ring: readonly Vec2[], pxPerMm: number, radiusMm: number, smoothMm = 1.0, minJointDeg = 9): { facets: number; facetOverR: number; sagittaOverLen: number; fa: FacetReport } {
  const fa = facetAnalysis(ring, pxPerMm, smoothMm, minJointDeg);
  const nj = fa.joints.length;
  const facetOverR = nj ? fa.lengthMm / nj / radiusMm : NaN;
  const sl = fa.facetLenMm.map((l, i) => Math.abs(fa.sagittaMm[i]) / Math.max(1e-6, l));
  return { facets: nj, facetOverR, sagittaOverLen: sl.length ? quantile(sl, 0.5) : NaN, fa };
}

/**
 * Straight facets (section 10.1): maximal runs whose samples stay within max(0.03 mm, 0.02 len) of their chord.
 * Greedy from the sharpest sample. Returns facet lengths (mm).
 */
export function straightFacets(ring: readonly Vec2[], pxPerMm: number): number[] {
  const mm = pxPerMm;
  const s = sampleRing(ring, Math.min(0.1 * mm, ring.length ? Math.max(0.02 * mm, sampleRing(ring, mm).length / 200) : 0.1 * mm));
  const n = s.n;
  const tu = sampleTurning(s);
  let i0 = 0;
  for (let i = 1; i < n; i++) if (Math.abs(tu[i]) > Math.abs(tu[i0])) i0 = i;
  const out: number[] = [];
  let a = 0;
  while (a < n) {
    let b = a + 2;
    let lastGood = a + 1;
    while (b <= n) {
      const ia = (i0 + a) % n, ib = (i0 + b) % n;
      const cx = s.x[ib] - s.x[ia], cy = s.y[ib] - s.y[ia];
      const len = Math.hypot(cx, cy);
      const tol = Math.max(0.03 * mm, 0.02 * len);
      let ok = true;
      for (let j = a + 1; j < b; j++) {
        const ij = (i0 + j) % n;
        const dv = Math.abs(cx * (s.y[ij] - s.y[ia]) - cy * (s.x[ij] - s.x[ia])) / Math.max(1e-9, len);
        if (dv > tol) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
      lastGood = b;
      b++;
    }
    const ia = (i0 + a) % n, ib = (i0 + lastGood) % n;
    out.push(Math.hypot(s.x[ib] - s.x[ia], s.y[ib] - s.y[ia]) / mm);
    a = lastGood;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Edge evenness, gross excursions
// ---------------------------------------------------------------------------------------------------------------

/** Local roughness p95 and blotchiness (section 3) from dev series (high-pass sigma 1 mm, 5 mm windows). */
export function edgeEvenness(series: readonly DevSeries[]): Evenness {
  const win: number[] = [];
  for (const d of series) {
    const mmStep = stepMmOf(d);
    const sm = gaussCyclic(d.dev, 1 / mmStep, d.incl);
    const W = Math.max(5, Math.round(5 / mmStep));
    for (let a = 0; a + W <= d.s.n; a += W) {
      let s2 = 0, c = 0;
      for (let i = a; i < a + W; i++) {
        if (!d.incl[i] || !Number.isFinite(sm[i])) continue;
        const r = d.dev[i] - sm[i];
        s2 += r * r;
        c++;
      }
      if (c >= W / 2) win.push(Math.sqrt(s2 / c));
    }
  }
  if (!win.length) return { roughP95: NaN, blotchiness: NaN };
  const m = mean(win);
  return { roughP95: quantile(win, 0.95), blotchiness: m > 1e-9 ? sd(win) / m : 0 };
}

/** Runs where |dev low-passed at sigma 1 mm| >= 0.5 h_b, at least 1 mm long, merged when closer than 2 mm. */
export function grossExcursions(series: readonly DevSeries[], halfBandMm: number): { count: number; lengthMm: number } {
  let count = 0, len = 0;
  for (const d of series) {
    const stepMm = stepMmOf(d);
    len += d.s.n * stepMm;
    if (!(halfBandMm > 0)) continue;
    const v = Float64Array.from(d.dev, (x) => (Number.isFinite(x) ? x : 0));
    const sm = gaussCyclic(v, 1 / stepMm);
    const thr = 0.5 * halfBandMm;
    const on = Array.from(sm, (x) => Math.abs(x) >= thr);
    const n = d.s.n;
    if (on.every(Boolean)) {
      count++;
      continue;
    }
    let s0 = on.findIndex((x) => !x);
    let runs = 0, lastEnd = -Infinity;
    for (let k = 0; k < n; k++) {
      const i = (s0 + k) % n;
      if (on[i] && !on[(i - 1 + n) % n]) {
        let e = k;
        while (e + 1 < n && on[(s0 + e + 1) % n]) e++;
        const runMm = (e - k + 1) * stepMm;
        if (runMm >= 1) {
          if ((k - lastEnd) * stepMm >= 2) runs++;
          lastEnd = e;
        }
        k = e;
      }
    }
    count += runs;
  }
  return { count, lengthMm: len };
}

// ---------------------------------------------------------------------------------------------------------------
// Full edge report
// ---------------------------------------------------------------------------------------------------------------

export function edgeMetrics(cut: CutResult, intended: IntendedLine, subject: readonly Ring[], pxPerMm: number, opts: EdgeOptions = {}): EdgeReport {
  const series = devSeries(cut, intended, pxPerMm, opts);
  const dev = devStats(series);
  const margin = marginStats(cut, subject, pxPerMm, intended, opts.marginMm);
  const joints = jointStats(cut, pxPerMm, { corners: opts.corners, smoothMm: opts.jointSmoothMm, minJointDeg: opts.minJointDeg, intended: intended.rings, events: opts.events });
  const evenness = edgeEvenness(series);
  // gross: the dev without the gross exclusion (discrete events stay excluded)
  let grossCount = 0, grossPer100 = NaN;
  if (opts.grossHalfBandMm) {
    const noGross = devSeries(cut, intended, pxPerMm, { ...opts, events: (opts.events ?? []).filter((e) => e.kind !== 'gross'), envelope: opts.envelope });
    const g = grossExcursions(noGross, opts.grossHalfBandMm);
    grossCount = g.count;
    grossPer100 = g.lengthMm > 0 ? (100 * g.count) / g.lengthMm : NaN;
  }
  const lengthMm = series.reduce((a, d) => a + d.s.length, 0) / pxPerMm;
  return { lengthMm, dev, margin, joints, evenness, grossPer100, grossCount, series };
}

// ---------------------------------------------------------------------------------------------------------------
// Subject analysis: corners, curvature, pockets
// ---------------------------------------------------------------------------------------------------------------

export interface SubjectCorner {
  /** Corner point (mask px), outward bisector, turn (rad, + convex) and incoming / outgoing unit directions. */
  p: Vec2;
  turn: number;
  dIn: Vec2;
  dOut: Vec2;
  convex: boolean;
}

/** Subject corners: turn >= minDeg within a 1.5 mm window of the outline resampled at 0.1 mm. */
export function subjectCorners(subject: readonly Ring[], pxPerMm: number, minDeg = 25): SubjectCorner[] {
  const mm = pxPerMm;
  const out: SubjectCorner[] = [];
  for (const ring of subject) {
    if (ring.length < 3) continue;
    const s = sampleRing(ring, 0.1 * mm);
    const tu = sampleTurning(s);
    const conv = signedArea(ring) >= 0 ? 1 : -1;
    const h = Math.max(1, Math.round((0.75 * mm) / s.step));
    const n = s.n;
    const win = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let t = 0;
      for (let k = -h; k <= h; k++) t += tu[(i + k + n) % n];
      win[i] = t;
    }
    const thr = (minDeg * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
      const v = Math.abs(win[i]);
      if (v < thr) continue;
      let isMax = true;
      for (let k = 1; k <= 2 * h; k++)
        if (Math.abs(win[(i + k) % n]) > v || (Math.abs(win[(i - k + n) % n]) >= v && k <= 2 * h)) {
          isMax = false;
          break;
        }
      if (!isMax) continue;
      // tangent directions 2-3 mm before / after
      const a = (i - Math.round((2.5 * mm) / s.step) + n * 4) % n, a2 = (i - Math.round((1.2 * mm) / s.step) + n * 4) % n;
      const b = (i + Math.round((2.5 * mm) / s.step)) % n, b2 = (i + Math.round((1.2 * mm) / s.step)) % n;
      const din = norm([s.x[a2] - s.x[a], s.y[a2] - s.y[a]]);
      const dout = norm([s.x[b] - s.x[b2], s.y[b] - s.y[b2]]);
      out.push({ p: [s.x[i], s.y[i]], turn: win[i] * conv, dIn: din, dOut: dout, convex: win[i] * conv > 0 });
    }
  }
  return out;
}
function norm(v: Vec2): Vec2 {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

/** Mitre point of a convex corner offset by m (mm): the two offset tangent lines meet there. */
export function mitrePoint(c: SubjectCorner, marginMm: number, pxPerMm: number): Vec2 {
  const m = marginMm * pxPerMm;
  // outward normal of a left-paper ring = right of the direction
  const n1: Vec2 = [c.dIn[1], -c.dIn[0]], n2: Vec2 = [c.dOut[1], -c.dOut[0]];
  const p1: Vec2 = [c.p[0] + n1[0] * m, c.p[1] + n1[1] * m], p2: Vec2 = [c.p[0] + n2[0] * m, c.p[1] + n2[1] * m];
  const den = c.dIn[0] * c.dOut[1] - c.dIn[1] * c.dOut[0];
  if (Math.abs(den) < 1e-9) return [c.p[0] + (n1[0] + n2[0]) * 0.5 * m, c.p[1] + (n1[1] + n2[1]) * 0.5 * m];
  const t = ((p2[0] - p1[0]) * c.dOut[1] - (p2[1] - p1[1]) * c.dOut[0]) / den;
  return [p1[0] + c.dIn[0] * t, p1[1] + c.dIn[1] * t];
}

/**
 * Points (every 0.75 mm) covering where a cut corner can sit: from each subject corner out to its mitre point (clamped
 * to the mitre limit at r = 1), plus the corners of the intended line. Passed as `corners` to keep subject corners out
 * of the joint and kink statistics (they are corners, not hand joints).
 */
export function cornerZones(subject: readonly Ring[], intendedRings: readonly Ring[], marginMm: number, pxPerMm: number): Vec2[] {
  const mm = pxPerMm;
  const out: Vec2[] = [];
  const lim = mitreLimitMm(marginMm, asResearch(1)) * mm;
  for (const c of subjectCorners(subject, mm)) {
    out.push(c.p);
    // convex corners: out to the mitre; concave ones: the offset lines meet further out along the bisector too
    if (marginMm <= 0) continue;
    const q = mitrePoint(c, marginMm, mm);
    let dx = q[0] - c.p[0], dy = q[1] - c.p[1];
    const L = Math.hypot(dx, dy);
    if (L > lim) {
      dx *= lim / L;
      dy *= lim / L;
    }
    const n = Math.ceil(Math.min(L, lim) / (0.75 * mm));
    for (let k = 1; k <= n; k++) out.push([c.p[0] + (dx * k) / n, c.p[1] + (dy * k) / n]);
  }
  for (const c of subjectCorners(intendedRings, mm)) out.push(c.p);
  return out;
}

/** D_max mitre limit (mm): m * lerp(1.6, 3.2, r) + 0.5 (design section 4.4 step 2). */
export const mitreLimitMm = (marginMm: number, r: Research) => Math.max(0, marginMm) * (1.6 + 1.6 * Math.min(1, Math.max(0, r))) + 0.5;

export type CornerClass = 'mitre' | 'flat' | 'chop' | 'round' | 'other';
export interface CornerResult {
  cls: CornerClass;
  turnDeg: number;
  /** Chop chord length (mm) and asymmetry (deg) for chops. */
  chordMm?: number;
  asymDeg?: number;
}

/**
 * Corner class of the cut at each convex subject corner (section 10.1). mitre: a cut vertex within D_max of the mitre
 * point turning >= 0.8 x the subject turn; flat: the planned flat beyond D_max (two vertices sharing the turn);
 * chop: a flat >= 0.5 mm across a corner that should be a mitre; round (the machine tell): >= 6 raw vertices per mm
 * of arc, turn CV < 0.2, radius >= 0.3 mm, more than 30 deg.
 */
export function cornerClasses(cut: CutResult, corners: readonly SubjectCorner[], marginMm: number, r: Research, pxPerMm: number): CornerResult[] {
  const mm = pxPerMm;
  const out: CornerResult[] = [];
  const outers = cut.rings.filter((q) => q.length >= 3);
  const sampled = outers.map((q) => ({ raw: q, s: sampleRing(q, 0.05 * mm) }));
  const Dmax = mitreLimitMm(marginMm, r) * mm;
  for (const c of corners) {
    if (!c.convex) continue;
    const theta = c.turn;
    const M = mitrePoint(c, Math.max(0, marginMm), mm);
    const mDist = Math.hypot(M[0] - c.p[0], M[1] - c.p[1]);
    const planned: CornerClass = mDist > Dmax ? 'flat' : 'mitre';
    // nearest cut ring sample to M
    let best = Infinity, bi = -1, bk = -1;
    sampled.forEach(({ s }, k) => {
      for (let i = 0; i < s.n; i++) {
        const d = (s.x[i] - M[0]) ** 2 + (s.y[i] - M[1]) ** 2;
        if (d < best) {
          best = d;
          bi = i;
          bk = k;
        }
      }
    });
    if (bk < 0) continue;
    const { s, raw } = sampled[bk];
    const n = s.n;
    const conv = signedArea(raw) >= 0 ? 1 : -1;
    const R = Math.min(n / 2 - 2, Math.round((Math.min(mDist, Dmax) + 2.5 * mm) / s.step));
    const idx: number[] = [];
    for (let k = -R; k <= R; k++) idx.push((bi + k + n) % n);
    const tu = sampleTurning(s);
    const t = idx.map((i) => tu[i] * conv);
    const total = t.reduce((a, b) => a + b, 0);
    // windowed turn (+-0.2 mm) per sample
    const h = Math.max(1, Math.round((0.2 * mm) / s.step));
    const win = t.map((_, k) => {
      let a = 0;
      for (let j = Math.max(0, k - h); j <= Math.min(t.length - 1, k + h); j++) a += t[j];
      return a;
    });
    let kmax = 0;
    for (let k = 1; k < win.length; k++) if (win[k] > win[kmax]) kmax = k;
    const pAt = (k: number): Vec2 => [s.x[idx[k]], s.y[idx[k]]];
    const dM = (k: number) => Math.hypot(pAt(k)[0] - M[0], pAt(k)[1] - M[1]);
    let cls: CornerClass = 'other';
    let chordMm: number | undefined, asymDeg: number | undefined;
    if (win[kmax] >= 0.8 * theta && dM(kmax) <= Dmax) cls = 'mitre';
    else {
      // two concentrated turns separated by a straight run
      const peaks: number[] = [];
      const order = win.map((v, k) => [v, k] as const).sort((a, b) => b[0] - a[0]);
      for (const [v, k] of order) {
        if (v < 0.15 * theta) break;
        if (peaks.every((p) => Math.abs(p - k) > 2 * h)) peaks.push(k);
        if (peaks.length === 2) break;
      }
      let twoSharp = false;
      if (peaks.length === 2) {
        const [k1, k2] = peaks.sort((a, b) => a - b);
        const sum = win[k1] + win[k2];
        const chord = Math.hypot(pAt(k2)[0] - pAt(k1)[0], pAt(k2)[1] - pAt(k1)[1]) / mm;
        // straight between them
        let straight = true;
        const ax = pAt(k1), bx = pAt(k2);
        const L = Math.hypot(bx[0] - ax[0], bx[1] - ax[1]);
        for (let k = k1 + h; k <= k2 - h; k++) {
          const p = pAt(k);
          const dv = Math.abs((bx[0] - ax[0]) * (p[1] - ax[1]) - (bx[1] - ax[1]) * (p[0] - ax[0])) / Math.max(1e-9, L);
          if (dv > 0.08 * mm) {
            straight = false;
            break;
          }
        }
        if (straight && sum >= 0.7 * theta && chord >= 0.5) {
          twoSharp = true;
          chordMm = chord;
          asymDeg = (Math.abs(win[k1] - win[k2]) / 2) * DEG;
          cls = planned === 'flat' ? 'flat' : 'chop';
        }
      }
      if (!twoSharp) {
        // spread turn: the span holding 90 % of the turn
        const absTot = Math.abs(total);
        if (absTot * DEG > 30) {
          let lo = 0, hi = t.length - 1, acc = absTot;
          while (lo < hi && acc - Math.abs(t[lo]) >= 0.9 * absTot) acc -= Math.abs(t[lo++]);
          while (hi > lo && acc - Math.abs(t[hi]) >= 0.9 * absTot) acc -= Math.abs(t[hi--]);
          const spanMm = ((hi - lo + 1) * s.step) / mm;
          const radius = spanMm / Math.max(1e-6, absTot);
          // raw vertices in the span, their turns
          const pa = pAt(lo), pb = pAt(hi);
          const rawIdx = rawVerticesBetween(raw, pa, pb, mm);
          const rawTurns = rawIdx.map((i) => {
            const m2 = raw.length;
            const p = raw[(i - 1 + m2) % m2], q = raw[i], u = raw[(i + 1) % m2];
            const ax = q[0] - p[0], ay = q[1] - p[1], bx = u[0] - q[0], by = u[1] - q[1];
            return Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * conv;
          });
          const density = rawIdx.length / Math.max(1e-6, spanMm);
          const cvT = rawTurns.length > 2 ? sd(rawTurns) / Math.max(1e-9, Math.abs(mean(rawTurns))) : Infinity;
          if (density >= 6 && cvT < 0.2 && radius >= 0.3) cls = 'round';
        }
      }
    }
    out.push({ cls, turnDeg: theta * DEG, chordMm, asymDeg });
  }
  return out;
}

/** Indices of raw ring vertices on the shorter arc between the vertices nearest to a and b. */
function rawVerticesBetween(raw: readonly Vec2[], a: Vec2, b: Vec2, _mm: number): number[] {
  const n = raw.length;
  let ia = 0, ib = 0, da = Infinity, db = Infinity;
  for (let i = 0; i < n; i++) {
    const d1 = (raw[i][0] - a[0]) ** 2 + (raw[i][1] - a[1]) ** 2;
    const d2 = (raw[i][0] - b[0]) ** 2 + (raw[i][1] - b[1]) ** 2;
    if (d1 < da) {
      da = d1;
      ia = i;
    }
    if (d2 < db) {
      db = d2;
      ib = i;
    }
  }
  const fwd = (ib - ia + n) % n, bwd = (ia - ib + n) % n;
  const out: number[] = [];
  if (fwd <= bwd) for (let k = 0; k <= fwd; k++) out.push((ia + k) % n);
  else for (let k = 0; k <= bwd; k++) out.push((ib + k) % n);
  return out;
}

/** Local curvature (1/mm, + convex) of the subject at each 0.1 mm sample (circle through +-1 mm). */
export function subjectCurvature(subject: readonly Ring[], pxPerMm: number): { idx: SegIndex; kappa: Float64Array[]; rings: Ring[] } {
  const mm = pxPerMm;
  const rings: Ring[] = [];
  const kappa: Float64Array[] = [];
  for (const ring of subject) {
    if (ring.length < 3) continue;
    const s = sampleRing(ring, 0.1 * mm);
    const n = s.n, k = Math.max(1, Math.round(mm / s.step));
    const kap = new Float64Array(n);
    const conv = signedArea(ring) >= 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = (i - k + n) % n, c = (i + k) % n;
      const ax = s.x[a], ay = s.y[a], bx = s.x[i], by = s.y[i], cx = s.x[c], cy = s.y[c];
      const ab = Math.hypot(bx - ax, by - ay), bc = Math.hypot(cx - bx, cy - by), ca = Math.hypot(ax - cx, ay - cy);
      const cr = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      kap[i] = ((2 * cr) / Math.max(1e-12, ab * bc * ca)) * mm * conv;
    }
    const pts: Ring = [];
    for (let i = 0; i < n; i++) pts.push([s.x[i], s.y[i]]);
    rings.push(pts);
    kappa.push(kap);
  }
  return { idx: new SegIndex(rings, 0.75 * mm), kappa, rings };
}

/** RMS dev in the most curved third of the outline divided by the least curved third (by subject |curvature|). */
export function tightThirdRatio(series: readonly DevSeries[], subject: readonly Ring[], pxPerMm: number): number {
  const sc = subjectCurvature(subject, pxPerMm);
  const pairs: [number, number][] = [];
  for (const d of series) {
    if (!d.outer) continue;
    for (let i = 0; i < d.s.n; i++) {
      if (!d.incl[i]) continue;
      const h = sc.idx.nearest(d.s.x[i], d.s.y[i]);
      if (!h) continue;
      const k = Math.abs(sc.kappa[h.ring][SegIndex.vertexOf(h, sc.rings[h.ring].length)]);
      pairs.push([k, d.dev[i]]);
    }
  }
  if (pairs.length < 30) return NaN;
  pairs.sort((a, b) => a[0] - b[0]);
  const t = Math.floor(pairs.length / 3);
  const lo = pairs.slice(0, t).map((p) => p[1]), hi = pairs.slice(pairs.length - t).map((p) => p[1]);
  return rms(hi) / Math.max(1e-9, rms(lo));
}

/** Hull pockets of the largest outer subject ring with depth >= minDepthMm. */
export interface Pocket {
  /** Deepest subject point, the offset bottom (subject offset by m) and the mouth chord ends. */
  bottom: Vec2;
  offsetBottom: Vec2;
  a: Vec2;
  b: Vec2;
  depthMm: number;
  widthMm: number;
  areaMm2: number;
}
export function subjectPockets(subject: readonly Ring[], marginMm: number, pxPerMm: number, minDepthMm = 1): Pocket[] {
  const mm = pxPerMm;
  const outers = subject.filter((r) => signedArea(r) > 0);
  if (!outers.length) return [];
  const big = outers.reduce((a, b) => (area(b) > area(a) ? b : a));
  const s = sampleRing(big, 0.25 * mm);
  const n = s.n;
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) pts.push([s.x[i], s.y[i]]);
  const hull = hullIndices(pts);
  const sidx = new SegIndex(subject, 0.75 * mm);
  const out: Pocket[] = [];
  for (let k = 0; k < hull.length; k++) {
    const i = hull[k], j = hull[(k + 1) % hull.length];
    const span = (j - i + n) % n;
    if (span < 2) continue;
    const A = pts[i], B = pts[j];
    const cx = B[0] - A[0], cy = B[1] - A[1], L = Math.hypot(cx, cy);
    if (L < 1e-9) continue;
    let dmax = 0, kb = i, ar = 0;
    for (let q = 1; q < span; q++) {
      const p = pts[(i + q) % n];
      const dv = Math.abs(cx * (p[1] - A[1]) - cy * (p[0] - A[0])) / L;
      if (dv > dmax) {
        dmax = dv;
        kb = (i + q) % n;
      }
    }
    // pocket area (polygon span + chord)
    for (let q = 0; q <= span; q++) {
      const p = pts[(i + q) % n], u = pts[(i + q + 1) % n];
      if (q === span) ar += p[0] * A[1] - A[0] * p[1];
      else ar += p[0] * u[1] - u[0] * p[1];
    }
    const depthMm = dmax / mm;
    if (depthMm < minDepthMm) continue;
    const P = pts[kb];
    // direction from the bottom toward the chord (into the waste)
    const t = ((P[0] - A[0]) * cx + (P[1] - A[1]) * cy) / (L * L);
    const foot: Vec2 = [A[0] + cx * t, A[1] + cy * t];
    const dir = norm([foot[0] - P[0], foot[1] - P[1]]);
    let Q: Vec2 = [P[0], P[1]];
    if (marginMm > 0) {
      for (let st = 0.05 * mm; st < dmax + marginMm * mm * 4; st += 0.05 * mm) {
        const c: Vec2 = [P[0] + dir[0] * st, P[1] + dir[1] * st];
        const h = sidx.nearest(c[0], c[1], marginMm * mm * 2);
        Q = c;
        if (!h || h.d >= marginMm * mm) break;
      }
    }
    out.push({ bottom: P, offsetBottom: Q, a: A, b: B, depthMm, widthMm: L / mm, areaMm2: Math.abs(ar) / 2 / (mm * mm) });
  }
  return out;
}
function hullIndices(pts: readonly Vec2[]): number[] {
  const idx = pts.map((_, i) => i).sort((a, b) => pts[a][0] - pts[b][0] || pts[a][1] - pts[b][1]);
  const cross = (o: number, a: number, b: number) => (pts[a][0] - pts[o][0]) * (pts[b][1] - pts[o][1]) - (pts[a][1] - pts[o][1]) * (pts[b][0] - pts[o][0]);
  const lower: number[] = [], upper: number[] = [];
  for (const i of idx) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop();
    lower.push(i);
  }
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop();
    upper.push(i);
  }
  const h = lower.slice(0, -1).concat(upper.slice(0, -1));
  // hull in ring order
  return h.sort((a, b) => a - b);
}

/** Area-weighted share of hull pockets whose cut reaches within max(0.5 mm, 0.25 depth) of the offset bottom. */
export function notchFollow(cut: CutResult, pockets: readonly Pocket[], pxPerMm: number): { share: number; reached: boolean[] } {
  const mm = pxPerMm;
  const idx = new SegIndex(cut.rings.filter((r) => r.length >= 3), 0.75 * mm);
  let wa = 0, wr = 0;
  const reached: boolean[] = [];
  for (const p of pockets) {
    const tol = Math.max(0.5, 0.25 * p.depthMm) * mm;
    const h = idx.nearest(p.offsetBottom[0], p.offsetBottom[1], tol * 1.01);
    const ok = !!h && h.d <= tol;
    reached.push(ok);
    wa += p.areaMm2;
    if (ok) wr += p.areaMm2;
  }
  return { share: wa > 0 ? wr / wa : NaN, reached };
}

/** Chords on tight curves (section 10.1): share of plan spans with R < limit whose cut dips >= 0.03 mm inside. */
export function tightChords(series: readonly DevSeries[], intended: IntendedLine, radiusLimitMm: number): { spans: number; withChord: number; share: number } {
  if (!intended.plan) return { spans: 0, withChord: 0, share: NaN };
  const deepest = new Map<string, number>();
  for (const d of series)
    for (let i = 0; i < d.s.n; i++) {
      const r = d.iRing[i], v = d.iVert[i];
      if (r < 0) continue;
      const R = intended.plan[r].radiusMm[v];
      if (!(R < radiusLimitMm)) continue;
      const key = `${r}:${spanId(intended.plan[r], v, radiusLimitMm)}`;
      deepest.set(key, Math.max(deepest.get(key) ?? 0, Math.abs(d.dev[i])));
    }
  let spans = 0, withChord = 0;
  for (const v of deepest.values()) {
    spans++;
    if (v >= 0.03) withChord++;
  }
  return { spans, withChord, share: spans ? withChord / spans : NaN };
}
function spanId(pr: PlanRing, v: number, lim: number): number {
  const n = pr.pts.length;
  let k = v;
  for (let s = 0; s < n && pr.radiusMm[(k - 1 + n) % n] < lim; s++) k = (k - 1 + n) % n;
  return k;
}

// ---------------------------------------------------------------------------------------------------------------
// Small events (tags, bites, steps) and slits
// ---------------------------------------------------------------------------------------------------------------

export interface EventCounts {
  lengthMm: number;
  tags: number;
  bites: number;
  steps: number;
  slitsOvercut: number;
  slitsAccidental: number;
  slitsAccess: number;
  /** Overcut slit lengths (mm). */
  overcutLenMm: number[];
  per100: { tags: number; bites: number; steps: number; overcut: number; accidental: number };
}

/**
 * Events per 100 mm (section 10.1) on the cut outline: residual against the outline smoothed at sigma 2 mm (events.py);
 * tags = outward peaks >= 0.3 mm high and < 0.6 mm wide at half height; bites = inward peaks >= 0.15 mm deep and
 * < 3 mm wide at half height; steps = lateral offsets >= 0.05 mm within <= 0.2 mm of arc that persist for 0.5 mm.
 * Samples within 1.5 mm of an `exclude` point (subject corners, plan V / mitre points) are skipped.
 * Slits: overcut = starts within concaveRadiusMm (default 1.5) of a concave point in `concave`; access = joins two rings;
 * else accidental.
 */
export function eventRates(cut: CutResult, pxPerMm: number, o: { exclude?: readonly Vec2[]; concave?: readonly Vec2[]; concaveRadiusMm?: number } = {}): EventCounts {
  const mm = pxPerMm;
  let L = 0, tags = 0, bites = 0, steps = 0;
  const near = (x: number, y: number, pts: readonly Vec2[] | undefined, r: number) => (pts ?? []).some((c) => Math.abs(c[0] - x) <= r && Math.abs(c[1] - y) <= r && Math.hypot(c[0] - x, c[1] - y) <= r);
  for (const ring of cut.rings) {
    if (ring.length < 8) continue;
    const s = sampleRing(ring, 0.1 * mm);
    const n = s.n;
    L += s.length / mm;
    const q = lowPassSamples(s, Math.max(0.6, 0.15 * mm) / s.step);
    const big = lowPassSamples(s, (2 * mm) / s.step);
    const conv = signedArea(ring) >= 0 ? 1 : -1;
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n, b = (i + 1) % n;
      let tx = big.x[b] - big.x[a], ty = big.y[b] - big.y[a];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      // outward (waste side) normal of a left-paper ring: right of the tangent
      const nx = ty, ny = -tx;
      res[i] = (((q.x[i] - big.x[i]) * nx + (q.y[i] - big.y[i]) * ny) / mm) * 1;
    }
    void conv;
    const skip = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (near(s.x[i], s.y[i], o.exclude, 1.5 * mm)) skip[i] = 1;
    const stepMm = s.step / mm;
    // peaks
    const peaks = (sign: number, hMin: number, wMax: number) => {
      let c = 0;
      for (let i = 0; i < n; i++) {
        const v = sign * res[i];
        if (v < hMin || skip[i]) continue;
        if (sign * res[(i - 1 + n) % n] > v || sign * res[(i + 1) % n] >= v) continue;
        // prominence-like: drops below half height on both sides within wMax
        let l = 0, r = 0;
        while (l < n / 2 && sign * res[(i - l - 1 + n) % n] > v / 2) l++;
        while (r < n / 2 && sign * res[(i + r + 1) % n] > v / 2) r++;
        const width = (l + r + 1) * stepMm;
        if (width < wMax) c++;
      }
      return c;
    };
    tags += peaks(1, 0.3, 0.6);
    bites += peaks(-1, 0.15, 3);
    // steps: res jumps >= 0.05 mm across 0.2 mm, persisting (mean 0.5 mm before vs after)
    const k2 = Math.max(1, Math.round(0.2 / stepMm)), k5 = Math.max(2, Math.round(0.5 / stepMm));
    let last = -Infinity;
    for (let i = 0; i < n; i++) {
      if (skip[i]) continue;
      const d = res[(i + k2) % n] - res[i];
      if (Math.abs(d) < 0.05) continue;
      let before = 0, after = 0;
      for (let k = 1; k <= k5; k++) {
        before += res[(i - k + n) % n];
        after += res[(i + k2 + k) % n];
      }
      const jump = (after - before) / k5;
      if (Math.abs(jump) >= 0.05 && Math.sign(jump) === Math.sign(d) && i - last > 1 / stepMm) {
        steps++;
        last = i;
      }
    }
  }
  let oc = 0, acc = 0, ax = 0;
  const ocLen: number[] = [];
  const idx = new SegIndex(cut.rings.filter((r) => r.length >= 3), 0.75 * mm);
  for (const sl of cut.slits) {
    if (sl.points.length < 2) continue;
    const a = sl.points[0], b = sl.points[sl.points.length - 1];
    const ha = idx.nearest(a[0], a[1], 0.2 * mm), hb = idx.nearest(b[0], b[1], 0.2 * mm);
    let len = 0;
    for (let i = 1; i < sl.points.length; i++) len += Math.hypot(sl.points[i][0] - sl.points[i - 1][0], sl.points[i][1] - sl.points[i - 1][1]);
    if (ha && hb && ha.ring !== hb.ring) ax++;
    else if (near(a[0], a[1], o.concave, (o.concaveRadiusMm ?? 1.5) * mm)) {
      oc++;
      ocLen.push(len / mm);
    } else acc++;
  }
  const p = (v: number) => (L > 0 ? (100 * v) / L : 0);
  return { lengthMm: L, tags, bites, steps, slitsOvercut: oc, slitsAccidental: acc, slitsAccess: ax, overcutLenMm: ocLen, per100: { tags: p(tags), bites: p(bites), steps: p(steps), overcut: p(oc), accidental: p(acc) } };
}

// ---------------------------------------------------------------------------------------------------------------
// Holes
// ---------------------------------------------------------------------------------------------------------------

export interface HoleResult {
  /** Subject hole centroid (mask px), its area (mm^2) and true inscribed diameter estimate (mm). */
  centroid: Vec2;
  subjectAreaMm2: number;
  cut: boolean;
  /** Cut hole area / planned hole area (plan ring when given, else the subject hole). */
  areaRatio: number;
  facets: number;
  facetLenCv: number;
  /** Lengths of the straight facets (mm). */
  facetsMm: number[];
  /** Access slit ends: distances (mm) to this hole ring and to the other ring it opens into (max of the two ends). */
  accessSlit?: { holeEndMm: number; otherEndMm: number };
}

/** Centroid of a ring (area weighted). */
function ringCentroid(r: readonly Vec2[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-12) return [r[0][0], r[0][1]];
  return [cx / (3 * a), cy / (3 * a)];
}

/**
 * How uneven the facets of small holes are: CV of the facet lengths WITHIN each hole, pooled over holes of one size (sum of squares
 * over the degrees of freedom). One hole of 4 to 7 facets says little by itself; two regular holes with different numbers of facets
 * must not look uneven together, so every hole is measured against its own mean.
 */
export function pooledFacetCv(holes: readonly (readonly number[])[]): number {
  let ss = 0, df = 0;
  for (const f of holes) {
    if (f.length < 2) continue;
    const m = Math.max(1e-9, mean(f));
    for (const v of f) ss += (v / m - 1) ** 2;
    df += f.length - 1;
  }
  return df > 0 ? Math.sqrt(ss / df) : NaN;
}

/**
 * Matches subject holes to cut holes: the cut hole over the middle of the drawn one, else the one that was cut inside it (a hole snipped
 * on a fold is a half moon beside the middle).
 */
export function holeMetrics(cut: CutResult, subjectHoles: readonly Ring[], pxPerMm: number, plannedHoles?: readonly Ring[]): HoleResult[] {
  const mm = pxPerMm;
  const cutHoles = cut.rings.filter((r) => r.length >= 3 && signedArea(r) < 0);
  const others = new SegIndex(cut.rings.filter((r) => r.length >= 3), 0.75 * mm);
  return subjectHoles.map((h) => {
    const c = ringCentroid(h);
    const ch =
      cutHoles.find((r) => pointInRing(c[0], c[1], r)) ??
      cutHoles.find((r) => {
        const q = ringCentroid(r);
        return pointInRing(q[0], q[1], h);
      });
    const planned = plannedHoles?.find((r) => pointInRing(c[0], c[1], r)) ?? h;
    const res: HoleResult = { centroid: c, subjectAreaMm2: area(h) / (mm * mm), cut: !!ch, areaRatio: 0, facets: 0, facetLenCv: NaN, facetsMm: [] };
    if (!ch) return res;
    res.areaRatio = area(ch) / Math.max(1e-9, area(planned));
    const f = straightFacets(ch, mm).filter((l) => l > 0.02);
    res.facets = f.length;
    res.facetsMm = f;
    res.facetLenCv = f.length > 1 ? sd(f) / Math.max(1e-9, mean(f)) : NaN;
    // access slit: a slit with one end on this hole ring and the other on another ring
    const holeIdx = new SegIndex([ch], 0.5 * mm);
    for (const sl of cut.slits) {
      if (sl.points.length < 2) continue;
      const a = sl.points[0], b = sl.points[sl.points.length - 1];
      const da = holeIdx.nearest(a[0], a[1], 2 * mm), db = holeIdx.nearest(b[0], b[1], 2 * mm);
      const hEnd = da && (!db || da.d <= db.d) ? a : db ? b : null;
      if (!hEnd) continue;
      const oEnd = hEnd === a ? b : a;
      const hd = (hEnd === a ? da! : db!).d / mm;
      const ho = others.nearest(oEnd[0], oEnd[1], 2 * mm);
      if (!ho || cut.rings[ho.ring] === ch) continue;
      if (hd > 1 || ho.d / mm > 1) continue;
      const cand = { holeEndMm: hd, otherEndMm: ho.d / mm };
      if (!res.accessSlit || cand.holeEndMm + cand.otherEndMm < res.accessSlit.holeEndMm + res.accessSlit.otherEndMm) res.accessSlit = cand;
    }
    return res;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Validity (section 8)
// ---------------------------------------------------------------------------------------------------------------

export interface ValidityOptions {
  /** Check hole walls >= this (mm) except across access slits; default 0.25. 0 disables. */
  minWallMm?: number;
  /** Max distance (mm) of an access slit end from its rings; default 0.1. */
  accessEndMm?: number;
}

/** Problems with a CutResult (empty = valid). */
export function validity(cut: CutResult, pxPerMm: number, o: ValidityOptions = {}): string[] {
  const mm = pxPerMm;
  const bad: string[] = [];
  const rings = cut.rings;
  rings.forEach((r, i) => {
    if (r.length < 3) bad.push(`ring ${i}: < 3 points`);
    if (r.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) bad.push(`ring ${i}: non-finite`);
  });
  const ok = rings.filter((r) => r.length >= 3);
  // orientation vs nesting
  const depth = ok.map((r, i) => {
    let d = 0;
    const [px, py] = r[0];
    ok.forEach((q, j) => {
      if (j !== i && pointInRing(px, py, q)) d++;
    });
    return d;
  });
  ok.forEach((r, i) => {
    const sa = signedArea(r);
    if (depth[i] % 2 === 0 && !(sa > 0)) bad.push(`ring ${i}: outer not positive`);
    if (depth[i] % 2 === 1 && !(sa < 0)) bad.push(`ring ${i}: hole not negative`);
  });
  // self intersections and ring-ring crossings
  const idx = new SegIndex(ok, 0.75 * mm);
  ok.forEach((r, i) => {
    const n = r.length;
    let self = 0, cross = 0;
    for (let k = 0; k < n && self + cross < 1; k++) {
      const a = r[k], b = r[(k + 1) % n];
      if (idx.crosses(a, b, i)) cross++;
    }
    // self: brute-force-ish via a per-ring index excluding adjacent segments
    const own = new SegIndex([r], 0.75 * mm);
    void own;
    if (ringSelfCrosses(r, mm)) self++;
    if (self) bad.push(`ring ${i}: self-intersection`);
    if (cross) bad.push(`ring ${i}: crosses another ring`);
  });
  // slits: start on (or within 0.1 mm of) an edge, tip inside the paper
  const endTol = (o.accessEndMm ?? 0.1) * mm;
  cut.slits.forEach((sl, k) => {
    if (sl.points.length < 2) {
      bad.push(`slit ${k}: < 2 points`);
      return;
    }
    const a = sl.points[0], b = sl.points[sl.points.length - 1];
    const ha = idx.nearest(a[0], a[1], 0.5 * mm), hb = idx.nearest(b[0], b[1], 0.5 * mm);
    const access = !!ha && !!hb && ha.ring !== hb.ring && ha.d <= 0.5 * mm && hb.d <= 0.5 * mm;
    if (access) {
      if (ha!.d > endTol || hb!.d > endTol) bad.push(`slit ${k}: access slit end ${(Math.max(ha!.d, hb!.d) / mm).toFixed(2)} mm from its ring`);
      return;
    }
    if (!ha || ha.d > 0.15 * mm) bad.push(`slit ${k}: does not start at the edge (${ha ? (ha.d / mm).toFixed(2) : '>0.5'} mm)`);
    if (!insidePaper(b[0], b[1], ok)) bad.push(`slit ${k}: tip outside the paper`);
  });
  // hole walls
  const minWall = (o.minWallMm ?? 0.25) * mm;
  if (minWall > 0) {
    const accessEnds: Vec2[] = [];
    for (const sl of cut.slits) for (const p of sl.points) accessEnds.push(p);
    ok.forEach((r, i) => {
      if (signedArea(r) >= 0) return;
      const s = sampleRing(r, 0.1 * mm);
      let thin = 0;
      for (let k = 0; k < s.n; k++) {
        const h = idx.nearest(s.x[k], s.y[k], minWall, i);
        if (h && h.d < minWall && !accessEnds.some((p) => Math.hypot(p[0] - s.x[k], p[1] - s.y[k]) < 0.6 * mm)) thin++;
      }
      if (thin) bad.push(`hole ${i}: wall < ${(minWall / mm).toFixed(2)} mm at ${thin} samples`);
    });
  }
  return bad;
}

/** Proper self-crossing of a ring (grid broad phase, adjacent segments skipped). */
function ringSelfCrosses(r: readonly Vec2[], mm: number): boolean {
  const n = r.length;
  if (n < 4) return false;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of r) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  let tot = 0;
  for (let i = 0; i < n; i++) tot += Math.abs(r[(i + 1) % n][0] - r[i][0]) + Math.abs(r[(i + 1) % n][1] - r[i][1]);
  const cell = Math.max(1e-6, (2 * tot) / n, Math.max(maxX - minX, maxY - minY) / 2048, 0.05 * mm);
  const gw = Math.ceil((maxX - minX) / cell) + 1;
  const grid = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    const x0 = Math.floor((Math.min(a[0], b[0]) - minX) / cell), x1 = Math.floor((Math.max(a[0], b[0]) - minX) / cell);
    const y0 = Math.floor((Math.min(a[1], b[1]) - minY) / cell), y1 = Math.floor((Math.max(a[1], b[1]) - minY) / cell);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = y * gw + x;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(i);
      }
  }
  for (const l of grid.values())
    for (let p = 0; p < l.length; p++)
      for (let q = p + 1; q < l.length; q++) {
        let i = l[p], j = l[q];
        if (i > j) [i, j] = [j, i];
        if (j - i <= 1 || (i === 0 && j === n - 1)) continue;
        if (segmentIntersection(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return true;
      }
  return false;
}

/** Hausdorff distance (mm) between two ring sets (sampled at 0.1 mm). */
export function hausdorffMm(a: readonly Ring[], b: readonly Ring[], pxPerMm: number): number {
  const mm = pxPerMm;
  const ia = new SegIndex(a, 0.75 * mm), ib = new SegIndex(b, 0.75 * mm);
  let worst = 0;
  const dir = (from: readonly Ring[], to: SegIndex) => {
    for (const r of from) {
      if (r.length < 3) continue;
      const s = sampleRing(r, 0.1 * mm);
      for (let i = 0; i < s.n; i++) {
        const h = to.nearest(s.x[i], s.y[i]);
        if (h && h.d > worst) worst = h.d;
      }
    }
  };
  dir(a, ib);
  dir(b, ia);
  return worst / mm;
}

/** Plan points of a kind (mask px), e.g. the V bottoms and mitre points to exclude from small events. */
export function planPoints(plan: readonly PlanRing[] | undefined, kinds: readonly number[]): Vec2[] {
  const out: Vec2[] = [];
  for (const pr of plan ?? []) for (let i = 0; i < pr.pts.length; i++) if (kinds.includes(pr.kind[i])) out.push(pr.pts[i]);
  return out;
}
export const CORNER_KINDS = [PK_MITRE, PK_FLAT, PK_V] as const;
