/**
 * Scissors execution: what the hand DOES along a scissors plan ring. OWNER: scissors-execute.
 * Design: the scissors v2 design notes (not in repo), sections 2.2, 2.3, 5 and 7.
 *
 * A plan ring (cut/plan.ts) is the line the hand intends. Along it the hand
 *  - re-aims only when its heading has drifted theta_turn from the plan: FACETS (a Daycare hand every 10-17 mm on a
 *    40 mm disc, a master paper artist every 1-3 mm and steered in between; even God-like cuts chords where no
 *    blade can steer);
 *  - cuts in STROKES, one per closing of the blades (10 mm for a child, 15-30 mm for a grown hand). Every facet ends at
 *    a closing. All sideways errors (drift, uneven margin, caution, heading, big bumps) are drawn at the ends of the
 *    strokes and nowhere else, so a stroke is one clean line, and on a curve they never bend the line back against
 *    it. How long the strokes are (L50, thetaTurn, steer) and how shaky the hand is (sigmaE, traceSigma, joinSigma,
 *    all x roughness) are two separate things;
 *  - wanders with a mean-reverting drift (an Ornstein-Uhlenbeck process whose sd and correlation length come straight
 *    from the level table), wider where the cut is awkward or across the grain;
 *  - restarts off the old line at some closings (jogs, hangnails, restart notches, chewed ends with blunt blades,
 *    ticks at concave joins);
 *  - pauses to REGRIP every 20-60 mm (a jump in the drift, a kink on curves);
 *  - has corner habits (chopped, rounded with 2-3 facets, torn tags, clean mitres), overcuts and undershoots at
 *    V notches, refinement jogs at pocket shoulders, gross excursions from the piece's shared pool, accidental
 *    snips (below Weekend crafter), and blunt-blade marks (chews, torn micro-stretches, folded-over lips);
 *  - is capped so lettering survives: a floor, small-work soft caps, neighbour clamps, events <= 0.4 x stroke.
 *
 * Randomness: hash streams keyed by (ring seed, purpose, arc cell in mm). Never Math.random, never draw order:
 * copies get the same defect kinds at other places, a re-cut keeps fine features where they were.
 * Units: lengths in mm unless named ...Px; mask px = mm * pxPerMm.
 */
import { asResearch } from '../model/skill';
import type { PaperTypeId, Vec2 } from '../model/types';
import { signedArea, type Ring } from '../geometry/polygon';
import { noise1D } from '../geometry/noise';
import { Rng } from '../util/random';
import { grainPull } from '../model/grain';
import { grainFactor } from './context';
import { atLevel, bladeSharpnessFor, fuzzOf, grainAlong, hash32, hashU01, minFeatureMm, overcutSpec, roughFactor, type Level7 } from './scale';
import { PK_CHORD, PK_FLAT, PK_MITRE, PK_SHOULDER, PK_V, type PlanRing, type ScissorsPlan } from './planTypes';
import type { Slit } from './path';
import { handTrace } from './trace';
import { giveWay } from './giveWay';

// ---------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mod = (v: number, m: number): number => ((v % m) + m) % m;
const DEG = Math.PI / 180;

