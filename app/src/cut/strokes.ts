/**
 * Generic "blade stroke" cutter shared by scissors, craft knife, pinking shears and deckle
 * scissors. A hand cut is modelled on two levels:
 *
 *  - AIM FACETS: the hand aims the blade along a straight-ish chord of the intended path and
 *    re-aims (a kink) when the path has turned too far. Clumsy cutters make long straight facets
 *    (curves become 8-14-gons), skilled ones steer continuously (facets vanish).
 *  - BLADE SNIPS: one scissor closure / one knife drag. At every restart the blade re-enters a
 *    little off the previous cut: a step, sometimes a small V-notch or a hangnail (a sliver of
 *    paper still attached, bent outwards).
 *
 * Without facet parameters a facet == a snip (one chord per stroke). Corners get their own
 * treatment (mitred, chamfered, spiked, overcut, notched, filleted).
 */
import type { Vec2 } from '../model/types';
import { dedupe, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import { LoopNoise } from '../geometry/noise';
import type { Rng } from '../util/random';
import {
  analyze,
  arcAt,
  endDir,
  findCorners,
  miterCorners,
  N,
  P,
  planStrokes,
  polyLength,
  rotateToStraight,
  startDir,
  trimHead,
  trimTail,
  unit,
  type Corner,
  type PathInfo,
  type Slit,
} from './path';

export type Range = [number, number];

export interface StrokeParams {
  spacingPx: number;
  /** Snip (blade stroke) lengths (px) and the max turning within one stroke (rad). */
  lenMin: number;
  lenMax: number;
  maxTurn: number;
  /** Hard cap (blade length of decorative scissors). */
  maxLen?: number;
  /**
   * Aim facet lengths (px). When given, facets (kinks, chords) are planned independently of the
   * snips (steps); otherwise every snip is its own facet.
   */
  facetMin?: number;
  facetMax?: number;
  /** 0 = facet is a straight chord, 1 = follows the path exactly. */
  steer: number;
  /** Std-dev of the facet endpoint error normal to the path (px), AR(1) correlation. */
  endErrPx: number;
  endErrRho: number;
  /** Systematic bias of the endpoint error (px, + = into the waste, i.e. bigger piece). */
  endErrBiasPx?: number;
  /** Junction step (blade re-entry offset) and how much of it persists to the end of the snip. */
  stepPx: number;
  stepProb: number;
  stepPersist?: number;
  /** Std-dev of the bow (sagitta) of a facet (px). */
  bowPx: number;
  /** Continuous hand wobble along the path (knife drag). */
  wobblePx?: number;
  wobbleWavelengthPx?: number;
  /** Bites into the subject (low skill): probability per facet end and depth range (px). */
  biteProb: number;
  biteDepthPx: Range;
  /** Tiny outward burrs at junctions (blades didn't meet). */
  jagProb: number;
  jagHeightPx: Range;
  /** Hangnails at restarts: an attached sliver of paper bent outwards. */
  hangnail?: { prob: number; lenPx: Range; widthPx: Range };
  /** Small V-notch where the blade re-entered (restarts that are not corners). */
  restartNotch?: { prob: number; depthPx: Range };
  /** Accidental slits into the piece (rate per px of outline) and their lengths. */
  accidental?: { perPx: number; lenPx: Range };
  /**
   * Undercut corners (knife): the two cuts stopped short of each other and the piece was torn
   * free, leaving a small fibrous torn bridge. Probability per corner, bridge length (px) and
   * the size of the fibrous raggedness (px).
   */
  undercut?: { prob: number; lenPx: Range; fibrePx: number };
  /** Overshoot slit at smooth junctions that turn concave. */
  overshootProb: number;
  overshootLenPx: Range;
  convex: { chamferProb: number; chamferPx: Range; spikeProb: number; spikePx: Range };
  concave: { slitInProb: number; slitOutProb: number; slitLenPx: Range; notchProb: number; notchPx: Range; filletProb: number; filletPx: Range };
  slitWidthPx: number;
  /** Corner detection on the ideal path. */
  cornerWindowPx: number;
  cornerThreshold: number;
  /** Probability that a rounded convex offset arc is cut as a sharp mitre, and the mitre limit. */
  miterProb: number;
  miterLimitPx: number;
  /**
   * Largest radius (px) of a rounded corner that is mitred: about the margin (the offset arcs).
   * Rounder corners are curves of the subject (letter bowls at margin 0) and are followed.
   */
  miterArcMaxPx?: number;
  /**
   * Radius the margin offset rounds corners with (px, ~margin): mitre tips may stick out past the
   * rounded corner only as far as restoring such an arc needs (narrow stroke ends are bevelled
   * instead of sharpened into pencil points). See miterCorners.
   */
  miterTipRadiusPx?: number;
  /**
   * Local half width of the paper (px) at an outline point (x, y) with outward normal (nx, ny),
   * measured up to maxPx (ToolContext.halfWidthAt). Spikes, hangnails and slits are kept below
   * ~0.4 of the local stroke width with it, so letters and thin strips keep their shape.
   */
  halfWidthAt?: (x: number, y: number, nx: number, ny: number, maxPx: number) => number;
  /**
   * Leash (px): no point of the cut may end up further than this outside the aimed path (after
   * mitring). A safety net against numerical blow-ups of the junction details; the knife uses it.
   */
  maxOutPx?: number;
  /** Optional tooth / scallop profile along each snip: offset (px, + = outwards) at arc u of snip j. */
  profile?: (j: number, u: number, strokeLen: number) => number;
  /** Resample spacing for profiled strokes (px). */
  profileSpacingPx?: number;
  /**
   * Largest outward offset of the profile (px). With halfWidthAt, each snip's profile is scaled
   * down where the paper is narrow (peak <= ~0.15 of the local stroke width, at least 40 % of the
   * pattern kept): the teeth of a thin serif stay smaller than those of the stem.
   */
  profileAmpPx?: number;
}

export interface StrokeCutResult {
  ring: Ring;
  slits: Slit[];
  /** Optional score lines (e.g. knife ruler slips). */
  creases?: { a: Vec2; b: Vec2; strength: number }[];
}

const pick = (rng: Rng, r: Range) => rng.range(r[0], r[1]);

interface Boundary {
  k: number; // unwrapped vertex index
  corner: Corner | null;
  /** The hand re-aimed here (facet kink). */
  facet: boolean;
}

const capR = (r: Range, m: number): Range => [Math.min(r[0], m * 0.5), Math.min(r[1], m)];

/** Feature width of a ring, 2 * area / perimeter (px; NaN for a degenerate ring). */
export function featureWidthPx(ring: Ring): number {
  let per = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    per += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return per > 0 ? (2 * Math.abs(signedArea(ring))) / per : NaN;
}

/**
 * Scale the clumsy details to the shape: a 6 mm stroke of a cut-out letter can't take a 20 mm
 * aim facet or a 6 mm snip slit and stay legible (kids slow down on small things). The feature
 * width ~ 2 * area / perimeter (stroke width of thin shapes, radius of round ones); on ordinary
 * pieces (trees, ornaments: 12-30 mm) the caps don't bite.
 */
export function fitToFeatures(p: StrokeParams, ring: Ring): StrokeParams {
  const fw = featureWidthPx(ring);
  if (!(fw >= 0)) return p;
  const q: StrokeParams = { ...p, convex: { ...p.convex }, concave: { ...p.concave } };
  if (q.facetMax !== undefined) {
    q.facetMax = Math.min(q.facetMax, 2.2 * fw);
    q.facetMin = Math.min(q.facetMin ?? q.facetMax, 1.3 * fw, q.facetMax);
  }
  q.endErrPx = Math.min(q.endErrPx, 0.08 * fw);
  q.stepPx = Math.min(q.stepPx, 0.08 * fw);
  q.bowPx = Math.min(q.bowPx, 0.06 * fw);
  q.biteDepthPx = capR(q.biteDepthPx, 0.25 * fw);
  q.overshootLenPx = capR(q.overshootLenPx, 0.3 * fw);
  q.concave.slitLenPx = capR(q.concave.slitLenPx, 0.4 * fw);
  q.concave.notchPx = capR(q.concave.notchPx, 0.2 * fw);
  q.concave.filletPx = capR(q.concave.filletPx, 0.3 * fw);
  q.convex.chamferPx = capR(q.convex.chamferPx, 0.35 * fw);
  // corner spikes (slivers left where the second cut started past the corner): a 2.5 mm needle is a
  // detail on a tree but a horn on a 10 mm letter chip (the local stroke width caps them further,
  // see widthCap in strokeCut)
  q.convex.spikePx = capR(q.convex.spikePx, 0.25 * fw);
  if (q.hangnail) q.hangnail = { ...q.hangnail, lenPx: capR(q.hangnail.lenPx, 0.35 * fw) };
  if (q.restartNotch) q.restartNotch = { ...q.restartNotch, depthPx: capR(q.restartNotch.depthPx, 0.15 * fw) };
  if (q.accidental) q.accidental = { ...q.accidental, lenPx: capR(q.accidental.lenPx, 0.4 * fw) };
  if (q.undercut) q.undercut = { ...q.undercut, lenPx: capR(q.undercut.lenPx, 0.3 * fw), fibrePx: Math.min(q.undercut.fibrePx, 0.05 * fw) };
  return q;
}

/** Cuts one ring (outer or hole) with blade strokes. */
export function strokeCut(ring: Ring, p0: StrokeParams, rng: Rng, seed: number): StrokeCutResult {
  const slits: Slit[] = [];
  const isHole = signedArea(ring) < 0;
  const p = fitToFeatures(p0, ring);
  // 1. analyse the ideal path, mitre rounded convex offset arcs
  let info = analyze(ring, p.spacingPx);
  if (info.n < 8) return { ring: ring.slice(), slits };
  info = rotateToStraight(info, p.cornerWindowPx);
  const c0 = findCorners(info, p.cornerWindowPx, p.cornerThreshold);
  const toMiter = c0.filter((c) => c.convex && rng.chance(p.miterProb));
  if (toMiter.length) {
    // a mitre point may stick out ~0.4 of the piece's feature width past the rounded corner: a
    // star tip keeps its point, a 2 mm strip's slanted end is bevelled instead of growing a
    // 1.5 mm pencil point
    const fw = featureWidthPx(ring);
    const tipOut = p.miterTipRadiusPx !== undefined && fw > 0 ? 0.4 * fw : Infinity;
    const mitred = miterCorners(info, toMiter, p.miterLimitPx, p.miterArcMaxPx, p.miterTipRadiusPx, tipOut);
    info = rotateToStraight(analyze(mitred, p.spacingPx, 28), p.cornerWindowPx);
  }
  // sharp corners now: detect with a tighter window
  const corners = findCorners(info, Math.max(3 * p.spacingPx, p.cornerWindowPx * 0.5), p.cornerThreshold);
  const n = info.n;
  const wrap = (k: number) => ((k % n) + n) % n;
  const cornerAt = new Map<number, Corner>();
  for (const c of corners) cornerAt.set(c.i, c);
  const cornerIdx = corners.map((c) => c.i);

  // 2. aim facets: the line the hand steers along
  const twoLevel = p.facetMin !== undefined && p.facetMax !== undefined;
  const fb = planStrokes(info, cornerIdx, rng, twoLevel ? (p.facetMin as number) : p.lenMin, twoLevel ? (p.facetMax as number) : p.lenMax, p.maxTurn, p.maxLen);
  const nf = fb.length - 1;
  const facetSet = new Set<number>();
  for (let j = 0; j < nf; j++) facetSet.add(wrap(fb[j]));

  // facet endpoint errors (normal offsets), AR(1), smaller at corners (people aim at corners)
  const eF = new Float64Array(nf + 1);
  {
    let prev = 0;
    const bias = p.endErrBiasPx ?? 0;
    for (let j = 0; j < nf; j++) {
      const isCorner = cornerAt.has(wrap(fb[j]));
      let e = p.endErrRho * prev + Math.sqrt(1 - p.endErrRho * p.endErrRho) * p.endErrPx * rng.gauss();
      prev = e;
      if (isCorner) e *= 0.45;
      e += bias;
      if (!isCorner && rng.chance(p.biteProb)) e = -pick(rng, p.biteDepthPx);
      eF[j] = e;
    }
    eF[nf] = eF[0];
  }
  // base path (one point per vertex, closed): chord bent towards the path + errors + bow
  const base: Vec2[] = new Array(n);
  for (let j = 0; j < nf; j++) {
    const ka = fb[j], kb = fb[j + 1];
    const sa = arcAt(info, ka), sb = arcAt(info, kb);
    const span = Math.max(1e-6, sb - sa);
    const A = P(info, ka), B = P(info, kb);
    const na = N(info, ka), nbv = N(info, kb);
    const Ea: Vec2 = [na[0] * eF[j], na[1] * eF[j]];
    const Eb: Vec2 = [nbv[0] * eF[j + 1], nbv[1] * eF[j + 1]];
    const ch = unit(B[0] - A[0], B[1] - A[1]);
    const nc: Vec2 = [ch[1], -ch[0]];
    const bow = p.bowPx * rng.gauss();
    const w = 1 - p.steer;
    for (let k = ka; k < kb; k++) {
      const t = (arcAt(info, k) - sa) / span;
      const Q = P(info, k);
      const Cx = A[0] + (B[0] - A[0]) * t, Cy = A[1] + (B[1] - A[1]) * t;
      const bw = bow * 4 * t * (1 - t);
      base[wrap(k)] = [
        Q[0] + (Cx - Q[0]) * w + Ea[0] + (Eb[0] - Ea[0]) * t + nc[0] * bw,
        Q[1] + (Cy - Q[1]) * w + Ea[1] + (Eb[1] - Ea[1]) * t + nc[1] * bw,
      ];
    }
  }

  // 3. blade snips. Clumsy cutters (long facets) restart where they re-aim; skilled ones steer
  //    within a snip, so snips run across facet kinks.
  let sbk: number[];
  if (!twoLevel) sbk = fb;
  else {
    const align = (p.facetMax as number) >= p.lenMin * 1.2;
    sbk = planStrokes(info, align ? Array.from(facetSet) : cornerIdx, rng, p.lenMin, p.lenMax, Infinity, p.maxLen);
  }
  const bounds: Boundary[] = sbk.map((k) => ({ k, corner: cornerAt.get(wrap(k)) ?? null, facet: facetSet.has(wrap(k)) }));
  const nb = bounds.length - 1; // number of snips (last boundary == first + n)

  // snip offsets: a step at the re-entry that the hand partly corrects during the snip
  const sOut = new Float64Array(nb + 1);
  const sIn = new Float64Array(nb + 1);
  const persist = p.stepPersist ?? 0;
  for (let j = 0; j < nb; j++) {
    let step = 0;
    if (!bounds[j].corner && rng.chance(p.stepProb)) step = p.stepPx * Math.abs(rng.gauss()) * (rng.chance(0.5) ? 1 : -1);
    sOut[j] = sIn[j] + step;
    sIn[j + 1] = sOut[j] * persist;
  }
  // close the loop: the last snip ends where the first began (no step there unless chosen above)
  sIn[nb] = sIn[0];

  const wob = p.wobblePx && p.wobblePx > 0 ? new LoopNoise(seed ^ 0x5bd1e995, info.L, p.wobbleWavelengthPx ?? 8 * p.spacingPx) : null;

  // 4. build the snips (raw = before the blade profile; used for directions at the junctions)
  const strokes: Vec2[][] = [];
  const raw: Vec2[][] = [];
  for (let j = 0; j < nb; j++) {
    const ka = bounds[j].k, kb = bounds[j + 1].k;
    const sa = arcAt(info, ka), sb = arcAt(info, kb);
    const span = Math.max(1e-6, sb - sa);
    const pts: Vec2[] = [];
    for (let k = ka; k <= kb; k++) {
      const s = arcAt(info, k);
      const t = (s - sa) / span;
      const b = base[wrap(k)];
      const nn = N(info, k);
      let off = sOut[j] + (sIn[j + 1] - sOut[j]) * t;
      if (wob) off += wob.at(s) * (p.wobblePx as number);
      pts.push([b[0] + nn[0] * off, b[1] + nn[1] * off]);
    }
    raw.push(pts);
    let poly = pts;
    if (p.profile) {
      const sp = p.profileSpacingPx ?? p.spacingPx;
      poly = resample(poly, sp, false);
      const len = polyLength(poly);
      // narrow paper (a letter's thin stroke): shallower teeth / scallops on this snip
      let ampK = 1;
      if (p.halfWidthAt && p.profileAmpPx && p.profileAmpPx > 0) {
        let hw = Infinity;
        for (const t of [0.25, 0.5, 0.75]) {
          const k = Math.round(ka + (kb - ka) * t);
          const q = P(info, k), nn = N(info, k);
          hw = Math.min(hw, p.halfWidthAt(q[0], q[1], nn[0], nn[1], p.profileAmpPx / 0.3 + p.spacingPx));
        }
        ampK = Math.max(0.4, Math.min(1, (0.3 * hw) / p.profileAmpPx));
      }
      const out: Vec2[] = [];
      let u = 0;
      for (let i = 0; i < poly.length; i++) {
        if (i > 0) u += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
        const a = poly[Math.max(0, i - 2)], b = poly[Math.min(poly.length - 1, i + 2)];
        const tn = unit(b[0] - a[0], b[1] - a[1]);
        const off = p.profile(j, u, len) * ampK;
        out.push([poly[i][0] + tn[1] * off, poly[i][1] - tn[0] * off]);
      }
      poly = out;
    }
    strokes.push(poly);
  }

  // 5. junctions: decorate the join between snip j-1 and snip j
  const extra: Vec2[][] = new Array(nb).fill(null).map(() => []); // inserted before snip j
  const dirLen = 6 * p.spacingPx;
  /**
   * Detail of size `len` (spike, hangnail, slit) at path vertex k, limited to ~0.4 of the local
   * stroke width: a kid's 2 mm overshoot spike is a detail on a tree but a horn on a 4 mm letter
   * stroke. (No rng draws here: the random sequence stays the same.)
   */
  const widthCap = (k: number, len: number): number => {
    if (!p.halfWidthAt || !(len > 0)) return len;
    const q = P(info, k), nn = N(info, k);
    const hw = p.halfWidthAt(q[0], q[1], nn[0], nn[1], len / 0.8 + p.spacingPx);
    return Math.min(len, 0.8 * hw);
  };
  for (let j = 0; j < nb; j++) {
    const jp = (j - 1 + nb) % nb;
    let a = strokes[jp], b = strokes[j];
    const la = polyLength(a), lb = polyLength(b);
    if (la < 1e-6 || lb < 1e-6) continue;
    // directions from the un-profiled snips (teeth / scallops would give random directions)
    const ra = raw[jp], rb = raw[j];
    const dIn = endDir(ra, Math.min(polyLength(ra) * 0.5, dirLen));
    const dOut = startDir(rb, Math.min(polyLength(rb) * 0.5, dirLen));
    const J = a[a.length - 1];
    const cross = dIn[0] * dOut[1] - dIn[1] * dOut[0];
    const c = bounds[j].corner;
    const nOut = N(info, bounds[j].k);
    const into: Vec2 = [-nOut[0], -nOut[1]];
    const maxTrim = Math.min(la, lb) * 0.4;
    if (c && p.undercut && rng.chance(p.undercut.prob)) {
      // the cuts stopped short of the corner; pulling the piece out tore the uncut bridge
      const g = pick(rng, p.undercut.lenPx);
      a = trimTail(a, Math.min(maxTrim, g * rng.range(0.4, 0.8)));
      b = trimHead(b, Math.min(maxTrim, g * rng.range(0.4, 0.8)));
      for (const q of tornBridge(a[a.length - 1], b[0], J, c.convex, p.undercut.fibrePx, rng)) extra[j].push(q);
    } else if (c && c.convex) {
      if (rng.chance(p.convex.chamferProb)) {
        const t = Math.min(maxTrim, pick(rng, p.convex.chamferPx));
        a = trimTail(a, t * rng.range(0.6, 1.4));
        b = trimHead(b, t * rng.range(0.6, 1.4));
      } else if (rng.chance(p.convex.spikeProb)) {
        // the second cut started past the corner: a sliver of paper sticks out along the first edge
        const h = widthCap(bounds[j].k, pick(rng, p.convex.spikePx));
        const apex: Vec2 = [J[0] + dIn[0] * h, J[1] + dIn[1] * h];
        const back = Math.min(maxTrim, h * rng.range(0.15, 0.35));
        b = trimHead(b, back);
        extra[j].push(apex);
      }
    } else if (c && !c.convex) {
      if (rng.chance(p.concave.filletProb)) {
        const t = Math.min(maxTrim, pick(rng, p.concave.filletPx));
        a = trimTail(a, t);
        b = trimHead(b, t * rng.range(0.7, 1.3));
      } else if (rng.chance(p.concave.notchProb)) {
        const d = pick(rng, p.concave.notchPx);
        const half = Math.min(maxTrim, d * rng.range(0.4, 0.8));
        a = trimTail(a, half);
        b = trimHead(b, half);
        extra[j].push([J[0] + into[0] * d, J[1] + into[1] * d]);
      }
      // overcuts continuing the edge lines into the paper
      if (rng.chance(p.concave.slitInProb)) slits.push(slitLine(J, dIn, widthCap(bounds[j].k, pick(rng, p.concave.slitLenPx)), p.slitWidthPx, rng));
      if (rng.chance(p.concave.slitOutProb)) slits.push(slitLine(b[0], [-dOut[0], -dOut[1]], widthCap(bounds[j].k, pick(rng, p.concave.slitLenPx)), p.slitWidthPx, rng));
    } else {
      // smooth junction (facet kink and/or blade restart)
      if (bounds[j].facet && cross < -0.07 && rng.chance(p.overshootProb)) {
        // the blade kept going straight into the paper where the hand turned (concave kink)
        slits.push(slitLine(J, dIn, widthCap(bounds[j].k, pick(rng, p.overshootLenPx)), p.slitWidthPx, rng));
      }
      if (p.hangnail && rng.chance(p.hangnail.prob)) {
        // The new snip started inside the old cut line and a little before its end: the strip in
        // between stays attached at its root and is bent outwards.
        const len = widthCap(bounds[j].k, pick(rng, p.hangnail.lenPx));
        const wdt = Math.min(len, pick(rng, p.hangnail.widthPx));
        const back = Math.min(maxTrim, len * rng.range(0.45, 0.85));
        a = trimTail(a, back);
        const B0 = a[a.length - 1];
        const ang = rng.range(0.08, 0.4);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        extra[j].push(
          [B0[0] + (dIn[0] * ca + nOut[0] * sa) * len, B0[1] + (dIn[1] * ca + nOut[1] * sa) * len],
          [B0[0] + into[0] * wdt, B0[1] + into[1] * wdt],
        );
        b = trimHead(b, Math.min(maxTrim, wdt * rng.range(0.5, 1.5)));
      } else if (p.restartNotch && rng.chance(p.restartNotch.prob)) {
        const d = pick(rng, p.restartNotch.depthPx);
        a = trimTail(a, Math.min(maxTrim, d * rng.range(0.3, 0.7)));
        b = trimHead(b, Math.min(maxTrim, d * rng.range(0.4, 0.9)));
        extra[j].push([J[0] + into[0] * d + dIn[0] * d * rng.range(-0.3, 0.3), J[1] + into[1] * d + dIn[1] * d * rng.range(-0.3, 0.3)]);
      } else if (rng.chance(p.jagProb)) {
        const h = pick(rng, p.jagHeightPx);
        const wdt = Math.min(maxTrim, h * rng.range(0.25, 0.6));
        b = trimHead(b, wdt);
        // burr leaning along the cut direction
        extra[j].push([J[0] + nOut[0] * h + dIn[0] * h * 0.35, J[1] + nOut[1] * h + dIn[1] * h * 0.35]);
      }
    }
    strokes[jp] = a;
    strokes[j] = b;
  }

  // 6. accidental slits into the piece (clumsy cutters snip into the subject now and then)
  if (p.accidental && p.accidental.perPx > 0 && !isHole) {
    const count = Math.floor(info.L * p.accidental.perPx + rng.float());
    for (let i = 0; i < count; i++) {
      const j = Math.floor(rng.float() * nb);
      const r = raw[j];
      if (r.length < 4) continue;
      const q = r[Math.floor(r.length * rng.range(0.25, 0.75))];
      const k = bounds[j].k + Math.floor((bounds[j + 1].k - bounds[j].k) * 0.5);
      const nn = N(info, k);
      const t: Vec2 = [-nn[1], nn[0]];
      const ang = rng.range(-0.45, 0.45);
      const d = unit(-nn[0] * Math.cos(ang) + t[0] * Math.sin(ang), -nn[1] * Math.cos(ang) + t[1] * Math.sin(ang));
      // start a hair outside the edge so the slit opens onto it
      const s0: Vec2 = [q[0] + nn[0] * 0.5 * p.spacingPx, q[1] + nn[1] * 0.5 * p.spacingPx];
      slits.push(slitLine(s0, d, widthCap(k, pick(rng, p.accidental.lenPx)), p.slitWidthPx * 1.2, rng));
    }
  }

  // 7. assemble
  const out: Vec2[] = [];
  for (let j = 0; j < nb; j++) {
    for (const q of extra[j]) out.push(q);
    for (const q of strokes[j]) out.push(q);
  }
  if (p.maxOutPx !== undefined && Number.isFinite(p.maxOutPx)) leash(out, info, Math.max(p.maxOutPx, p.spacingPx));
  let res = dedupe(out, 1e-4);
  if (res.length >= 4) res = removeSelfIntersections(res);
  // keep orientation of the source ring (outer +, hole -)
  const sa = signedArea(res);
  if (isHole ? sa > 0 : sa < 0) res.reverse();
  return { ring: res, slits };
}

/**
 * A short torn path from A to B across an uncut corner bridge (J = the corner). At a concave
 * corner the tear leaves part of the waste wedge on the piece (a fibrous nub towards J); at a
 * convex corner it runs across the tip (a ragged chamfer, sometimes keeping a bit of the tip).
 * Interior points only (A and B are the ends of the neighbouring cuts).
 */
function tornBridge(A: Vec2, B: Vec2, J: Vec2, convex: boolean, fibre: number, rng: Rng): Vec2[] {
  const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
  const t = convex ? rng.range(-0.15, 0.55) : rng.range(0.2, 0.85);
  const M: Vec2 = [mx + (J[0] - mx) * t, my + (J[1] - my) * t];
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]) + Math.hypot(M[0] - mx, M[1] - my);
  const steps = Math.max(3, Math.min(40, Math.ceil(len / Math.max(0.3, 1.6 * fibre))));
  const out: Vec2[] = [];
  const d = unit(B[0] - A[0], B[1] - A[1]);
  // outward normal of the chord (ring orientation: (t.y, -t.x) points away from the paper)
  const nx = d[1], ny = -d[0];
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    // quadratic Bezier A -> M -> B (M as the control point pulls the tear towards J)
    const w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
    const Cx = 2 * M[0] - 0.5 * (A[0] + B[0]), Cy = 2 * M[1] - 0.5 * (A[1] + B[1]);
    const x = w0 * A[0] + w1 * Cx + w2 * B[0], y = w0 * A[1] + w1 * Cy + w2 * B[1];
    // fibrous raggedness, calm at the cut ends; now and then a fibre sticks out
    const env = Math.sin(Math.PI * u);
    let j = rng.range(-1, 1) * fibre * env;
    if (rng.chance(0.15)) j += fibre * rng.range(1, 2.5) * env;
    out.push([x + nx * j, y + ny * j]);
  }
  return out;
}