/** Standard normal from a hash stream (Box-Muller on two hashed uniforms). */
export function gaussH(seed: number, i: number): number {
  const u1 = (hash32(seed, 2 * i) + 0.5) / 4294967296;
  const u2 = hashU01(seed, 2 * i + 1);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** A small PRNG for the several draws of one event site (seeded by purpose and arc cell, not by draw order). */
const site = (seed: number, purpose: number, cell: number): Rng => new Rng(hash32(hash32(seed, purpose), cell));

/** noise1D (Catmull-Rom over uniform [-1, 1] nodes) has an RMS of 0.522: this makes it unit RMS. */
const N1_NORM = 1 / 0.5217;

// stream purposes
const S_OU = 0x0a11, S_JUMP = 0x0a12, S_WOB = 0x0b01, S_RG = 0x0c01, S_KINK = 0x0c02, S_FAC = 0x0d01, S_SNIP = 0x0e01;
const S_JOIN = 0x0f01, S_CORNER = 0x1001, S_V = 0x1002, S_SH = 0x1003, S_ACC = 0x1101, S_TORN = 0x1201, S_LIP = 0x1301;
const S_LURCH = 0x1401, S_BOW = 0x1501;

// ---------------------------------------------------------------------------------------------------------------
// Parameters (section 7 tables at LEVELS = ladder 0, .125, .25, .375, .5, .625, .75; God-like by kind rule)
// ---------------------------------------------------------------------------------------------------------------

export interface SnipParams {
  ladder: number;
  r: number;
  h: number;
  ps: number;
  /** Roughness factor, roughFactor() (scale.ts): 0.6 + 0.8 roughness up to 0.5, steeper above (section 2.3). */
  rf: number;
  /** Blade sharpness 0..1, dullness (1 - sharpness) x fuzz(paper), and dullness^2 clamped for rates. */
  sharpness: number;
  dull: number;
  dull2: number;
  fuzz: number;
  safety: boolean;
  thick: boolean;
  // lateral error (mm)
  sigmaE: number;
  ell: number;
  sigmaW: number;
  kA: number;
  cA: number;
  // facets
  thetaTurn: number; // rad
  lTight: number; // mm, already x ps
  steer: number;
  bow: number;
  /** Smallest radius the blade can steer (mm, x ps, x1.3 on thick paper). */
  rMin: number;
  // snips and joins
  L50: number;
  spread: number;
  fullClosure: number;
  joinSigma: number; // rad
  /** Chance that a stroke end on a curve bends against the curve. */
  turnBack: number;
  jogLo: number;
  jogHi: number;
  rhoS: number;
  G: number;
  sigmaR: number;
  kinkSigma: number; // rad
  /** Share of a skilled hand's regrips that leave a real chord-and-kink (>= ~8 deg joint) rather than a hairline heading change. */
  kinkP: number;
  /** Heading error (rad) a real regrip kink leaves at its joint; the joint's turn is about 2x this. */
  kinkPhi: number;
  /** Chance a regrip also leaves one tiny tag (a sliver of waste the blade did not quite sever). */
  regripTag: number;
  /** Height (mm) of that tag: about half a mm, a nub rather than a spur. */
  tagMm: number;
  /** Hand trace (cut/trace.ts): stroke length (mm), sideways error of a stroke end (mm), share of a curve cut straight. */
  traceStroke: number;
  traceSigma: number;
  traceFlat: number;
  /** Roundish holes: the oval and three-lobe irregularity as a share of the hole radius. */
  holeOval: number;
  holeLobe: number;
  hangnail: number;
  hangLen: [number, number];
  hangWidth: [number, number];
  notch: number;
  chew: number;
  /** Chance that a closing inside a chew zone chews. */
  chewEnd: number;
  overshoot: number;
  /** The least inward turn (rad, over seven joints) at which the blade runs straight on. */
  overshootTurn: number;
  // corners
  chop: number;
  chopChord: [number, number];
  chopAsym: [number, number]; // rad
  round: number;
  tornTag: number;
  overcut: number;
  overcutMean: number;
  overcutMax: number;
  undershootP: number;
  undershootMax: number;
  refineJog: number;
  inward: number;
  // other mistakes
  accidentalPerM: number;
  accLen: [number, number];
  tornStretchPer100: number;
  lipPer100: number;
  // holes
  closureMark: number;
  entryTick: number;
  foldSlip: [number, number];
}

export interface SnipParamInput {
  /** Ladder skill s (look.cut.skill), research index r, beyondHumanScale h, beyondPhysicsScale ps. */
  ladder: number;
  r: number;
  human: number;
  physics: number;
  /** look.cut.roughness 0..1. */
  rough: number;
  paper: PaperTypeId;
  thicknessMm: number;
  /** ctx.bladeSharpness (the future Materials channel); default bladeSharpnessFor(ladder). */
  sharpness?: number;
}

export function snipParams(o: SnipParamInput): SnipParams {
  const s = clamp01(o.ladder);
  const h = clamp01(o.human);
  const ps = Number.isFinite(o.physics) ? o.physics : 1;
  const r = asResearch(o.r);
  const L = (v: Level7): number => atLevel(s, v);
  /** M (mistake rate) and J (jitter, error size): x h. */
  const J = (v: Level7): number => L(v) * h;
  /** Q (quality, higher is better): perfect - (perfect - v) h. */
  const Q = (v: Level7): number => 1 - (1 - L(v)) * h;
  /** P (physical limit): x ps. */
  const Pk = (v: Level7): number => L(v) * ps;
  const rf = roughFactor(o.rough);
  const sharpness = clamp01(Number.isFinite(o.sharpness) ? (o.sharpness as number) : bladeSharpnessFor(s));
  const fuzz = fuzzOf(o.paper);
  const dull = (1 - sharpness) * fuzz;
  const dull2 = Math.min(1.25, dull * dull);
  const safety = sharpness < 0.3;
  const thick = o.thicknessMm >= 0.25;
  const pair = (lo: Level7, hi: Level7, k = 1): [number, number] => [J(lo) * k, J(hi) * k];
  return {
    ladder: s,
    r,
    h,
    ps,
    rf,
    sharpness,
    dull,
    dull2,
    fuzz,
    safety,
    thick,
    sigmaE: J([1.2, 1.0, 0.8, 0.45, 0.25, 0.16, 0.08]) * rf * (1 + 0.5 * dull),
    ell: L([20, 17, 14, 9, 6, 7, 8]),
    sigmaW: J([0.15, 0.13, 0.12, 0.08, 0.05, 0.04, 0.03]) * rf,
    kA: L([1.2, 1.2, 1.2, 1.6, 2.4, 2.2, 1.3]),
    cA: J([0.8, 0.7, 0.6, 0.35, 0.15, 0.08, 0.04]),
    thetaTurn: L([25, 22, 18, 17, 16, 13, 8]) * DEG,
    lTight: Pk([4, 3.5, 3, 2, 1.4, 1.2, 1.0]),
    steer: Q([0.05, 0.15, 0.3, 0.52, 0.6, 0.75, 0.97]) * (thick ? 0.85 : 1),
    // (blind-judge computer-drawn pass: a kid's straight snip barely sags; a deep bow ate the joint turn and a disc
    // read as a smooth wobbly circle instead of 8-13 flat facets)
    bow: J([0.01, 0.009, 0.008, 0.005, 0, 0, 0]),
    rMin: minFeatureMm('scissors', r).radiusMm * ps * (thick ? 1.3 : 1),
    L50: L([10, 10, 10, 15, 24, 29, 33]) * (safety ? 0.7 : 1) * (thick ? 0.75 : 1),
    spread: L([0.4, 0.4, 0.38, 0.3, 0.25, 0.2, 0.15]),
    fullClosure: J([0.95, 0.9, 0.85, 0.6, 0.3, 0.15, 0.05]),
    turnBack: J([0.12, 0.08, 0.05, 0.03, 0, 0, 0]),
    joinSigma: J([12, 10, 8, 5, 3, 2.5, 2]) * DEG,
    // restart offsets (fixer, blind-judge F1): real kid cuts show no 90 deg steps; the restarted snip starts at most
    // ~1 mm off the old line at Daycare (<= .4 mm at Kindergarten) and converges back as a tapered tag / shallow V
    jogLo: J([0.2, 0.17, 0.1, 0.08, 0.05, 0.04, 0.02]) * rf * (safety ? 1.3 : 1),
    jogHi: J([0.9, 0.7, 0.4, 0.3, 0.2, 0.12, 0.05]) * rf * (safety ? 1.3 : 1),
    rhoS: L([3, 2.6, 2.2, 1.5, 1, 0.8, 0.6]),
    G: L([20, 22, 25, 35, 50, 55, 60]),
    sigmaR: J([1, 0.8, 0.6, 0.3, 0.12, 0.08, 0.05]) * rf,
    kinkSigma: J([17, 17, 16, 13, 12, 11, 10]) * DEG,
    // the skilled hand's regrip trace (owner: Master = small but visible imperfections; God-like none, J scales to 0)
    kinkP: J([0, 0, 0, 0, 0.21, 0.16, 0.12]), // skill model E.1.6
    kinkPhi: J([0, 0, 0, 0, 9, 13, 13]) * DEG,
    regripTag: J([0, 0, 0, 0, 0.1, 0.04, 0.01]),
    tagMm: L([0.5, 0.5, 0.5, 0.5, 0.4, 0.48, 0.45]),
    // the hand trace (x h: none at God-like)
    // (sizes sit at the top of each level's calibrated deviation band: visible at Master, still a skilled hand)
    traceStroke: L([13, 13, 14, 16, 17, 16, 15]),
    traceSigma: J([0.25, 0.25, 0.25, 0.3, 0.24, 0.16, 0.1]) * rf,
    traceFlat: J([0, 0, 0, 0.1, 0.16, 0.11, 0.07]),
    // a hand-cut round hole is never a true circle (x h: none at God-like)
    holeOval: J([0.015, 0.015, 0.015, 0.02, 0.03, 0.035, 0.035]),
    holeLobe: J([0, 0, 0, 0.01, 0.015, 0.02, 0.02]),
    hangnail: J([0.22, 0.2, 0.17, 0.06, 0.02, 0.01, 0]) * rf,
    hangLen: pair([1, 0.9, 0.8, 0.6, 0.45, 0.35, 0.3], [3.2, 2.8, 2.5, 1.8, 1, 0.8, 0.6]),
    hangWidth: pair([0.35, 0.32, 0.3, 0.2, 0.12, 0.1, 0.08], [0.9, 0.8, 0.7, 0.5, 0.3, 0.2, 0.15]),
    notch: J([0.12, 0.1, 0.1, 0.07, 0.22, 0.08, 0]) * rf,
    chew: Math.min(0.5, 0.4 * dull2 * rf),
    chewEnd: Math.min(0.75, 2.2 * dull2 * rf * L([1, 0.4, 0.35, 0.5, 1, 1, 1])),
    // (most strokes now end where the line turns, so there are more places for it: a smaller chance at each)
    overshoot: J([0.09, 0.07, 0.08, 0.07, 0.05, 0.03, 0]),
    overshootTurn: L([3, 3, 3, 3, 30, 30, 30]) * DEG,
    chop: J([0.35, 0.3, 0.25, 0.15, 0.05, 0.02, 0]) * (thick && s < 0.375 ? 1.3 : 1),
    chopChord: pair([2, 1.8, 1.6, 1, 0.5, 0.3, 0.3], [4, 3.5, 2.8, 2, 1.2, 0.8, 0.8]),
    chopAsym: [J([15, 15, 15, 8, 4, 2, 2]) * DEG, J([28, 28, 28, 20, 12, 8, 8]) * DEG],
    round: J([0.2, 0.2, 0.2, 0.15, 0.05, 0.02, 0]),
    tornTag: J([0.25, 0.22, 0.2, 0.1, 0.04, 0.01, 0]) * rf,
    overcut: overcutSpec('scissors', r).probability * h,
    overcutMean: J([3.5, 3.2, 3, 1.5, 0.6, 0.45, 0.35]),
    overcutMax: J([8, 7, 6, 3, 1.2, 0.8, 0.5]),
    undershootP: J([0.25, 0.22, 0.2, 0.1, 0.05, 0.03, 0.01]),
    undershootMax: J([3, 2.5, 2, 0.8, 0.3, 0.2, 0.1]),
    refineJog: J([0, 0.2, 0.35, 0.25, 0.1, 0.05, 0]),
    inward: J([1.5, 1.25, 1, 0.5, 0.2, 0.15, 0.1]),
    accidentalPerM: J([2.6, 1.9, 1.6, 0.5, 0, 0, 0]),
    accLen: pair([3, 3, 3, 2, 2, 2, 2], [10, 9, 8, 5, 5, 5, 5]),
    tornStretchPer100: 4 * dull2 * rf,
    lipPer100: fuzz >= 1 ? 1.5 * dull2 * rf : 0,
    // even a skilled hand leaves a trace where a hole's loop closes or the tip went in (blind-judge F6)
    closureMark: J([0.8, 0.8, 0.7, 0.6, 0.45, 0.4, 0.4]),
    entryTick: J([0, 0, 0, 0.35, 0.2, 0.2, 0.2]),
    foldSlip: pair([2, 1.5, 1, 0.5, 0.2, 0.15, 0.1], [4, 3.5, 3, 2, 1, 0.6, 0.2]),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Lateral process (section 5.2): OU drift x with regrip jumps, fine wobble w
// ---------------------------------------------------------------------------------------------------------------

/** Discretisation step of the drift (mm). */
export const LATERAL_STEP_MM = 0.25;

export interface LateralOpts {
  /** Length of the run (mm); a closed loop when `closed`. */
  lengthMm: number;
  seed: number;
  sigmaE: number;
  ell: number;
  sigmaW: number;
  /** Wobble wavelength (mm, 1.5-5). */
  lambdaW: number;
  sigmaR: number;
  /** Mean regrip spacing (mm) the jump variance is budgeted for. */
  meanGapMm: number;
  /** Regrip positions (mm along the run, sorted). */
  regrips: readonly number[];
  /** Hash keys of the regrip jumps, one per regrip (default: the regrip's quarter-mm ring-arc cell). */
  regripKeys?: readonly number[];
  closed: boolean;
  /** Arc (mm) of the run's start in the ring's own frame: noise cells are keyed by ring arc, not run arc. */
  startArcMm?: number;
}

/**
 * Samples i = 0..N at u_i = min(i * step, length): x = mean-reverting drift (stationary sd sigma_e including the
 * regrip jumps, correlation length ell), w = fine wobble (RMS sigma_w). Closed loops are bridged over the last
 * min(2 ell, P / 3) mm (x) and the last wavelength (w), so the loop closes without a step.
 */
export function lateralSeries(o: LateralOpts): { x: Float64Array; w: Float64Array; step: number; n: number } {
  const Lm = Math.max(LATERAL_STEP_MM, o.lengthMm);
  const step = LATERAL_STEP_MM;
  const N = Math.max(2, Math.ceil(Lm / step));
  const x = new Float64Array(N + 1);
  const w = new Float64Array(N + 1);
  const a0 = o.startArcMm ?? 0;
  const cellOf = (u: number): number => Math.floor((o.closed ? mod(u + a0, Lm) : u + a0) / step);
  const sOU = hash32(o.seed, S_OU), sJ = hash32(o.seed, S_JUMP);
  if (o.sigmaE > 0 && o.ell > 0) {
    const rho = Math.exp(-step / o.ell);
    // Regrip jumps inject sigma_r^2 every G mm into a process that forgets at rate 2 / ell: their stationary
    // (time-averaged) variance is sigma_r^2 ell / (2 G). The drift's own variance makes up the rest of sigma_e^2.
    // (The design's sigma_r^2 / (1 - exp(-2G / ell)) is the variance just after a jump, not the average: with it the
    // Daycare total came out 26 % low.)
    const jumpVar = o.sigmaR > 0 && o.meanGapMm > 0 ? (o.sigmaR * o.sigmaR * o.ell) / (2 * o.meanGapMm) : 0;
    const sd = Math.sqrt(Math.max(0, o.sigmaE * o.sigmaE - jumpVar));
    const q = sd * Math.sqrt(1 - rho * rho);
    x[0] = o.sigmaE * gaussH(sOU, cellOf(0));
    let ri = 0;
    while (ri < o.regrips.length && o.regrips[ri] <= 0) ri++;
    for (let i = 1; i <= N; i++) {
      const u = Math.min(i * step, Lm);
      let v = rho * x[i - 1] + q * gaussH(sOU, cellOf(u));
      while (ri < o.regrips.length && o.regrips[ri] <= u) {
        v += o.sigmaR * gaussH(sJ, o.regripKeys ? o.regripKeys[ri] : Math.floor(mod(o.regrips[ri] + a0, Lm) * 4));
        ri++;
      }
      x[i] = v;
    }
    if (o.closed) {
      const B = Math.min(2 * o.ell, Lm / 3);
      const d = x[0] - x[N];
      for (let i = 0; i <= N; i++) {
        const u = Math.min(i * step, Lm);
        if (u > Lm - B) x[i] += d * smoothstep(Lm - B, Lm, u);
      }
    }
  }
  if (o.sigmaW > 0) {
    const sW = hash32(o.seed, S_WOB);
    const lam = Math.max(0.5, o.lambdaW);
    const k = o.sigmaW * N1_NORM;
    for (let i = 0; i <= N; i++) {
      const u = Math.min(i * step, Lm);
      if (o.closed) {
        // periodic in ring arc: blend the last wavelength into the start
        const a = mod(u + a0, Lm);
        const t = smoothstep(Lm - lam, Lm, a);
        w[i] = k * (t > 0 ? lerp(noise1D(a / lam, sW), noise1D((a - Lm) / lam, sW), t) : noise1D(a / lam, sW));
      } else w[i] = k * noise1D((u + a0) / lam, sW);
    }
  }
  return { x, w, step, n: N };
}

// ---------------------------------------------------------------------------------------------------------------
// Plan index: widths of paper / waste along a normal, from the plan rings themselves
// ---------------------------------------------------------------------------------------------------------------

/**
 * Uniform grid over the segments of a set of rings. `ray` returns the distance (px) from (x, y) along (dx, dy) to
 * the first segment, ignoring the two segments of ring `ri` that touch vertex `vi` (the start point's own), capped
 * at maxPx. Gives the width of paper (inward) or waste (outward) at a plan vertex: the executor's neighbour clamps
 * and stroke caps (section 5.9) read it.
 */
export class PlanIndex {
  private readonly ax: Float64Array;
  private readonly ay: Float64Array;
  private readonly bx: Float64Array;
  private readonly by: Float64Array;
  private readonly ring: Int32Array;
  private readonly idx: Int32Array;
  private readonly len: Int32Array;
  private readonly cell: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly gw: number;
  private readonly gh: number;
  private readonly start: Int32Array;
  private readonly items: Int32Array;
  private readonly seen: Uint32Array;
  private stamp = 0;

  constructor(rings: readonly (readonly Vec2[])[], cellPx: number) {
    let ns = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) {
      ns += r.length;
      for (const p of r) {
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      }
    }
    if (!ns) x0 = y0 = x1 = y1 = 0;
    this.ax = new Float64Array(ns);
    this.ay = new Float64Array(ns);
    this.bx = new Float64Array(ns);
    this.by = new Float64Array(ns);
    this.ring = new Int32Array(ns);
    this.idx = new Int32Array(ns);
    this.len = new Int32Array(ns);
    this.seen = new Uint32Array(ns);
    let c = Math.max(1, cellPx);
    c = Math.max(c, Math.max(x1 - x0, y1 - y0) / 1024);
    this.cell = c;
    this.x0 = x0 - c;
    this.y0 = y0 - c;
    this.gw = Math.max(1, Math.ceil((x1 - x0) / c) + 3);
    this.gh = Math.max(1, Math.ceil((y1 - y0) / c) + 3);
    const counts = new Int32Array(this.gw * this.gh + 1);
    let s = 0;
    const cellRange = (i: number): [number, number, number, number] => {
      const cx0 = Math.floor((Math.min(this.ax[i], this.bx[i]) - this.x0) / c), cx1 = Math.floor((Math.max(this.ax[i], this.bx[i]) - this.x0) / c);
      const cy0 = Math.floor((Math.min(this.ay[i], this.by[i]) - this.y0) / c), cy1 = Math.floor((Math.max(this.ay[i], this.by[i]) - this.y0) / c);
      return [clamp(cx0, 0, this.gw - 1), clamp(cx1, 0, this.gw - 1), clamp(cy0, 0, this.gh - 1), clamp(cy1, 0, this.gh - 1)];
    };
    rings.forEach((r, ri) => {
      const m = r.length;
      for (let j = 0; j < m; j++) {
        const a = r[j], b = r[(j + 1) % m];
        this.ax[s] = a[0];
        this.ay[s] = a[1];
        this.bx[s] = b[0];
        this.by[s] = b[1];
        this.ring[s] = ri;
        this.idx[s] = j;
        this.len[s] = m;
        s++;
      }
    });
    for (let i = 0; i < ns; i++) {
      const [cx0, cx1, cy0, cy1] = cellRange(i);
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) counts[y * this.gw + x + 1]++;
    }
    for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
    this.start = counts.slice();
    const fill = counts.slice();
    this.items = new Int32Array(counts[counts.length - 1]);
    for (let i = 0; i < ns; i++) {
      const [cx0, cx1, cy0, cy1] = cellRange(i);
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) this.items[fill[y * this.gw + x]++] = i;
    }
  }

  ray(x: number, y: number, dx: number, dy: number, maxPx: number, ri: number, vi: number): number {
    if (!(maxPx > 0)) return 0;
    const ex = x + dx * maxPx, ey = y + dy * maxPx;
    const c = this.cell;
    const cx0 = clamp(Math.floor((Math.min(x, ex) - this.x0) / c), 0, this.gw - 1), cx1 = clamp(Math.floor((Math.max(x, ex) - this.x0) / c), 0, this.gw - 1);
    const cy0 = clamp(Math.floor((Math.min(y, ey) - this.y0) / c), 0, this.gh - 1), cy1 = clamp(Math.floor((Math.max(y, ey) - this.y0) / c), 0, this.gh - 1);
    this.stamp = (this.stamp + 1) >>> 0;
    if (this.stamp === 0) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    let best = maxPx;
    for (let gy = cy0; gy <= cy1; gy++)
      for (let gx = cx0; gx <= cx1; gx++) {
        const k = gy * this.gw + gx;
        for (let q = this.start[k]; q < this.start[k + 1]; q++) {
          const i = this.items[q];
          if (this.seen[i] === this.stamp) continue;
          this.seen[i] = this.stamp;
          if (this.ring[i] === ri) {
            const j = this.idx[i], m = this.len[i];
            if (j === vi || j === (vi - 1 + m) % m) continue;
          }
          const sx = this.bx[i] - this.ax[i], sy = this.by[i] - this.ay[i];
          const den = dx * sy - dy * sx;
          if (Math.abs(den) < 1e-12) continue;
          const qx = this.ax[i] - x, qy = this.ay[i] - y;
          const t = (qx * sy - qy * sx) / den;
          if (t <= 1e-9 || t >= best) continue;
          const u = (qx * dy - qy * dx) / den;
          if (u < 0 || u > 1) continue;
          best = t;
        }
      }
    return best;
  }
}

/** Distance (px) along (dx, dy) from (x, y) to a polyline / ring, or Infinity. */
export function rayToPolyline(pts: readonly Vec2[], closed: boolean, x: number, y: number, dx: number, dy: number): number {
  let best = Infinity;
  const m = pts.length;
  for (let j = 0; j < (closed ? m : m - 1); j++) {
    const a = pts[j], b = pts[(j + 1) % m];
    const sx = b[0] - a[0], sy = b[1] - a[1];
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-12) continue;
    const qx = a[0] - x, qy = a[1] - y;
    const t = (qx * sy - qy * sx) / den;
    if (t <= 1e-9 || t >= best) continue;
    const u = (qx * dy - qy * dx) / den;
    if (u < 0 || u > 1) continue;
    best = t;
  }
  return best;
}

/** Nearest point on a ring to (x, y). */
export function nearestOnRing(pts: readonly Vec2[], x: number, y: number): Vec2 {
  let bd = Infinity;
  let bp: Vec2 = pts[0];
  const m = pts.length;
  for (let j = 0; j < m; j++) {
    const a = pts[j], b = pts[(j + 1) % m];
    const sx = b[0] - a[0], sy = b[1] - a[1];
    const l2 = sx * sx + sy * sy;
    let t = l2 > 0 ? ((x - a[0]) * sx + (y - a[1]) * sy) / l2 : 0;
    t = clamp01(t);
    const px = a[0] + sx * t, py = a[1] + sy * t;
    const d = (px - x) * (px - x) + (py - y) * (py - y);
    if (d < bd) {
      bd = d;
      bp = [px, py];
    }
  }
  return bp;
}

// ---------------------------------------------------------------------------------------------------------------
// What hangs by almost nothing comes off
// ---------------------------------------------------------------------------------------------------------------

/** Paper thinner than this (mm) does not hold what is beyond it, if that is wider than the place itself. */
const NECK_MM = 0.2;
/** The most (mm2, and share of the piece) that comes off with a neck: a crumb or a tag, never a part of the picture. */
const CRUMB_MM2 = 2.5, CRUMB_SHARE = 0.03;
/** The longest way round (mm) a crumb's edge is followed. */
const CRUMB_EDGE_MM = 30;

/**
 * A tag, or a sliver between two marks of the blade, sometimes hangs on by a hair of paper, where the real thing would
 * be on the floor. Returns the ring (px, a piece's outer edge) without what is beyond such a neck: a point of the edge
 * all but touching another stretch of it, with paper between, and beyond it something small that is wider than the neck
 * (so the tip of a sharp point stays). The same ring when there is none.
 */
export function dropHanging(ring: Ring, pxPerMm: number): Ring {
  let out = ring;
  for (let round = 0; round < 12; round++) {
    const next = dropOne(out, pxPerMm);
    if (!next) break;
    out = next;
  }
  return out;
}

function dropOne(ring: Ring, mm: number): Ring | null {
  const n = ring.length;
  if (n < 8) return null;
  const whole = signedArea(ring), neck = NECK_MM * mm, far = CRUMB_EDGE_MM * mm;
  const most = Math.min(CRUMB_MM2 * mm * mm, CRUMB_SHARE * Math.abs(whole));
  for (let i = 0; i < n; i++) {
    const p = ring[i];
    // forward along the edge from p: the side [p .. ring[j], foot] is what would come off
    let walked = 0, area2 = 0;
    for (let k = 1; k < n - 1; k++) {
      const a = ring[(i + k) % n], before = ring[(i + k - 1) % n];
      walked += Math.hypot(a[0] - before[0], a[1] - before[1]);
      if (walked > far) break;
      // (the area about p, edge by edge: no points collected until a neck is found)
      if (k > 1) area2 += (before[0] - p[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (before[1] - p[1]);
      const b = ring[(i + k + 1) % n];
      const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
      const t = l2 > 0 ? clamp01(((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2) : 0;
      const qx = a[0] + ex * t, qy = a[1] + ey * t;
      const d = Math.hypot(qx - p[0], qy - p[1]);
      if (d > neck) continue;
      const round = walked + Math.hypot(qx - a[0], qy - a[1]);
      if (round < Math.max(0.9 * mm, 5 * d)) continue;
      const beyond = 0.5 * (area2 + (a[0] - p[0]) * (qy - p[1]) - (qx - p[0]) * (a[1] - p[1]));
      // (turning the same way as the piece: paper, not a gap of waste)
      if (beyond * whole <= 0 || Math.abs(beyond) > most) continue;
      if ((2 * Math.abs(beyond)) / round < Math.max(1.8 * d, neck)) continue;
      const kept: Ring = [p];
      if (t > 1e-6 && t < 1 - 1e-6) kept.push([qx, qy]);
      else if (t <= 1e-6) kept.push(a);
      for (let m = i + k + 1; m < i + n; m++) kept.push(ring[m % n]);
      return kept.length >= 3 ? kept : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Ring executor
// ---------------------------------------------------------------------------------------------------------------

/** A gross excursion from the piece's shared pool (section 5.5), positioned on this ring (plan arc, mm). */
export interface GrossEvent {
  a: number;
  ampMm: number;
  lenMm: number;
  type: 'out' | 'in' | 'lurch';
}

/** Plan-arc span (mm) whose lateral error is scaled by k; k < 1 also drops every event there (post-check). */
export interface DampSpan {
  a0: number;
  a1: number;
  k: number;
}

export interface ExecEvent {
  kind: string;
  /** Plan arc (mm). */
  a: number;
  x: number;
  y: number;
}

export interface ExecOpts {
  plan: ScissorsPlan;
  ringIndex: number;
  p: SnipParams;
  pxPerMm: number;
  /** Ring seed (cut seed, ring rank). */
  seed: number;
  index: PlanIndex;
  /** Hole settings (section 6): shorter, more irregular facets, more full closures, caution, no accidental snips. */
  hole?: boolean;
  /** Plan arc (mm) where the loop starts and closes (default: the plan ring's start). */
  startArc?: number;
  gross?: readonly GrossEvent[];
  damp?: readonly DampSpan[];
  /** A step (mm, + toward the waste) where the loop closes: a hole's closure mark or the access-slit step. */
  closureStepMm?: number;
  /** Scales the whole lateral error (holes that would lose too much area are re-executed with less). */
  eScale?: number;
}

export interface ExecRing {
  pts: Ring;
  /** Plan arc (mm) of every output point. */
  arcs: Float64Array;
  slits: Slit[];
  flaps: Ring[];
  events: ExecEvent[];
  /** Executed loop start (the point at startArc) and the plan normal there (toward the waste). */
  start: Vec2;
  startNormal: Vec2;
  perimeterMm: number;
  /** Executed point at a plan arc (mm), without splice decorations. */
  evalAt(a: number): Vec2;
  /** Blade closures and restarts (corners, V bottoms, shoulders, chord ends, regrips) on this ring. */
  snips: number;
  restarts: number;
}

interface Splice {
  u0: number;
  u1: number;
  pts: Vec2[];
}

interface OffEvent {
  u0: number;
  span: number;
  /**
   * 0 = linear jog relax (value = step), 1 = heading impulse (value = angle rad, rel = decay length mm), 2 = tapered
   * restart tag (rises to v over rel mm at 25-50 deg, then converges back to the line by span mm at 12-35 deg),
   * 3 = tent (rises linearly to v at rel mm, back to 0 at 2 rel mm).
   */
  type: 0 | 1 | 2 | 3;
  v: number;
  rel: number;
}

/**
 * Share of full-closure joins whose restart sits off the old line (blind-judge F1: real kid cuts change direction at
 * a join far more often than they step; a step at every join read as a staircase).
 */
const JOG_SHARE = 0.15;

/** A skilled hand's regrip kink: chord length on either side of the regrip (mm of arc) and the plain line it needs. */
const JOG_RISE_MM = 2.1;
const JOG_SPAN_MM = 2 * JOG_RISE_MM;

const BREAK_KINDS = (k: number): boolean => k === PK_MITRE || k === PK_FLAT || k === PK_V || k === PK_SHOULDER;

/**
 * Executes one plan ring: returns the cut ring (same orientation as the plan ring), its slits (overcuts,
 * accidental snips, ticks) and flaps (folded-over lips), plus the events for meta and debug.
 */
export function executeRing(o: ExecOpts): ExecRing {
  const plan = o.plan;
  const R: PlanRing = plan.rings[o.ringIndex];
  const p = o.p;
  const mm = o.pxPerMm;
  const n = R.pts.length;
  const lastP = R.pts[n - 1], firstP = R.pts[0];
  const P = Math.max(1e-6, R.arcMm[n - 1] + Math.hypot(firstP[0] - lastP[0], firstP[1] - lastP[1]) / mm);
  const events: ExecEvent[] = [];
  const slits: Slit[] = [];
  const flaps: Ring[] = [];
  if (n < 4) {
    const pts = R.pts.map((q) => [q[0], q[1]] as Vec2);
    return { pts, arcs: Float64Array.from(R.arcMm), slits, flaps, events, start: pts[0], startNormal: [0, 0], perimeterMm: P, evalAt: () => pts[0], snips: 0, restarts: 0 };
  }
  const hole = !!o.hole;
  let closingRamp: { len: number; v: number } | null = null;
  const smallPlan = plan.smallWork;
  const lettering = Math.abs(plan.marginMm) < 0.5;
  const designedSmall = plan.designed && lettering;
  // small pieces (blind-judge F2): the low-frequency hand error (drift, regrip jumps, caution) scales with the piece
  // like the gross band (size^.6), so a 20 mm kid square stays about its size instead of becoming a blob
  const sizeK = clamp(Math.pow(Math.max(1, plan.sizeMm || 80) / 80, 0.6), 0.4, 1);
  // hole radius (mm): every lateral term together stays within .3 of it, so a small hole is a crude opening, never
  // a collapsed one (G11); the true inscribed diameter when the plan knows it
  const holeRmm = hole ? (R.hole && R.hole.diameterMm > 0 ? 0.5 * R.hole.diameterMm : Math.sqrt(Math.abs(signedArea(R.pts)) / Math.PI) / mm) : Infinity;
  const holeCap = hole ? Math.max(0.05, 0.3 * holeRmm) : Infinity;
  // lettering: the glyph's stroke (2A / P of the subject) bounds every slit (G12: <= .5 x stroke)
  let glyphStroke = Infinity;
  if (lettering && plan.subject && plan.subject.length) {
    let sa = 0, sp = 0;
    for (const r of plan.subject) {
      sa += signedArea(r);
      for (let j = 0; j < r.length; j++) sp += Math.hypot(r[(j + 1) % r.length][0] - r[j][0], r[(j + 1) % r.length][1] - r[j][1]);
    }
    if (sp > 0 && sa > 0) glyphStroke = (2 * sa) / sp / mm;
  }
  const slitCap = (L: number): number => Math.min(L, 0.45 * glyphStroke);
  // per-ring budgets of the discrete marks (F2: a small kid piece gets one tag and one chopped corner, not ten)
  const smallPiece = (plan.sizeMm || 80) < 40;
  let tagsLeft = smallPiece ? 1 : Math.max(1, Math.round(P / 50));
  let chopsLeft = smallPiece ? 1 : Math.max(1, Math.round(P / 80));
  const markLenCap = Math.max(0.3, Math.min(2.5, 0.1 * (plan.sizeMm || 80)));

  // ---- start vertex and rotated arrays (u = arc from the loop start) ----
  const aStartReq = mod(o.startArc ?? 0, P);
  let s0 = 0;
  {
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (R.arcMm[mid] <= aStartReq) lo = mid;
      else hi = mid - 1;
    }
    s0 = lo;
    if (lo + 1 < n && R.arcMm[lo + 1] - aStartReq < aStartReq - R.arcMm[lo]) s0 = lo + 1;
    else if (lo === n - 1 && P - aStartReq < aStartReq - R.arcMm[lo]) s0 = 0;
  }
  const aS = R.arcMm[s0];
  const X = new Float64Array(n), Y = new Float64Array(n), U = new Float64Array(n + 1), AA = new Float64Array(n);
  const KIND = new Uint8Array(n), RAD = new Float64Array(n), AW = new Float64Array(n), FL = new Float64Array(n);
  const ORIG = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    const j = (k + s0) % n;
    ORIG[k] = j;
    X[k] = R.pts[j][0];
    Y[k] = R.pts[j][1];
    U[k] = k === 0 ? 0 : mod(R.arcMm[j] - aS, P);
    AA[k] = R.arcMm[j];
    KIND[k] = R.kind[j];
    const rr = R.radiusMm[j];
    RAD[k] = Number.isFinite(rr) && rr > 0 ? rr : Infinity;
    AW[k] = clamp01(R.awkward[j]);
    FL[k] = R.floorMm[j];
  }
  U[n] = P;
  for (let k = 1; k < n; k++) if (U[k] < U[k - 1]) U[k] = U[k - 1];
  const W = (k: number): number => ((k % n) + n) % n;
  const absArc = (u: number): number => mod(u + aS, P);

  // ---- geometry: normals (toward the waste), turning, tangent angle ----
  const NX = new Float64Array(n), NY = new Float64Array(n), TURN = new Float64Array(n), ANG = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = W(k - 1), c = W(k + 1);
    const ax = X[k] - X[a], ay = Y[k] - Y[a], bx = X[c] - X[k], by = Y[c] - Y[k];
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
    NX[k] = ty;
    NY[k] = -tx;
    TURN[k] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    ANG[k] = Math.atan2(ty, tx);
  }
  const isChord = (k: number): boolean => KIND[W(k)] === PK_CHORD;
  // The turn a facet's budget is spent on is the line's real heading change, not its pixel jaggies: a traced disc's
  // |turn| sums to ~2.2 x 360 deg, which cut every kid facet in half (blind judge: 18 flat facets on a 40 mm disc
  // read as a smooth wobbly circle). TURN_S is TURN averaged over +-1 mm, so jaggies cancel and corners keep their sum.
  const TURN_S = new Float64Array(n);
  {
    // (God-like, h = 0, keeps the raw turn: its facets sit 96 % steered and are the only seed-dependent trace of its line)
    const w = p.h > 0 ? clamp(Math.round(1 / Math.max(0.05, P / n)), 1, 6) : 0;
    for (let k = 0; k < n; k++) {
      let s = 0;
      for (let j = -w; j <= w; j++) s += TURN[W(k + j)];
      TURN_S[k] = s / (2 * w + 1);
    }
  }

  // ---- widths along the normal (plan index), cached per query size ----
  const widthMm = (k: number, side: 'paper' | 'waste', maxMm: number): number => {
    const s = side === 'paper' ? -1 : 1;
    return o.index.ray(X[k], Y[k], NX[k] * s, NY[k] * s, Math.max(0.05, maxMm) * mm, o.ringIndex, ORIG[k]) / mm;
  };

  // ---- damp spans (post-check) ----
  const DK = new Float64Array(n).fill(1);
  const damped: { u0: number; u1: number; k: number }[] = [];
  if (o.damp)
    for (const d of o.damp) {
      const u0 = mod(d.a0 - aS, P);
      const len = d.a1 - d.a0;
      damped.push({ u0, u1: u0 + len, k: d.k });
      for (let k = 0; k < n; k++) {
        const uu = U[k] < u0 ? U[k] + P : U[k];
        if (uu >= u0 && uu <= u0 + len) DK[k] = Math.min(DK[k], d.k);
      }
    }
  const quietAt = (u: number): boolean => {
    for (const d of damped) {
      const uu = u < d.u0 ? u + P : u;
      if (uu >= d.u0 && uu <= d.u1 && d.k < 1) return true;
    }
    return false;
  };

  // ---- per-vertex factors ----
  const along = grainAlong(plan.anisotropy ?? 0);
  const G_ = new Float64Array(n), FA_ = new Float64Array(n), STE = new Float64Array(n), SW = new Float64Array(n).fill(1);
  const STROKE = new Float64Array(n).fill(Infinity);
  const rMinEff = Math.max(1e-3, p.rMin);
  for (let k = 0; k < n; k++) {
    const A = hole ? Math.max(AW[k], 0.25) : AW[k];
    AW[k] = A;
    FA_[k] = (1 + p.kA * A) / (1 + 0.25 * p.kA);
    G_[k] = grainFactor(ANG[k], plan.grainAngle, along);
    // inside a hole the blade has to turn within the loop: chords show on holes up to twice the open-edge radius
    // (faint facets on a 6 mm hole even at God-like, F6)
    STE[k] = p.steer * smoothstep(0.7, 1.3, RAD[k] / (rMinEff * (hole ? 2 : 1)));
  }
  // small work (section 5.9): lettering-size pieces and narrow strokes cut on the line
  const swGlobal = smallPlan ? Math.min(1, Math.max(0.05, plan.featureMm) / 3) : 1;
  if (lettering && p.h > 0) {
    // local stroke width (paper along the inward normal, up to 3.2 mm), every ~0.6 mm, interpolated
    const stepK = Math.max(1, Math.round(0.6 / Math.max(0.05, P / n)));
    const ks: number[] = [];
    for (let k = 0; k < n; k += stepK) ks.push(k);
    const ws = ks.map((k) => widthMm(k, 'paper', 3.2));
    for (let i = 0; i < ks.length; i++) {
      const ka = ks[i], kb = i + 1 < ks.length ? ks[i + 1] : n;
      const wa = ws[i], wb = i + 1 < ks.length ? ws[i + 1] : ws[0];
      for (let j = ka; j < kb && j < n; j++) STROKE[j] = lerp(wa, wb, (j - ka) / Math.max(1, kb - ka));
    }
    // at a stroke's end the paper along the normal is the stroke's LENGTH: the glyph's mean stroke (2A/P) bounds it
    const gCap = 1.2 * glyphStroke;
    for (let k = 0; k < n; k++) {
      if (gCap < 3.2) STROKE[k] = Math.min(STROKE[k], gCap);
      const narrow = STROKE[k] < 3;
      SW[k] = narrow ? Math.min(swGlobal, Math.max(0.05, STROKE[k] / 3)) : swGlobal;
      if (!narrow && !smallPlan) STROKE[k] = Infinity;
    }
  } else if (smallPlan) SW.fill(swGlobal);
  // (narrow strokes are steered with more care than a picture's outline: a chord there costs a letter its notch)
  if (lettering && p.h > 0 && p.steer >= 0.5) for (let k = 0; k < n; k++) if (smallPlan || STROKE[k] < 3) STE[k] = 1 - 0.5 * (1 - STE[k]);
  const smallAt = (k: number): boolean => (smallPlan || STROKE[k] < 3) && lettering;
  // the floor (section 5.9), measured from the REQUESTED offset: a negative margin's plan sits |m| inside the subject
  // on purpose (R1: measured to the subject, the floor pushed every cut at m < 0 back out to ~.3 |m|)
  const inward = p.inward * (designedSmall ? 0.5 : 1);
  const mNeg = Math.min(0, plan.marginMm);
  const floorLim = (fl: number): number => -(Math.max(0, fl - mNeg) + inward);
  /**
   * The caps on the TOTAL lateral offset (mm, + toward the waste) at a point between vertices k and k1 (R2: drift,
   * wobble, caution, gross, jogs, heading impulses and the join polyline together): the floor with its soft squash,
   * the small-work soft cap at .35 x the stroke on both sides, and a hole's radius cap.
   */
  const strokeAt = (k: number, k1: number, t: number): number => (Number.isFinite(STROKE[k]) && Number.isFinite(STROKE[k1]) ? lerp(STROKE[k], STROKE[k1], t) : Math.min(STROKE[k], STROKE[k1]));
  const capTotal = (lat: number, k: number, k1: number, t: number, base = Infinity): number => {
    let e = lat;
    // (a facet chord's own sagitta may sit below the floor: on a circle cut on the line the chords run inside it)
    const lim = Math.min(floorLim(lerp(FL[k], FL[k1], t)), base);
    if (e < lim) e = lim + (e - lim) * 0.3;
    const sk = strokeAt(k, k1, t);
    if (sk < 1e6) {
      // into the paper: .35 x the stroke; into the waste: what is left of .38 x the stroke past the plan's own slack
      const fl = lerp(FL[k], FL[k1], t);
      const cap = e < 0 ? Math.max(0.01, 0.35 * sk) : Math.max(0.03, 0.38 * sk - Math.max(0, fl));
      e = cap * Math.tanh(e / cap);
    }
    if (hole) e = holeCap * Math.tanh(e / holeCap);
    return e;
  };

  /** Event size cap: <= 0.8 x the local half width of the paper (0.4 x the stroke), section 5.9. */
  const evCap = (k: number, sizeMm: number): number => {
    if (!(sizeMm > 0)) return 0;
    const w = widthMm(W(k), 'paper', Math.min(40, (sizeMm / 0.4) + 0.3));
    return Math.max(0, Math.min(sizeMm, 0.4 * w, 0.45 * Math.max(0, w - 0.25)));
  };
  const wasteCap = (k: number, sizeMm: number): number => {
    if (!(sizeMm > 0)) return 0;
    const w = widthMm(W(k), 'waste', Math.min(40, sizeMm / 0.45 + 0.2));
    return Math.max(0, Math.min(sizeMm, 0.45 * (w - 0.1)));
  };

  // ---- vertex lookup by arc ----
  const vAt = (u: number): number => {
    let lo = 0, hi = n - 1;
    const uu = mod(u, P);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (U[mid] <= uu) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const nearestV = (u: number): number => {
    const k = vAt(u);
    const uu = mod(u, P);
    return uu - U[k] <= U[k + 1] - uu ? k : W(k + 1);
  };

  // ---- forced breaks: corners, V bottoms, shoulders, chord ends, the loop start ----
  const BRK = new Uint8Array(n + 1);
  BRK[0] = 1;
  BRK[n] = 1;
  for (let k = 0; k < n; k++) {
    if (BREAK_KINDS(KIND[k])) BRK[k] = 1;
    if (isChord(k) !== isChord(k - 1) || isChord(k) !== isChord(k + 1)) BRK[k] = 1;
  }
  const UNST = new Uint8Array(n + 1); // vertex k starts an unsteered (kink) facet

  // ---- facets from the turn budget (section 5.3) ----
  const facetSpread = hole ? 0.4 : 0.25;
  // holes: facets <= P / 5 (>= 5 per hole), lengths .45-1 x that so the facet-length CV stays >= .2
  const lMaxHole = hole ? Math.max(p.lTight * 0.5, P / 5) : Infinity;
  let FS: number[] = [];
  const buildFacets = (): void => {
    FS = [0];
    const sF = hash32(o.seed, S_FAC);
    let cur = 0;
    while (cur < n) {
      let nb = cur + 1;
      while (nb < n && !BRK[nb]) nb++;
      // walk from cur to the next break nb
      let c = cur;
      while (c < nb) {
        const cell = Math.floor(AA[c] * 4);
        const f1 = 1 + facetSpread * (2 * hashU01(sF, 2 * cell) - 1);
        const f2 = 1 + facetSpread * (2 * hashU01(sF, 2 * cell + 1) - 1);
        const thF = p.thetaTurn * f1;
        const lMax = lMaxHole * (0.15 + 0.85 * hashU01(sF, 7 * cell + 3));
        const lMin = p.lTight * f2;
        let acc = 0;
        let k = c;
        if (UNST[c]) {
          // kink facets run to the next break
          k = nb;
        } else {
          while (k + 1 <= nb) {
            const len = U[k + 1] - U[c];
            if (len > lMax && k > c) break;
            if (k > c) acc += Math.abs(TURN_S[k]);
            k++;
            if (acc >= thF && len >= lMin) break;
          }
          // no sliver before the break
          if (k < nb && U[nb] - U[k] < 0.5 * lMin) k = nb;
        }
        FS.push(k);
        c = k;
      }
      cur = nb;
    }
  };

  // ---- regrips (section 5.1): every G U(.7, 1.3), snapped ----
  const regripsU: number[] = [];
  const regripKeys: number[] = [];
  let skilled0 = false;
  const regripK: number[] = [];
  const kinkU: number[] = [];
  const kinkBend: { k: number; d: number }[] = [];
  const straightKinks: { u: number; phi: number; rel?: number }[] = [];
  const tagRegrips: { k: number; cell: number; u: number }[] = [];
  const kinkTents: { u: number; l: number; d: number }[] = [];
  {
    const sR = hash32(o.seed, S_RG);
    const kid = p.steer < 0.5;
    if (kid) buildFacets();
    const facetEnds = kid ? FS.slice() : [];
    const cdist = (a: number, b: number): number => {
      const d = Math.abs(a - b);
      return Math.min(d, P - d);
    };
    // Skilled hands (kinkP > 0): regrips are placed on the arc measured from a LANDMARK of the outline (the vertex
    // farthest from its centre), not from the plan ring's start, so a piece turned on the mat gets its regrips,
    // kinks and tags at the same places on the outline (the rotation gate: the start vertex follows the raster)
    const skilled = !kid && p.kinkP > 0;
    skilled0 = skilled;
    let aLM = 0;
    if (skilled) {
      // (the area centroid and a radial profile smoothed over +-1.5 mm of arc: neither follows the plan's vertex
      // sampling, so the landmark of a turned piece lands within a fraction of a mm of the same place)
      let ca = 0, cx = 0, cy = 0;
      for (let k = 0; k < n; k++) {
        const k1 = W(k + 1);
        const cr = X[k] * Y[k1] - X[k1] * Y[k];
        ca += cr;
        cx += (X[k] + X[k1]) * cr;
        cy += (Y[k] + Y[k1]) * cr;
      }
      if (Math.abs(ca) > 1e-9) {
        cx /= 3 * ca;
        cy /= 3 * ca;
      } else {
        cx = X[0];
        cy = Y[0];
      }
      const dist = new Float64Array(n);
      for (let k = 0; k < n; k++) dist[k] = Math.hypot(X[k] - cx, Y[k] - cy);
      const dsm = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        let s = 0, c = 0;
        for (let j = k; c < n && cdist(U[W(j)], U[k]) <= 1.5; j--) {
          s += dist[W(j)];
          c++;
        }
        for (let j = k + 1; c < n && cdist(U[W(j)], U[k]) <= 1.5; j++) {
          s += dist[W(j)];
          c++;
        }
        dsm[k] = s / Math.max(1, c);
      }
      let bd = -1, lm = 0;
      for (let k = 0; k < n; k++) {
        if (dsm[k] > bd + 1e-9) {
          bd = dsm[k];
          lm = k;
        }
      }
      aLM = AA[lm];
      // parabolic refinement between the neighbouring vertices
      const ka = W(lm - 1), kc = W(lm + 1);
      const den = dsm[ka] - 2 * dsm[lm] + dsm[kc];
      if (den < -1e-12) {
        const off = clamp((0.5 * (dsm[ka] - dsm[kc])) / den, -1, 1);
        aLM = mod(aLM + off * (off < 0 ? mod(U[lm] - U[ka], P) : mod(U[kc] - U[lm], P)), P);
      }
    }
    const uOfT = (t: number): number => mod(t + aLM - aS, P);
    const tOfU = (u: number): number => mod(u + aS - aLM, P);
    let target = p.G * (0.7 + 0.6 * hashU01(sR, 0));
    let guard = 0;
    let rgIdx = 0;
    while (target < P - 0.3 * p.G && guard++ < 10000) {
      const win = 0.15 * p.G;
      let pick = -1;
      if (kid) {
        let bd = Infinity;
        for (const fe of facetEnds) {
          const d = Math.abs(U[fe] - target);
          if (fe > 0 && fe < n && d <= win && d < bd) {
            bd = d;
            pick = fe;
          }
        }
      }
      if (pick < 0) {
        let br = -1;
        // a skilled hand re-grips on a clear run: room for a measurable chord-and-kink either side (no corner, V or
        // chord end within 3.6 mm) when the window has one
        // (-1: not a plain stretch, with room either side for a measurable kink: a corner, V or chord end near, or a
        // tight bend in the span (a smooth curve of any size passes); else the line's total turning over the span)
        const roomy = (k: number): number => {
          // (a kink needs ~4 mm of plain line ahead of the regrip and a mm or two behind it)
          const ahead = p.kinkP > 0 ? JOG_SPAN_MM + 1 : 3.6;
          for (let j = k; j > 0 && U[k] - U[j] < 2; j--) if (BRK[j] && j !== k) return -1;
          for (let j = k + 1; j < n && U[j] - U[k] < ahead; j++) if (BRK[j]) return -1;
          let ta = 0;
          if (p.kinkP > 0) {
            // the turning per mm (smoothed over +-1 mm) stays gentle all along the span
            const rate = (j: number): number => Math.abs(TURN_S[j]) / Math.max(0.025, 0.5 * (U[Math.min(n, j + 1)] - U[Math.max(0, j - 1)]));
            for (let j = k; j > 0 && U[k] - U[j] < 2; j--) {
              if (rate(j) > 8 * DEG) return -1;
              ta += Math.abs(TURN_S[j]);
            }
            for (let j = k + 1; j < n && U[j] - U[k] < JOG_SPAN_MM; j++) {
              if (rate(j) > 8 * DEG) return -1;
              ta += Math.abs(TURN_S[j]);
            }
          }
          return ta;
        };        // (picked by ARC, not by radius: positions that follow the plan's pixel jaggies would move when the piece is
        // turned; kinkP > 0 hands choose the roomy vertex nearest the target arc)
        let bdist = Infinity;
        if (skilled) {
          const uT = uOfT(target);
          // the roomy vertices of the window; where the line really turns (a hand re-grips where the blade has to
          // steer) the ones turning at least .8 of the window's most are preferred, then the one nearest the target arc
          const cand: { k: number; dd: number; ta: number }[] = [];
          let maxTa = 0;
          for (let k = 1; k < n; k++) {
            const dd = cdist(U[k], uT);
            if (dd > win || BREAK_KINDS(KIND[k]) || isChord(k)) continue;
            const ta = roomy(k);
            if (ta < 0) continue;
            cand.push({ k, dd, ta });
            if (ta > maxTa) maxTa = ta;
          }
          const thr = maxTa > 4 * DEG ? 0.8 * maxTa : 0;
          for (const c of cand)
            if (c.ta >= thr && c.dd < bdist) {
              bdist = c.dd;
              pick = c.k;
            }          if (pick < 0) {
            // no roomy vertex in the window: the ones farthest from a corner / V / chord end (within .25 of the best
            // clearance), the one nearest the target arc
            const clr = (k: number): number => {
              // (the loop's own start and end are not obstacles: only real corners, V bottoms and chord ends are)
              let a = 8, b = 8;
              for (let j = k - 1; j > 0 && U[k] - U[j] < 8; j--)
                if (BRK[j]) {
                  a = U[k] - U[j];
                  break;
                }
              for (let j = k + 1; j < n && U[j] - U[k] < 8; j++)
                if (BRK[j]) {
                  b = U[j] - U[k];
                  break;
                }
              return Math.min(a, b);
            };            const c2: { k: number; dd: number; c: number }[] = [];
            let maxC = -1;
            for (let k = 1; k < n; k++) {
              const dd = cdist(U[k], uT);
              if (dd > win || BREAK_KINDS(KIND[k]) || isChord(k)) continue;
              const c = clr(k);
              c2.push({ k, dd, c });
              if (c > maxC) maxC = c;
            }
            for (const c of c2) if (c.c >= 0.75 * maxC && c.dd < bdist) {
              bdist = c.dd;
              pick = c.k;
            }
          }
          if (pick < 0) pick = Math.min(n - 1, Math.max(1, nearestV(uT)));
        } else {
          for (let k = vAt(target - win); U[k] <= target + win && k < n; k++) {
            if (k <= 0 || BREAK_KINDS(KIND[k]) || isChord(k)) continue;
            if (RAD[k] > br) {
              br = RAD[k];
              pick = k;
            }
          }
          if (pick < 0) pick = Math.min(n - 1, Math.max(1, nearestV(target)));
        }
      }
      // (a skilled hand's regrip sits at its exact arc from the landmark, not snapped to a plan vertex: a turned piece's
      // plan has its vertices elsewhere)
      const uK = skilled && cdist(U[pick], uOfT(target)) <= 0.75 ? uOfT(target) : U[pick];
      regripsU.push(uK);
      regripKeys.push(skilled ? 1000 + rgIdx : 0);
      regripK.push(pick);
      // (a skilled hand's regrips are keyed by their number along the arc from the landmark: no quantisation edge to flip)
      const cell = skilled ? 1000 + rgIdx++ : Math.floor(AA[pick] * 4);
      if (!kid && p.kinkSigma > 0) {
        // (computer-drawn pass: a skilled hand's regrip kink is never a hair's-breadth bend, at least .8 sigma, so
        // Master's few regrips still show as a visible joint instead of a perfectly smooth sweep; God-like has sigma 0)
        const th = Math.max(1.4, Math.abs(gaussH(hash32(o.seed, S_KINK), cell)) * 1.6) * p.kinkSigma;
        // a skilled hand's regrip often leaves a real chord-and-kink, on a straight run as much as on a curve: two
        // straight chords meeting at the regrip, the joint bent off the line by th (the re-aimed blade's heading
        // error) and gone again a couple of mm further on; the rest are hairline heading changes (kinkP is 0 at
        // God-like). A measurable joint needs >= 2 mm of straight on both sides, so the chords are >= 2.6 mm (real) or
        // 2.2 mm (curve picks); the regrip point moves off the line by th l / 2 (about .15 mm at Master).
        const real = !hole && hashU01(hash32(o.seed, S_KINK ^ 0x31), cell) < p.kinkP;
        if (skilled) {
          // a skilled hand's regrip leaves a kink: the line bends off by about phi (the re-aimed blade's heading
          // error) and comes back a couple of mm further on, three joints of phi, 2 phi, phi: a tent on the line toward
          // the waste (a joint that bows into the paper is an inward peak and reads as a bite). It is built as an
          // offset at the regrip's exact arc, so it does not move when the plan's vertices do
          if (real || RAD[pick] < 100) {
            const l = clamp(Math.max(real ? JOG_RISE_MM : 2.2, p.lTight), p.lTight, Math.min(0.4 * p.G, Math.sqrt(8 * Math.min(RAD[pick], 1e4) * 0.3)));
            const phi = real ? p.kinkPhi * (1 + 0.2 * Math.min(1, Math.abs(gaussH(hash32(o.seed, S_KINK ^ 0x21), cell)))) : th / 2;
            const d0 = l * Math.tan(phi);
            const d = Math.min(d0, wasteCap(pick, d0));
            if (d > 0.02) {
              kinkTents.push({ u: uK, l, d });
              kinkU.push(uK);
            }
          } else straightKinks.push({ u: uK, phi: gaussH(hash32(o.seed, S_KINK ^ 0x55), cell) * (p.kinkSigma / 4) });        } else if (real || RAD[pick] < 100) {
          // a real kink: two straight chords meeting at the regrip, the joint bent off the line by about phi (the
          // re-aimed blade's heading error) and gone again a couple of mm further on: three facet joints (phi, -2 phi,
          // phi) of ~10 deg at Master, ~.4 mm off the line at most: the slight chord-and-kink trace of a skilled hand
          // (a measurable joint needs >= 2 mm of straight on both sides). Curve picks keep the older, smaller bend.
          // The side of a real kink comes from the hash alone: a side that followed the plan's pixel noise would flip
          // when the piece is turned
          const sagMax = 0.3;
          const l = clamp(Math.max(real ? JOG_RISE_MM : 2.2, p.lTight), p.lTight, Math.min(0.4 * p.G, Math.sqrt(8 * Math.min(RAD[pick], 1e4) * sagMax)));
          const ka = vAt(U[pick] - l), kb = nearestV(U[pick] + l);
          let placed = false;
          if (ka > 0 && kb > pick && kb < n && !BRK[ka] && !BRK[kb]) {
            BRK[ka] = 1;
            BRK[pick] = 1;
            BRK[kb] = 1;
            UNST[ka] = 1;
            UNST[pick] = 1;
            kinkU.push(U[pick]);
            // (always toward the waste: a joint that bows into the paper is an inward peak and reads as a bite)
            const sgn = 1;
            const phi = real ? p.kinkPhi * (1 + 0.2 * Math.min(1, Math.abs(gaussH(hash32(o.seed, S_KINK ^ 0x21), cell)))) : th / 2;
            kinkBend.push({ k: pick, d: l * Math.tan(phi) * sgn });
            placed = true;
          }
          if (!placed && RAD[pick] >= 100) straightKinks.push({ u: U[pick], phi: gaussH(hash32(o.seed, S_KINK ^ 0x55), cell) * (p.kinkSigma / 4) });        } else straightKinks.push({ u: U[pick], phi: gaussH(hash32(o.seed, S_KINK ^ 0x55), cell) * (p.kinkSigma / 4) });
        // the odd tiny tag where the blade was reset (a skilled hand's one sliver per few dozen regrips)
        if (!hole && hashU01(hash32(o.seed, S_KINK ^ 0x41), cell) < p.regripTag) tagRegrips.push({ k: pick, cell, u: uK });
      }
      target = (skilled ? target : U[pick]) + p.G * (0.7 + 0.6 * hashU01(sR, skilled ? 1000 + rgIdx : cell + 1));
    }
    if (skilled) {
      const ord = regripsU.map((u, i) => i).sort((a, b) => regripsU[a] - regripsU[b]);
      const us = ord.map((i) => regripsU[i]), ks = ord.map((i) => regripKeys[i]);
      for (let i = 0; i < ord.length; i++) {
        regripsU[i] = us[i];
        regripKeys[i] = ks[i];
      }
    }
    buildFacets();
  }
  // ---- blade closings: where a stroke ends and the next one begins ----
  const isFacetEnd = new Uint8Array(n + 1);
  for (const k of FS) isFacetEnd[k] = 1;
  const restarts: number[] = [];
  for (let k = 0; k < n; k++) if (BREAK_KINDS(KIND[k]) || (BRK[k] && k > 0 && (isChord(k) !== isChord(k - 1) || isChord(k) !== isChord(k + 1)))) restarts.push(k);
  const isRestart = new Uint8Array(n + 1);
  for (const k of restarts) isRestart[k] = 1;
  // (a child takes a new hold when the blades close anyway: no stop of its own)
  if (p.steer >= 0.5) for (const k of regripK) isRestart[k] = 1;
  const joins: number[] = [0];
  {
    const sS = hash32(o.seed, S_SNIP);
    let cur = 0;
    let guard = 0;
    while (cur < n && guard++ < 100000) {
      const cell = Math.floor(AA[cur] * 4);
      let L = p.L50 * (1 + p.spread * (2 * hashU01(sS, cell) - 1));
      // a hole loop is cut in >= 6 short snips: the blade re-enters a small loop (F6: visible joins even at Master)
      if (hole) L = Math.min(L, (P / 6) * (0.8 + 0.4 * hashU01(sS, cell + 7)));
      let k = cur + 1;
      while (k < n && U[k] - U[cur] < L && !isRestart[k]) k++;
      if (k < n && !isRestart[k]) {
        // snap to a restart a little ahead (no sliver of a snip before it)
        let j = k;
        while (j < n && U[j] - U[cur] < 1.3 * L && !isRestart[j]) j++;
        if (j < n && isRestart[j]) k = j;
        else {
          // the blade closes where the hand turns the sheet anyway: a facet end near the end of the stroke
          let best = -1;
          for (let i = cur + 1; i < n && U[i] - U[cur] < 1.3 * L; i++)
            if (isFacetEnd[i] && U[i] - U[cur] > 0.6 * L && (best < 0 || Math.abs(U[i] - U[cur] - L) < Math.abs(U[best] - U[cur] - L))) best = i;
          if (best > 0) k = best;
        }
      }
      if (k >= n || (U[n] - U[k] < 0.5 * L && !isRestart[k])) break;
      joins.push(k);
      cur = k;
    }
  }
  // One stroke = one closing of the blades. Every facet ends at a closing or at a turn of the sheet, and all sideways errors below are
  // drawn there, so the line between two ends is one clean sweep. (Errors drawn anywhere else look like noise on an outline: real
  // child-cut discs bend the wrong way once in 100 mm, ours did six times.)
  if (p.h > 0) {
    const inKink = new Uint8Array(n + 1);
    for (let f = 0; f + 1 < FS.length; f++) if (UNST[FS[f]]) for (let k = FS[f] + 1; k < FS[f + 1]; k++) inKink[k] = 1;
    const isJoin = new Uint8Array(n + 1);
    for (const k of joins) if (!inKink[k]) isJoin[k] = 1;
    const ends: number[] = [];
    for (let k = 0; k <= n; k++) if (isFacetEnd[k] || isJoin[k]) ends.push(k);
    // no sliver of a facet beside a closing: shorter than a third of the facets around it
    const at = new Map(FS.map((k, i) => [k, i])), F0 = FS;
    FS = ends.filter((k, i) => {
      if (k === 0 || k === n || BRK[k] || isJoin[k]) return true;
      const f = at.get(k) as number, sliver = Math.min(0.3 * p.L50, (U[F0[f + 1]] - U[F0[f - 1]]) / 6);
      return !((isJoin[ends[i - 1]] && U[k] - U[ends[i - 1]] < sliver) || (isJoin[ends[i + 1]] && U[ends[i + 1]] - U[k] < sliver));
    });
  }
  const nf = FS.length - 1;
  // A grown hand turns the paper through a gentle curve and falls into straight snips only where it is tight; a child does not. The bend is
  // that of the whole stroke: read point by point it flickers on a traced outline and draws teeth.
  if (!hole && p.steer >= 0.5 && p.h > 0) {
    for (let f = 0; f < nf; f++) {
      let turn = 0;
      for (let k = FS[f] + 1; k < FS[f + 1]; k++) turn += TURN_S[k];
      const gentle = Math.min(1, 28 / Math.max(1, (U[FS[f + 1]] - U[FS[f]]) / Math.max(1e-6, Math.abs(turn))));
      for (let k = FS[f]; k < FS[f + 1]; k++) STE[k] = 1 - (1 - STE[k]) * gentle;
    }
  }
  // A kid's straight snip across a convex run cuts outside the line, not through the paper: with the longer facets of
  // the real turn budget a chord on a 40 mm disc would otherwise run ~1 mm inside the subject (G10 disc margin). Each
  // facet end is pushed out by .7 of the plan arc's sagitta over its facet (the chord then straddles the line).
  const KP = new Float64Array(n);
  if (p.steer < 0.5 && !hole) {
    for (let f = 0; f < nf; f++) {
      const ka = FS[f], kb = FS[f + 1];
      if (kb - ka < 2 || isChord(ka + 1)) continue;
      const a = W(ka), b = W(kb);
      const cx = X[b] - X[a], cy = Y[b] - Y[a];
      const cl = Math.hypot(cx, cy);
      if (cl < 1e-6) continue;
      let s = 0;
      for (let k = ka + 1; k < kb; k++) {
        const j = W(k);
        s = Math.max(s, ((X[j] - X[a]) * cy - (Y[j] - Y[a]) * cx) / cl);
      }
      const push = Math.min(1.5, (0.7 * s) / mm);
      KP[a] = Math.max(KP[a], push);
      KP[b] = Math.max(KP[b], push);
    }
  }
  // ---- the hand trace: strokes, uneven margin, flattened curves (cut/trace.ts) ----
  let TR: Float64Array | null = null;
  if (p.h > 0 && !(hole && holeRmm < 2.5)) {
    const corner = new Uint8Array(n);
    for (let k = 0; k < n; k++) if (BREAK_KINDS(KIND[k]) || isChord(k) !== isChord(k - 1) || isChord(k) !== isChord(k + 1)) corner[k] = 1;
    TR = handTrace({
      X, Y, NX, NY, U, corner, pxPerMm: mm, seed: o.seed,
      // a small loop is snipped round in short straight strokes
      strokeMm: hole ? Math.min(p.traceStroke, P / 7) : p.traceStroke,
      sigmaMm: (lettering ? 0.4 + 5 * Math.max(0, 0.4 - p.ladder) : 1) * (hole ? Math.min(0.7 * p.traceSigma, 0.06 * holeRmm) : p.traceSigma * sizeK),
      // (a drawn line under the blade is followed closely; a margin is judged by eye and wanders)
      flat: (lettering ? 0.4 + 5 * Math.max(0, 0.4 - p.ladder) : 1) * (hole ? Math.min(0.42, 1.4 * p.traceFlat) : p.traceFlat),
      minStrokes: hole ? 6 : 5,
    });
  }
  // Facet-joint turn errors (section 5.3): each snip runs straight at its own small heading error, so the line is a
  // polyline through offsets z_j at the joins and a joint turns by about N(0, joinSigma): z ~ joinSigma L / sqrt 6,
  // less where the hand steers back (x (1 - steer)). Corners and V bottoms keep their own angle error.
  const HEAD = new Float64Array(n);
  if (joins.length >= 3 && p.joinSigma > 0) {
    const sZ = hash32(o.seed, S_JOIN ^ 0x99);
    // (a kid-level rule "only the joins at facet ends turn" was tried for F5 and dropped: the turn-budget facets are
    // drawn as sagging arcs, so a 40 mm disc read as 4 facets instead of 8-13; the joins stay the facets)
    // holes: the joins of a small loop show even at Master (F6), so less of the turn error is steered away
    const holeJ = hole ? (p.ladder >= 0.5 ? 2 : 1) : 1;
    for (let j = 0; j < joins.length; j++) {
      const k = joins[j];
      const uPrev = j > 0 ? U[joins[j - 1]] : U[joins[joins.length - 1]] - P;
      const uNext = j + 1 < joins.length ? U[joins[j + 1]] : P;
      const L = (uNext - uPrev) / 2;
      const steerK = hole ? Math.max(0.7, 1 - STE[k]) : 1 - STE[k];
      let z = BREAK_KINDS(KIND[k]) || quietAt(U[k]) ? 0 : gaussH(sZ, Math.floor(AA[k] * 4)) * ((p.joinSigma * holeJ * p.rf * L) / Math.sqrt(6)) * steerK;
      z = z > 0 ? Math.min(evCap(k, z), wasteCap(k, z)) : -evCap(k, -z);
      HEAD[k] = z;
    }
  }
  // ---- lateral error per vertex (section 5.2) ----
  const E = new Float64Array(n);
  {
    const ls = lateralSeries({
      lengthMm: P,
      seed: o.seed,
      sigmaE: p.sigmaE * sizeK,
      ell: p.ell,
      sigmaW: 0,
      lambdaW: 1,
      sigmaR: p.sigmaR * sizeK,
      meanGapMm: p.G,
      regrips: regripsU,
      regripKeys: skilled0 ? regripKeys : undefined,
      closed: true,
      startArcMm: aS,
    });
    const gross = (o.gross ?? []).map((g) => ({ ...g, u: mod(g.a - aS, P) }));
    // a hole cut by hand is never a perfect circle: a slight oval (axis ratio 2-4 %), hand-made, so x h (F6)
    const ovalAmp = hole && p.h > 0 ? p.holeOval * (0.7 + 0.6 * hashU01(o.seed, 0x0a1)) * holeRmm : 0;
    const ovalPh = 2 * Math.PI * hashU01(o.seed, 0x0a2);
    const lobeAmp = hole && p.h > 0 ? p.holeLobe * (0.6 + 0.8 * hashU01(o.seed, 0x0a3)) * holeRmm : 0;
    const lobePh = 2 * Math.PI * hashU01(o.seed, 0x0a4);
    const HAND = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const f = U[k] / ls.step;
      const i = Math.min(ls.n - 1, Math.floor(f));
      const t = f - i;
      const xv = lerp(ls.x[i], ls.x[i + 1], t);
      let e = FA_[k] * G_[k] * SW[k] * xv + p.cA * sizeK * AW[k] + KP[k];
      if (TR) e += TR[k] * SW[k];
      e += HEAD[k];
      for (const g of gross) {
        if (g.type === 'lurch') continue;
        let du = U[k] - (g.u - g.lenMm / 2);
        if (du < 0) du += P;
        if (du > P - 1e-9) du -= P;
        if (du >= 0 && du <= g.lenMm) e += (g.type === 'out' ? 1 : -1) * g.ampMm * 0.5 * (1 - Math.cos((2 * Math.PI * du) / g.lenMm));
      }
      HAND[k] = e;
    }
    for (let f = 0; f < nf; f++) {
      const ka = FS[f], kb = FS[f + 1], ea = HAND[ka], eb = HAND[W(kb)], span = Math.max(1e-9, U[kb] - U[ka]);
      for (let k = ka; k < kb; k++) E[k] = lerp(ea, eb, (U[k] - U[ka]) / span);
    }
    for (let k = 0; k < n; k++) {
      let e = E[k];
      if (plan.grainPullMm) e += grainPull(Math.cos(ANG[k]), Math.sin(ANG[k]), NX[k], NY[k], plan.grainAngle, plan.grainPullMm);
      if (ovalAmp) e += ovalAmp * Math.cos((4 * Math.PI * U[k]) / P + ovalPh) + lobeAmp * Math.cos((6 * Math.PI * U[k]) / P + lobePh);
      E[k] = e * DK[k] * (o.eScale ?? 1);
    }
    // on a curve the hand turns the sheet one way, never back; a small child now and then does it anyway
    if (p.h > 0 && nf >= 4) {
      const m = nf, ks = FS.slice(0, m), sB = hash32(o.seed, S_JOIN ^ 0x3b), off = Float64Array.from(ks, (k) => E[k]), was = off.slice();
      const next = (i: number): number => ks[(i + 1) % m], prev = (i: number): number => ks[(i + m - 1) % m];
      const dir = ks.map((k, i) => Math.atan2(Y[next(i)] - Y[k], X[next(i)] - X[k]));
      const turn = ks.map((_, i) => { const t = dir[i] - dir[(i + m - 1) % m]; return t - 2 * Math.PI * Math.round(t / (2 * Math.PI)); });
      const keep = ks.map((k, i) => { const c = 2 * Math.floor(AA[k] * 4); return Math.abs(turn[i]) < 3 * DEG || hashU01(sB, c) < p.turnBack ? NaN : 0.35 + 0.35 * hashU01(sB, c + 1); });
      giveWay({ off, turn, keep, length: ks.map((k, i) => Math.hypot(X[next(i)] - X[k], Y[next(i)] - Y[k]) / mm), fixed: ks.map((k, i) => BREAK_KINDS(KIND[k]) || UNST[k] > 0 || UNST[prev(i)] > 0 || DK[k] < 0.01) });
      for (let i = 0; i < m; i++) {
        const ka = FS[i], kb = FS[i + 1], span = Math.max(1e-9, U[kb] - U[ka]), da = off[i] - was[i], db = off[(i + 1) % m] - was[(i + 1) % m];
        if (da || db) for (let k = ka; k < kb; k++) E[k] += lerp(da, db, (U[k] - U[ka]) / span);
      }
    }
    // caps (section 5.9), after everything that moves the line sideways
    /** No more than its share of the strip of waste or paper that is there. */
    const inWidth = (k: number, e: number): number => {
      if (e > 0.02) return Math.min(e, Math.max(0, 0.45 * (widthMm(k, 'waste', e / 0.45 + 0.1) - 0.1)));
      if (e < -0.02) return Math.max(e, -Math.max(0, 0.45 * (widthMm(k, 'paper', -e / 0.45 + 0.25) - 0.25)));
      return e;
    };
    for (let k = 0; k < n; k++) {
      let e = E[k];
      const lim = floorLim(FL[k]);
      if (e < lim) e = lim + (e - lim) * 0.3;
      if (smallAt(k) && Number.isFinite(STROKE[k])) {
        const cap = Math.max(0.01, 0.35 * STROKE[k]);
        e = cap * Math.tanh(e / cap);
      }
      E[k] = inWidth(k, e);
    }
    // regrip kinks: the joint off the line (capped like any event)
    for (const kb of kinkBend) {
      const d = kb.d > 0 ? Math.min(kb.d, wasteCap(kb.k, kb.d)) : -evCap(kb.k, -kb.d);
      E[kb.k] = inWidth(kb.k, E[kb.k] + d * DK[kb.k]);
    }
  }

  // ---- facet endpoints, chords, bows ----
  const SX = new Float64Array(n), SY = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    SX[k] = X[k] + NX[k] * E[k] * mm;
    SY[k] = Y[k] + NY[k] * E[k] * mm;
  }
  const FU0 = new Float64Array(nf), FU1 = new Float64Array(nf);
  const E0x = new Float64Array(nf), E0y = new Float64Array(nf), E1x = new Float64Array(nf), E1y = new Float64Array(nf);
  const NCx = new Float64Array(nf), NCy = new Float64Array(nf), SAG = new Float64Array(nf), FUN = new Uint8Array(nf);
  {
    const sB = hash32(o.seed, S_BOW);
    for (let f = 0; f < nf; f++) {
      const ka = FS[f], kb = FS[f + 1];
      FU0[f] = U[ka];
      FU1[f] = U[kb];
      const a = W(ka), b = W(kb);
      E0x[f] = SX[a];
      E0y[f] = SY[a];
      E1x[f] = SX[b];
      E1y[f] = SY[b];
      const cx = E1x[f] - E0x[f], cy = E1y[f] - E0y[f];
      const cl = Math.hypot(cx, cy) || 1;
      NCx[f] = cy / cl;
      NCy[f] = -cx / cl;
      FUN[f] = UNST[ka] || isChord(ka + 1) ? 1 : 0;
      SAG[f] = FUN[f] || isChord(ka + 1) ? 0 : p.bow * (0.6 + 0.8 * hashU01(sB, Math.floor(AA[a] * 4))) * (cl / mm);
    }
  }
  const facetOf = (u: number): number => {
    let lo = 0, hi = nf - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (FU0[mid] <= u) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  // ---- post-facet offsets: jogs, heading errors at joins, straight-run regrip kinks ----
  const OFF: OffEvent[] = [];
  const extraSamples: number[] = [];
  const addOff = (ev: OffEvent): void => {
    OFF.push(ev);
    if (ev.u0 + ev.span > P) OFF.push({ ...ev, u0: ev.u0 - P });
  };
  /**
   * A restart offset (blind-judge F1): never a right-angle step with a parallel continuation. The restarted snip
   * leaves the line at 25-50 deg up to `step` mm, then converges back over 1.5-6 mm at 12-35 deg: a tapered tag
   * (toward the waste) or a shallow V (into the paper).
   */
  const addJog = (u: number, step: number, rng: Rng): void => {
    const a = Math.abs(step);
    const rise = a / Math.tan(rng.range(25, 50) * DEG);
    const conv = clamp(a / Math.tan(rng.range(12, 35) * DEG), 1.5, 6);
    addOff({ u0: u, span: rise + conv, type: 2, v: step, rel: rise });
    extraSamples.push(u, u + rise);
  };
  for (const sk of straightKinks) if (sk.phi !== 0 && !quietAt(sk.u)) {
    addOff({ u0: sk.u, span: 5 * (sk.rel ?? Math.max(0.5, 0.5 * p.ell)), type: 1, v: sk.phi, rel: sk.rel ?? Math.max(0.5, 0.5 * p.ell) });
  }
  for (const kt of kinkTents) {
    const u0 = mod(kt.u - kt.l, P);
    if (quietAt(kt.u)) continue;
    // (samples at the tent's three joints: the line then bends exactly there)
    addOff({ u0, span: 2 * kt.l, type: 3, v: kt.d, rel: kt.l });
    extraSamples.push(u0, u0 + kt.l, u0 + 2 * kt.l);
  }
  const offAt = (u: number): number => {
    let v = 0;
    for (const ev of OFF) {
      const d = u - ev.u0;
      if (d < 0 || d > ev.span) continue;
      v += ev.type === 3 ? ev.v * (1 - Math.abs(d - ev.rel) / ev.rel) : ev.type === 0 ? ev.v * (1 - d / ev.span) : ev.type === 2 ? (d < ev.rel ? (ev.v * d) / ev.rel : ev.v * (1 - (d - ev.rel) / Math.max(1e-6, ev.span - ev.rel))) : ev.v * d * Math.exp(-d / ev.rel);
    }
    return v;
  };

  // ---- evaluation along the arc ----
  const evalU = (u0: number, withOff = true): Vec2 => {
    const u = u0 >= P ? u0 - P : u0 < 0 ? u0 + P : u0;
    const k = vAt(u);
    const k1 = W(k + 1);
    const du = U[k + 1] - U[k];
    const t = du > 1e-12 ? clamp01((u - U[k]) / du) : 0;
    const px = lerp(X[k], X[k1], t), py = lerp(Y[k], Y[k1], t);
    let nx = lerp(NX[k], NX[k1], t), ny = lerp(NY[k], NY[k1], t);
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const e = lerp(E[k], E[k1], t);
    const sx = px + nx * e * mm, sy = py + ny * e * mm;
    const f = facetOf(u);
    const span = FU1[f] - FU0[f];
    const tf = span > 1e-12 ? clamp01((u - FU0[f]) / span) : 0;
    const bw = 4 * tf * (1 - tf) * SAG[f] * mm;
    const cx = lerp(E0x[f], E1x[f], tf) + NCx[f] * bw, cy = lerp(E0y[f], E1y[f], tf) + NCy[f] * bw;
    const st = DK[k] < 0.01 || DK[k1] < 0.01 ? 1 : FUN[f] ? 0 : lerp(STE[k], STE[k1], t);
    let ox = cx + (sx - cx) * st, oy = cy + (sy - cy) * st;
    let latBase = ((ox - px) * nx + (oy - py) * ny) / mm;
    if (withOff && OFF.length) {
      // a damped span (post-check) damps the offsets too (R3)
      const dk = Math.min(1, lerp(DK[k], DK[k1], t));
      const sc = (o.eScale ?? 1) * dk;
      const off = offAt(u) * sc * mm;
      ox += nx * off;
      oy += ny * off;
    }
    // every term together through the floor, small-work and hole caps (section 5.9, R2)
    const lat = ((ox - px) * nx + (oy - py) * ny) / mm;
    const lc = capTotal(lat, k, k1, t, latBase);
    if (lc !== lat) {
      ox += nx * (lc - lat) * mm;
      oy += ny * (lc - lat) * mm;
    }
    return [ox, oy];
  };
  const normalAt = (u: number): Vec2 => {
    const k = vAt(u);
    const k1 = W(k + 1);
    const du = U[k + 1] - U[k];
    const t = du > 1e-12 ? clamp01((mod(u, P) - U[k]) / du) : 0;
    const nx = lerp(NX[k], NX[k1], t), ny = lerp(NY[k], NY[k1], t);
    const l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l];
  };
  const dirAt = (u: number, back: number): Vec2 => {
    const a = evalU(u - back, false), b = evalU(u, false);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };

  // ---- splices (local replacements of the executed line) ----
  const splices: Splice[] = [];
  const addSplice = (u0: number, u1: number, pts: Vec2[]): boolean => {
    if (!(u1 > u0) || u1 - u0 > 0.45 * P) return false;
    for (const s of splices) {
      // cyclic overlap test
      for (const sh of [-P, 0, P]) if (u0 < s.u1 + sh && u1 > s.u0 + sh) return false;
    }
    splices.push({ u0, u1, pts });
    return true;
  };
  const ev = (kind: string, u: number, q?: Vec2): void => {
    const pt = q ?? evalU(u);
    events.push({ kind, a: absArc(u), x: pt[0], y: pt[1] });
  };
  // regrip kinks on curves (trace, not mistakes)
  for (const u of kinkU) ev('kink', u);
  const runBack = (k: number): number => {
    let j = k - 1;
    while (j > 0 && !BRK[j]) j--;
    return U[k] - U[Math.max(0, j)];
  };
  const runFwd = (k: number): number => {
    let j = k + 1;
    while (j < n && !BRK[j]) j++;
    return U[Math.min(n, j)] - U[k];
  };
  const slitLine = (from: Vec2, dir: Vec2, lenMm: number, widthMm: number, rng: Rng): Slit => {
    const len = lenMm * mm;
    const bend = rng.range(-0.08, 0.08);
    const nx = dir[1], ny = -dir[0];
    const pts: Vec2[] = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const off = bend * len * t * t;
      pts.push([from[0] + dir[0] * len * t + nx * off, from[1] + dir[1] * len * t + ny * off]);
    }
    return { points: pts, widthPx: widthMm * mm * rng.range(0.8, 1.2) };
  };
  const hairline = lerp(0.12, 0.06, p.r);

  // ---- corners, V notches, shoulders (section 5.4) ----
  for (const k of restarts) {
    const kind = KIND[k];
    const u = U[k];
    if (quietAt(u) || p.h <= 0) continue;
    const cell = Math.floor(AA[k] * 4);
    if (kind === PK_MITRE || kind === PK_FLAT) {
      const rng = site(o.seed, S_CORNER, cell);
      const back = Math.min(runBack(k), runFwd(k));
      const C = evalU(u);
      const dIn = dirAt(u, Math.max(0.05, Math.min(1, 0.3 * runBack(k))));
      const dOut = (() => {
        const b = evalU(u + Math.max(0.05, Math.min(1, 0.3 * runFwd(k))), false);
        const l = Math.hypot(b[0] - C[0], b[1] - C[1]) || 1;
        return [(b[0] - C[0]) / l, (b[1] - C[1]) / l] as Vec2;
      })();
      // corner angle error on the second run (section 5.4)
      const phi = rng.gauss() * p.joinSigma * 1.5;
      if (phi !== 0) addOff({ u0: u, span: 5 * p.rhoS, type: 1, v: phi, rel: p.rhoS });
      const turn = Math.acos(clamp(dIn[0] * dOut[0] + dIn[1] * dOut[1], -1, 1));
      const alpha = Math.PI - turn; // interior angle at the tip
      const roll = rng.float();
      const aniso = (plan.anisotropy ?? 0) >= 0.8 ? 0.6 + 0.6 * G_[k] : 1;
      const pChop = p.chop, pRound = p.round, pTag = p.tornTag * aniso;
      if (roll < pChop && alpha > 0.15 && chopsLeft > 0) {
        chopsLeft--;
        const c = evCap(k, rng.range(p.chopChord[0], p.chopChord[1]));
        const delta = Math.min(rng.range(p.chopAsym[0], p.chopAsym[1]), 0.45 * turn) * (rng.chance(0.5) ? 1 : -1);
        const sa = Math.sin(alpha);
        const ba = turn / 2 + delta, bb = turn / 2 - delta;
        let da = (c * Math.sin(bb)) / Math.max(0.05, sa), db = (c * Math.sin(ba)) / Math.max(0.05, sa);
        const kk = Math.min(1, (0.45 * back) / Math.max(da, db, 1e-6));
        da *= kk;
        db *= kk;
        if (da > 0.05 && db > 0.05 && addSplice(u - da, u + db, [])) ev('chop', u, C);
      } else if (roll < pChop + pRound && turn > 0.2) {
        const Rr = 0.5 * p.rMin * rng.range(0.8, 1.2);
        let tl = Rr * Math.tan(turn / 2);
        tl = Math.min(tl, 0.4 * back);
        if (tl > 0.05) {
          const Qa = evalU(u - tl), Qb = evalU(u + tl);
          const nseg = rng.chance(0.5) ? 2 : 3;
          // the arc tangent to both runs, as 2-3 straight facets with uneven joints
          const mx = (Qa[0] + Qb[0]) / 2, my = (Qa[1] + Qb[1]) / 2;
          const inner: Vec2[] = [];
          for (let i = 1; i < nseg; i++) {
            const t = i / nseg + rng.range(-0.08, 0.08);
            // quadratic Bezier through the corner as control: tangent to both runs
            const w0 = (1 - t) * (1 - t), w1 = 2 * t * (1 - t), w2 = t * t;
            const x = w0 * Qa[0] + w1 * C[0] + w2 * Qb[0], y = w0 * Qa[1] + w1 * C[1] + w2 * Qb[1];
            inner.push([x + (mx - x) * 0.02, y + (my - y) * 0.02]);
          }
          if (addSplice(u - tl, u + tl, inner)) ev('round', u, C);
        }
      } else if (roll < pChop + pRound + pTag && tagsLeft > 0) {
        tagsLeft--;
        const gap = rng.range(0.1, 0.6), tag = Math.min(evCap(k, rng.range(0.2, 0.8)), markLenCap);
        const g = Math.min(gap, 0.4 * back);
        const nC = normalAt(u);
        const T: Vec2 = [C[0] + (dIn[0] * 0.55 + nC[0] * 0.45) * tag * mm, C[1] + (dIn[1] * 0.55 + nC[1] * 0.45) * tag * mm];
        const mid: Vec2 = [(C[0] + T[0]) / 2 + rng.range(-0.08, 0.08) * mm, (C[1] + T[1]) / 2 + rng.range(-0.08, 0.08) * mm];
        if (tag > 0.05 && addSplice(u - 0.02, u + g, [mid, T])) ev('tornTag', u, C);
      }
    } else if (kind === PK_V) {
      const rng = site(o.seed, S_V, cell);
      const Vp = evalU(u);
      const back = Math.min(runBack(k), runFwd(k));
      if (rng.chance(p.undershootP)) {
        const d = Math.min(rng.range(0.3, 1) * p.undershootMax, 0.45 * back);
        if (d > 0.05) {
          const da = d, db = d * rng.range(0.8, 1.2);
          const inner: Vec2[] = [];
          if (!rng.chance(0.6)) {
            // torn: the waste wedge was torn off, leaving a ragged tag toward the bottom
            const Qa = evalU(u - da), Qb = evalU(u + db);
            for (let i = 1; i <= 3; i++) {
              const t = i / 4;
              const x = lerp(Qa[0], Qb[0], t), y = lerp(Qa[1], Qb[1], t);
              const pull = Math.sin(Math.PI * t) * rng.range(0.15, 0.4);
              inner.push([x + (Vp[0] - x) * pull + rng.range(-0.06, 0.06) * mm, y + (Vp[1] - y) * pull + rng.range(-0.06, 0.06) * mm]);
            }
          }
          if (addSplice(u - da, u + db, inner)) ev('undershoot', u, Vp);
        }
      } else if (rng.chance(p.overcut)) {
        const mean = p.overcutMean;
        let L = mean * (0.5 + 0.5 * -Math.log(Math.max(1e-6, 1 - rng.float())));
        L = slitCap(evCap(k, Math.min(p.overcutMax, L)));
        if (L > 0.05) {
          const first = rng.chance(0.6);
          const d = first ? dirAt(u, Math.max(0.05, Math.min(1, 0.3 * runBack(k)))) : (() => {
            const b = evalU(u + Math.max(0.05, Math.min(1, 0.3 * runFwd(k))), false);
            const l = Math.hypot(b[0] - Vp[0], b[1] - Vp[1]) || 1;
            return [-(b[0] - Vp[0]) / l, -(b[1] - Vp[1]) / l] as Vec2;
          })();
          slits.push(slitLine(Vp, d, L, hairline, rng));
          ev('overcut', u, Vp);
        }
      }
    } else if (kind === PK_SHOULDER) {
      const rng = site(o.seed, S_SH, cell);
      if (rng.chance(p.refineJog)) {
        const step = evCap(k, rng.range(0.2, 1) * (1 - p.r) * p.rf) * (rng.chance(0.6) ? 1 : -1);
        if (Math.abs(step) > 0.01) {
          addJog(u, step, rng);
          ev('refineJog', u);
        }
      }
      if (rng.chance(p.hangnail) && tagsLeft > 0 && hangnailAt(u, k, rng)) tagsLeft--;
    }
  }

  // ---- snips and joins (section 5.3) ----
  function hangnailAt(u: number, k: number, rng: Rng, tiny = false): boolean {
    const dIn = dirAt(u, 0.6);
    const nO = normalAt(u);
    // (tiny: a skilled hand's regrip sliver, short and narrow but still a visible nub of waste)
    const len = tiny ? Math.min(evCap(k, rng.range(p.tagMm - 0.005, p.tagMm + 0.005)), markLenCap) : Math.min(evCap(k, rng.range(p.hangLen[0], p.hangLen[1])), markLenCap);
    const wd = tiny ? Math.min(len, rng.range(0.05, 0.1)) : Math.min(len, rng.range(p.hangWidth[0], p.hangWidth[1]));
    if (len < 0.05) return false;
    // (a tiny tag is a slim near-vertical nub about half a mm tall: measured along the arc it stays under .6 mm wide)
    const back = len * (tiny ? rng.range(0.1, 0.2) : rng.range(0.45, 0.85));
    const B0 = evalU(u - back);
    const ang = tiny ? rng.range(1.3, 1.5) : rng.range(0.15, 0.6);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const tip: Vec2 = [B0[0] + (dIn[0] * ca + nO[0] * sa) * len * mm, B0[1] + (dIn[1] * ca + nO[1] * sa) * len * mm];
    const root: Vec2 = [B0[0] - nO[0] * wd * mm, B0[1] - nO[1] * wd * mm];
    if (addSplice(u - back, u + wd * rng.range(0.5, 1.5), [tip, root])) {
      ev('hangnail', u, tip);
      return true;
    }
    return false;
  }
  const snips = joins.length;

  const fullC = Math.min(1, p.fullClosure + (hole ? 0.2 * p.h : 0));
  let chewLen = 0;
  const sCZ = hash32(o.seed, 0xc4e3);
  /** Chew zones: about half of the 60 mm arc cells hold one 14 mm stretch where the blunt blade chews (F4). */
  const chewZone = (u: number): boolean => {
    const a = absArc(u);
    const c = Math.floor(a / 60);
    if (hashU01(sCZ, 2 * c) > 0.55) return false;
    const ctr = (c + 0.15 + 0.7 * hashU01(sCZ, 2 * c + 1)) * 60;
    return Math.abs(a - ctr) < 7;
  };
  for (const k of joins) {
    const u = U[k];
    if (quietAt(u) || p.h <= 0) continue;
    const kind = KIND[k];
    if (kind === PK_MITRE || kind === PK_FLAT || kind === PK_V || kind === PK_SHOULDER) continue;
    const cell = Math.floor(AA[k] * 4);
    const rng = site(o.seed, S_JOIN, cell);
    if (k === 0 && o.closureStepMm !== undefined) continue; // the loop closure of a hole: holes.ts decides
    if (!rng.chance(fullC)) continue;
    // the blade closed to the tip: about a third of the restarts sit off the old line (a tapered tag or a shallow
    // V); the others are a pure change of heading (the join polyline)
    if (rng.chance(JOG_SHARE)) {
      let step = rng.range(p.jogLo, p.jogHi) * (rng.chance(0.6) ? 1 : -1);
      step = step > 0 ? Math.min(evCap(k, step), wasteCap(k, step), markLenCap) : -Math.min(evCap(k, -step), markLenCap);
      if (Math.abs(step) > 0.005) {
        addJog(u, step, rng);
        ev('jog', u);
      }
    }
    const aniso = (plan.anisotropy ?? 0) >= 0.8 ? 0.6 + 0.6 * G_[k] : 1;
    // chews cluster where the blunt blade struggles (1-2 zones per 60 mm cell, F4); in a zone nearly every closing chews, before any other mark
    const chews = chewZone(u) && rng.chance(p.chewEnd) && chewLen < 0.1 * P;
    const roll = chews ? 1 : rng.float();
    if (roll < p.hangnail * aniso) {
      if (tagsLeft > 0 && hangnailAt(u, k, rng)) tagsLeft--;
    } else if (roll < p.hangnail * aniso + p.notch) {
      const d = Math.min(evCap(k, rng.range(0.2, 0.8)), markLenCap);
      if (d > 0.05) {
        const J = evalU(u);
        const dIn = dirAt(u, 0.6);
        const nO = normalAt(u);
        const q: Vec2 = [J[0] - nO[0] * d * mm + dIn[0] * d * mm * rng.range(-0.3, 0.3), J[1] - nO[1] * d * mm + dIn[1] * d * mm * rng.range(-0.3, 0.3)];
        if (addSplice(u - d * rng.range(0.3, 0.7), u + d * rng.range(0.4, 0.9), [q])) ev('notch', u, q);
      }
    } else if (chews) {
      // a chewed snip end: shallow (<= .25 mm), irregular, sawtooth-ish with rounded bottoms (F4), never a row of
      // identical flat-bottomed squares
      const depth = evCap(k, rng.range(0.08, 0.2) * (0.7 + 0.6 * Math.min(1, p.dull))), len = rng.range(0.5, 2);
      if (depth > 0.03) {
        const nO = normalAt(u);
        const inner: Vec2[] = [];
        const m = rng.chance(0.5) ? 3 : 4;
        for (let i = 1; i <= m; i++) {
          const t = clamp01(i / (m + 1) + rng.range(-0.06, 0.06));
          const b = evalU(u - len / 2 + t * len);
          const d = depth * Math.pow(Math.sin(Math.PI * t), 0.8) * (i % 2 ? rng.range(0.7, 1.15) : rng.range(0.2, 0.6));
          inner.push([b[0] - nO[0] * d * mm, b[1] - nO[1] * d * mm]);
        }
        if (addSplice(u - len / 2, u + len / 2, inner)) {
          chewLen += len;
          ev('chew', u);
        }
      }
    }
    // concave join: the blade ran straight on into the paper
    // (from Weekend crafter up only a real corner does that: the hand follows a gentle bend, such as a border that narrows)
    let tw = 0;
    for (let j = k - 3; j <= k + 3; j++) tw += TURN[W(j)];
    if (tw < -p.overshootTurn && rng.chance(p.overshoot)) {
      const L = slitCap(evCap(k, rng.range(0.3, 2) * (1 - 0.7 * p.r)));
      if (L > 0.05) {
        const J = evalU(u);
        slits.push(slitLine(J, dirAt(u, 0.6), L, hairline, rng));
        ev('overshoot', u, J);
      }
    }
  }
  // regrip slivers (skilled hands): one tiny tag where the blade was reset, never next to another mark
  for (const tg of tagRegrips) {
    // (a few mm past the regrip's kink: on top of the kink's bump the nub would be wider than a tag)
    const u = mod(tg.u + 2 * JOG_RISE_MM + 1, P);
    const k = Math.min(n - 1, Math.max(1, nearestV(u)));
    if (quietAt(u) || p.h <= 0 || tagsLeft <= 0) continue;
    if (hangnailAt(u, k, site(o.seed, S_JOIN ^ 0x1d, tg.cell), true)) tagsLeft--;
  }
  // a hole's closure step (closure mark / access-slit step): the loop end arrives off its start, ramping over
  // the last rho_s mm
  if (o.closureStepMm && Math.abs(o.closureStepMm) > 0.005 && !quietAt(0)) {
    const st = o.closureStepMm > 0 ? Math.min(o.closureStepMm, wasteCap(0, o.closureStepMm)) : -evCap(0, -o.closureStepMm);
    if (Math.abs(st) > 0.005) {
      closingRamp = { len: Math.max(0.3, p.rhoS), v: st };
      extraSamples.push(P - 0.01);
      ev('closure', 0);
    }
  }

  // ---- accidental snips (section 5.6), outer rings only ----
  if (!hole && p.accidentalPerM > 0) {
    const sA = hash32(o.seed, S_ACC);
    const cells = Math.ceil(P / 10);
    for (let c = 0; c < cells; c++) {
      if (hashU01(sA, 2 * c) >= p.accidentalPerM * 0.01) continue;
      const a = (c + hashU01(sA, 2 * c + 1)) * 10;
      if (a >= P) continue;
      const u = mod(a - aS, P);
      if (quietAt(u)) continue;
      const k = nearestV(u);
      const rng = site(o.seed, S_ACC, c);
      const ang = rng.range(20, 70) * DEG * (rng.chance(0.5) ? 1 : -1);
      const nO = normalAt(u);
      const tx = -nO[1], ty = nO[0];
      const d: Vec2 = [-nO[0] * Math.sin(Math.abs(ang)) + Math.sign(ang) * tx * Math.cos(ang), -nO[1] * Math.sin(Math.abs(ang)) + Math.sign(ang) * ty * Math.cos(ang)];
      const dl = Math.hypot(d[0], d[1]) || 1;
      const L = slitCap(evCap(k, rng.range(p.accLen[0], p.accLen[1])));
      if (L < 0.1) continue;
      const q = evalU(u);
      slits.push(slitLine(q, [d[0] / dl, d[1] / dl], L, hairline * 1.2, rng));
      ev('accidental', u, q);
    }
  }

  // ---- kid levels, chord ends (R4): a child bridging a notch often starts to follow the outline into it, gives up
  // and cuts straight across, leaving a slit into the bridged flap where the chord leaves the line ----
  if (!hole && p.ladder < 0.25 && p.h > 0 && p.overcut > 0) {
    const cands: { end: number; km: number; fm: number; u: number; fire: boolean }[] = [];
    let k = 0;
    while (k < n) {
      if (!isChord(k)) {
        k++;
        continue;
      }
      let e = k;
      while (e + 1 < n && isChord(e + 1)) e++;
      const a0 = Math.max(0, k - 1), b0 = Math.min(n - 1, e + 1);
      let fm = 0, km = k;
      for (let j = k; j <= e; j++)
        if (FL[j] > fm) {
          fm = FL[j];
          km = j;
        }
      if (fm > 1 && U[b0] - U[a0] > 3) {
        // one false start per bridged notch at most, at the end where the hand came in
        const rng0 = site(o.seed, S_V ^ 0x3c, Math.floor(AA[a0] * 4));
        const end = rng0.chance(0.5) ? a0 : b0;
        const u = rng0.float();
        cands.push({ end, km, fm, u, fire: u < p.overcut * 0.15 });
      }
      k = e + 1;
    }
    // below Kindergarten a piece with bridged notches shows at least one (the youngest hands always try one notch)
    if (p.ladder < 0.25 && cands.length >= 3 && !cands.some((c) => c.fire)) cands.reduce((a, b) => (b.u < a.u ? b : a)).fire = true;
    for (const c of cands) {
      if (!c.fire) continue;
      // (a slit never makes the rings cross, so a damped span does not silence it; settleSlit keeps it valid)
      const rng = site(o.seed, S_V ^ 0x3d, Math.floor(AA[c.end] * 4));
      const S0 = evalU(U[c.end]);
      const B = evalU(U[c.km]);
      const nB = normalAt(U[c.km]);
      // aim 80 % of the way down to the subject under the flap's deepest point: the slit stays in the flap
      const T: Vec2 = [B[0] - nB[0] * c.fm * 0.8 * mm, B[1] - nB[1] * c.fm * 0.8 * mm];
      const dx = T[0] - S0[0], dy = T[1] - S0[1];
      const dl = Math.hypot(dx, dy);
      if (dl < 0.5 * mm) continue;
      let L = p.overcutMean * (0.5 + 0.5 * -Math.log(Math.max(1e-6, 1 - rng.float())));
      L = slitCap(Math.min(L, p.overcutMax, (0.85 * dl) / mm));
      if (L < 0.3) continue;
      slits.push(slitLine(S0, [dx / dl, dy / dl], L, hairline, rng));
      ev('overcut', U[c.end], S0);
    }
  }
  // ---- gross lurches (section 5.5): a straight overshoot into the waste and back ----
  for (const g of o.gross ?? []) {
    if (g.type !== 'lurch') continue;
    const u = mod(g.a - aS, P);
    if (quietAt(u)) continue;
    const k = nearestV(u);
    const amp = Math.min(evCap(k, g.ampMm * 4), wasteCap(k, g.ampMm));
    if (amp < 0.1) continue;
    const half = g.lenMm / 2;
    const Q = evalU(u);
    const nO = normalAt(u);
    const rng = site(o.seed, S_LURCH, Math.floor(g.a * 4));
    const skew = rng.range(-0.25, 0.25) * half;
    const apex: Vec2 = [Q[0] + nO[0] * amp * mm, Q[1] + nO[1] * amp * mm];
    if (addSplice(u - half + skew, u + half + skew, [apex])) ev('lurch', u, apex);
  }

  // ---- blunt blade: torn micro-stretches and folded-over lips (section 2.2) ----
  if (p.tornStretchPer100 > 0) {
    const sT = hash32(o.seed, S_TORN);
    const cells = Math.ceil(P / 25);
    for (let c = 0; c < cells; c++) {
      if (hashU01(sT, 3 * c) >= Math.min(0.9, p.tornStretchPer100 * 0.25)) continue;
      const a = (c + hashU01(sT, 3 * c + 1)) * 25;
      if (a >= P) continue;
      const u = mod(a - aS, P);
      if (quietAt(u)) continue;
      const k = nearestV(u);
      const len = 1 + 4 * hashU01(sT, 3 * c + 2);
      const amp = evCap(k, 0.1 + 0.2 * hashU01(sT, 7 * c + 5));
      if (amp < 0.02) continue;
      const m = Math.max(3, Math.round(len / 0.1));
      const inner: Vec2[] = [];
      const sn = hash32(sT, c);
      for (let i = 1; i < m; i++) {
        const uu = u + (i / m) * len;
        const b = evalU(uu);
        const nO = normalAt(uu);
        const env = Math.sin((Math.PI * i) / m);
        const j = amp * env * clamp(noise1D(uu / 0.3, sn) * N1_NORM, -2, 2) * 0.6;
        inner.push([b[0] + nO[0] * j * mm, b[1] + nO[1] * j * mm]);
      }
      if (addSplice(u, u + len, inner)) ev('tornStretch', u + len / 2);
    }
  }
  // (a lip folded over a thin letter stroke reads as a bite out of the letter: pictures and shapes only)
  // (a small child's letters keep them: unreadable there is believable)
  if (p.lipPer100 > 0 && (!lettering || p.ladder < 0.25)) {
    const sL = hash32(o.seed, S_LIP);
    const cells = Math.ceil(P / 50);
    for (let c = 0; c < cells; c++) {
      if (hashU01(sL, 3 * c) >= Math.min(0.9, p.lipPer100 * 0.5)) continue;
      const a = (c + hashU01(sL, 3 * c + 1)) * 50;
      const len = 3 + 5 * hashU01(sL, 3 * c + 2);
      if (a + len >= P) continue;
      const u = mod(a - aS, P);
      if (quietAt(u)) continue;
      const k = nearestV(u + len / 2);
      const w = Math.min(0.5 + 1.5 * hashU01(sL, 7 * c + 3), 0.35 * widthMm(k, 'paper', 6));
      if (w < 0.15) continue;
      // flap ring [P1, inner curve, P2]: the fold line P1-P2 runs along the edge, the folded-over sliver of
      // paper (back side up) lies on the front, up to w into the paper
      const m = 7;
      const flap: Vec2[] = [evalU(u)];
      for (let i = 1; i < m; i++) {
        const uu = u + (i / m) * len;
        const b = evalU(uu);
        const nO = normalAt(uu);
        const d = w * Math.pow(Math.sin((Math.PI * i) / m), 0.7);
        flap.push([b[0] - nO[0] * d * mm, b[1] - nO[1] * d * mm]);
      }
      flap.push(evalU(u + len));
      if (signedArea(flap) < 0) flap.reverse();
      flaps.push(flap);
      ev('lip', u + len / 2);
    }
  }

  // ---- assembly ----
  // samples: every plan vertex and the points just before a step (splice ends are evaluated on their own)
  const samples: number[] = [];
  for (let k = 0; k < n; k++) samples.push(U[k]);
  for (const s of extraSamples) samples.push(mod(s, P));
  samples.sort((a, b) => a - b);
  // normalise splices into [0, P) and pick a seam outside all of them
  const SP = splices.map((s) => {
    const sh = Math.floor(s.u0 / P) * P;
    return { u0: s.u0 - sh, u1: s.u1 - sh, pts: s.pts };
  });
  SP.sort((a, b) => a.u0 - b.u0);
  let seam = 0;
  if (SP.length) {
    let bestGap = -1;
    for (let i = 0; i < SP.length; i++) {
      const end = SP[i].u1;
      const nextStart = i + 1 < SP.length ? SP[i + 1].u0 : SP[0].u0 + P;
      const gap = nextStart - end;
      if (gap > bestGap) {
        bestGap = gap;
        seam = mod(end + gap / 2, P);
      }
    }
  }
  const rel = (u: number): number => mod(u - seam, P);
  const SPr = SP.map((s) => ({ w0: rel(s.u0), w1: rel(s.u0) + (s.u1 - s.u0), u0: s.u0, u1: s.u1, pts: s.pts })).sort((a, b) => a.w0 - b.w0);
  const order = samples.map((u) => ({ u, w: rel(u) })).sort((a, b) => a.w - b.w);
  const out: Vec2[] = [];
  const arcs: number[] = [];
  let sp = 0;
  let skipTo = -1;
  /**
   * An event point plus the line: never more than .4 x the stroke off the line on narrow strokes (either side: the
   * Kindergarten L), never past the floor, within .35 of a hole's radius (section 5.9).
   */
  const narrowClamp = (q: Vec2, u0: number): Vec2 => {
    const uu = mod(u0, P);
    const k = vAt(uu), k1 = W(k + 1);
    const du = U[k + 1] - U[k];
    const t = du > 1e-12 ? clamp01((uu - U[k]) / du) : 0;
    const px = lerp(X[k], X[k1], t), py = lerp(Y[k], Y[k1], t);
    const n0 = normalAt(uu);
    const lat = ((q[0] - px) * n0[0] + (q[1] - py) * n0[1]) / mm;
    const fl = lerp(FL[k], FL[k1], t);
    let lo = floorLim(fl) - 0.15, hi = Infinity;
    const sk = Math.min(STROKE[k], STROKE[k1]);
    if (sk < 1e6) {
      lo = Math.max(lo, -0.4 * sk);
      hi = Math.max(0.05, 0.42 * sk - Math.max(0, fl));
    }
    if (hole) {
      lo = Math.max(lo, -0.35 * holeRmm);
      hi = Math.min(hi, 0.35 * holeRmm);
    }
    const lc = clamp(lat, lo, hi);
    let r: Vec2 = lc !== lat ? [q[0] + n0[0] * (lc - lat) * mm, q[1] + n0[1] * (lc - lat) * mm] : q;
    if (sk < 1e6) {
      // near a letter's corner the local normal undersells a tag that runs on past the corner: the true distance to
      // the plan line is capped too
      // nearest point of the plan line within +-4 mm of arc (a local window keeps this O(1) per point)
      const win = Math.max(2, Math.ceil((4 * n) / Math.max(1e-6, P)));
      let bd = Infinity, cx = r[0], cy = r[1], side = 0;
      for (let j = k - win; j <= k + win; j++) {
        const ja = W(j), jb = W(j + 1);
        const ax = X[ja], ay = Y[ja], ex = X[jb] - ax, ey = Y[jb] - ay;
        const l2 = ex * ex + ey * ey;
        const tt = l2 > 1e-12 ? clamp01(((r[0] - ax) * ex + (r[1] - ay) * ey) / l2) : 0;
        const qx = ax + ex * tt, qy = ay + ey * tt;
        const dd = (r[0] - qx) ** 2 + (r[1] - qy) ** 2;
        if (dd < bd) {
          bd = dd;
          cx = qx;
          cy = qy;
          // + toward the waste (the executor's normals point there)
          side = (r[0] - qx) * (NX[ja] + NX[jb]) + (r[1] - qy) * (NY[ja] + NY[jb]);
        }
      }
      const d = Math.sqrt(bd) / mm;
      const cap = side >= 0 ? hi : -lo;
      if (d > cap && d > 1e-9) r = [cx + ((r[0] - cx) * cap) / d, cy + ((r[1] - cy) * cap) / d];
    }
    return r;
  };
  const emitSplice = (s: (typeof SPr)[number]): void => {
    const a = evalFinal(s.u0), b = evalFinal(s.u1);
    out.push(a);
    arcs.push(absArc(s.u0));
    const m = s.pts.length;
    for (let i = 0; i < m; i++) {
      const ui = s.u0 + ((i + 1) / (m + 1)) * (s.u1 - s.u0);
      out.push(narrowClamp(s.pts[i], ui));
      arcs.push(absArc(ui));
    }
    out.push(b);
    arcs.push(absArc(s.u1));
    skipTo = Math.max(skipTo, s.w1);
  };
  for (const smp of order) {
    while (sp < SPr.length && SPr[sp].w0 <= smp.w) emitSplice(SPr[sp++]);
    if (smp.w <= skipTo) continue;
    out.push(evalFinal(smp.u));
    arcs.push(absArc(smp.u));
  }
  while (sp < SPr.length) emitSplice(SPr[sp++]);

  const start = evalFinal(0);
  return { pts: out, arcs: Float64Array.from(arcs), slits, flaps, events, start, startNormal: normalAt(0), perimeterMm: P, evalAt: (a: number) => evalFinal(mod(a - aS, P)), snips, restarts: restarts.length + regripK.length };

  // the closing ramp of a hole's closure step, added on top of the offsets
  function evalFinal(u: number): Vec2 {
    const q = evalU(u);
    if (!closingRamp) return q;
    const uu = mod(u, P);
    const d = uu - (P - closingRamp.len);
    if (d <= 0) return q;
    const nO = normalAt(uu);
    const v = closingRamp.v * (d / closingRamp.len) * mm;
    return [q[0] + nO[0] * v, q[1] + nO[1] * v];
  }
}