/**
 * Pulls every point that lies more than maxOut outside the aimed path (away from the paper) back
 * to maxOut, measured along the normal of the nearest path vertex. Nearest vertices come from a
 * uniform grid (cell >= maxOut, so anything within maxOut is in the 3 x 3 neighbourhood); the rare
 * point further away is searched exhaustively.
 */
export function leash(pts: Vec2[], info: PathInfo, maxOut: number): number {
  const P0 = info.pts, n = info.n;
  if (n < 3 || !pts.length) return 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of P0) {
    if (q[0] < x0) x0 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[0] > x1) x1 = q[0];
    if (q[1] > y1) y1 = q[1];
  }
  const cell = Math.max(maxOut, 4 * info.spacing);
  const gw = Math.max(1, Math.ceil((x1 - x0) / cell) + 1), gh = Math.max(1, Math.ceil((y1 - y0) / cell) + 1);
  const head = new Int32Array(gw * gh).fill(-1);
  const next = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const cx = Math.floor((P0[i][0] - x0) / cell), cy = Math.floor((P0[i][1] - y0) / cell);
    const c = cy * gw + cx;
    next[i] = head[c];
    head[c] = i;
  }
  let moved = 0;
  for (const p of pts) {
    const cx = Math.floor((p[0] - x0) / cell), cy = Math.floor((p[1] - y0) / cell);
    let best = -1, bd = Infinity;
    for (let yy = cy - 1; yy <= cy + 1; yy++) {
      if (yy < 0 || yy >= gh) continue;
      for (let xx = cx - 1; xx <= cx + 1; xx++) {
        if (xx < 0 || xx >= gw) continue;
        for (let i = head[yy * gw + xx]; i >= 0; i = next[i]) {
          const dx = p[0] - P0[i][0], dy = p[1] - P0[i][1];
          const d = dx * dx + dy * dy;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      }
    }
    if (best >= 0 && bd <= maxOut * maxOut) continue;
    if (best < 0 || bd > cell * cell) {
      // far from the path: exhaustive search
      for (let i = 0; i < n; i++) {
        const dx = p[0] - P0[i][0], dy = p[1] - P0[i][1];
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    const q = P0[best], nn = info.nrm[best];
    const s = (p[0] - q[0]) * nn[0] + (p[1] - q[1]) * nn[1];
    if (s > maxOut) {
      p[0] -= nn[0] * (s - maxOut);
      p[1] -= nn[1] * (s - maxOut);
      moved++;
    }
  }
  return moved;
}

/** A slightly wavering short slit from p along dir. */
function slitLine(p: Vec2, dir: Vec2, len: number, width: number, rng: Rng): Slit {
  const bend = rng.range(-0.08, 0.08);
  const nx = dir[1], ny = -dir[0];
  const pts: Vec2[] = [];
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const off = bend * len * t * t;
    pts.push([p[0] + dir[0] * len * t + nx * off, p[1] + dir[1] * len * t + ny * off]);
  }
  return { points: pts, widthPx: width * rng.range(0.8, 1.2) };
}

export type { PathInfo };
