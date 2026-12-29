/**
 * Torn by hand. Reference: references/03-torn-edges (NOTES.md); scissors v2 design section 9 (torn).
 *
 * A tear is made in pulls: each pull runs fairly straight for 7-30 mm (kids short and chunky, a careful adult
 * ~2 cm "tear-and-pause" strokes), so the outline is a soft polygon whose kinks sit at the pull boundaries. Tearing
 * can't follow detail or make sharp corners: the intended line is smoothed first (a physical limit, x physics).
 *
 * The wander is split (design section 9):
 *  - the HAND part (x beyondHumanScale, 0 at God-like): pull endpoint errors, bows, a mean-reverting drift off the
 *    line (the old 2D region unevenness, now along the arc), a slow wander (x grain factor: tears along the grain
 *    wander about half as much), gross lurches (the piece's pool), tear-outs into the subject (1-2 / 200 mm, 2-6 mm
 *    deep), chunks missing, over-tears;
 *  - the PHYSICS part (x beyondPhysicsScale): the fibrous self-affine roughness (H ~ .68) and fibre teeth, grain
 *    deflection. At God-like its long wavelengths go (a perfect tear is straight where the line is), the fibrous edge
 *    and the white core (meta) stay.
 * Every amplitude is clamped to a fraction of the LOCAL width of the paper (inside distance field, cut/width.ts):
 * a 2 mm torn strip of a letter keeps being a strip. The renderer gets hints in meta: white core band width, fibre
 * length, seed.
 *
 * A tear is TWO lines (tornLine.ts): `rings` is the outline, `front` (same order) is where the printed front skin ends. The
 * pale core shows between them; the shader draws it from the second line instead of guessing a width.
 */
import { asResearch } from '../model/skill';
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, removeSelfIntersections, resample, signedArea, smoothRingVar, type Ring } from '../geometry/polygon';
import { LoopFbm, LoopNoise } from '../geometry/noise';
import { coreGap, fibreSkips, outOfCourse, raggedness, TEAR_BAND, tornBandRule } from './tornLine';
import { hashSeed, mulberry32 } from '../util/random';
import { analyzeRaw, arcAt, planStrokes } from './path';
import { GRAIN_PULL_MAX_MM, getPaperGrain } from '../model/grain';
import { grainFactor, lerp, type ToolContext } from './context';
import { insideField, ringHalfWidths } from './width';
import { inradius } from './region';
import { grainAlong, grossAmplitudeScale, grossHalfBandMm, TOOL_FACTOR, roughFactor, wanderGain, type Level7 } from './scale';
import { ArcDrift, bumpProfile, grossPool, legacyWander, LATERAL_CAP_FRAC, nearestVertex, row, softCap, toolSkill } from './toolRegion';

/** Fractions of the local paper width the tear may use (each side). */
const W_SMOOTH = 0.25;
const W_CHORD = 0.2;
const W_ERR = 0.12;
const W_BOW = 0.08;
const W_ROUGH = 0.08;
const W_RIP = 0.05;
const W_TEETH = 0.05;
const W_BITE = 0.18;
const W_OVER = 0.35;
/** Paper wider than this (mm) puts no limit on the pale band. */
const BAND_PROBE_MM = 16;
/** A spur whose print is lost along more than this (mm of outline, out and back) gets a narrower band. */
const SPUR_MM = 7;

/**
 * Torn tables by level (LEVELS 0 .. .75). Hand rows J / M (x human), physical rows P (x physics).
 * 22 Dec, owner ("yes, about twice as much"): the hand rows err, bow, drift and wander make the line stray 2 x as far (measured, after the width limits) at Weekend crafter
 * and Master (old: err .45 / .16, bow .3 / .1, drift .5 / .16, wander 1 / .32); the levels below keep theirs (.375 lies between).
 * 22 Dec, owner ("a little less for Master"): Master strays about a third of a mm from the line on average (.625 lies between).
 */
export const TORN = {
  pullMinMm: [7, 8.5, 10, 12, 13, 14, 15] as Level7, // F
  pullMaxMm: [15, 17, 19, 22, 25, 27, 28] as Level7, // F
  pullTurn: [0.95, 0.85, 0.75, 0.65, 0.57, 0.52, 0.5] as Level7, // F
  follow: [0.15, 0.3, 0.45, 0.6, 0.7, 0.76, 0.8] as Level7, // Q
  errMm: [3, 2.6, 2.3, 1.9, 1.5, 0.5, 0.16] as Level7, // J
  bowMm: [1.8, 1.3, 0.9, 0.85, 0.8, 0.29, 0.1] as Level7, // J
  driftMm: [5, 4.2, 3.7, 2.7, 1.7, 0.55, 0.17] as Level7, // J (x size scale)
  driftEllMm: [20, 22, 25, 28, 30, 30, 30] as Level7, // F
  wanderMm: [6, 5.2, 4.7, 4, 3.2, 1.05, 0.33] as Level7, // J (fbm amplitude, RMS ~ half)
  kinkSoftMm: [0.35, 0.6, 0.9, 1.2, 1.4, 1.5, 1.6] as Level7, // Q-like (x 1.6 at God-like)
  smoothMm: [3.2, 2.9, 2.6, 2.1, 1.6, 1.4, 1.3] as Level7, // P (a tear can't make a sharp corner)
  roughMm: [1, 0.85, 0.7, 0.5, 0.4, 0.33, 0.28] as Level7, // P (fibrous roughness)
  roughWlMm: [5, 5.5, 6, 6.5, 6.8, 7, 7] as Level7, // longest roughness wavelength (God-like: 1.5 mm)
  ripMm: [0.9, 0.75, 0.6, 0.45, 0.35, 0.27, 0.2] as Level7, // J
  tearOutPer100: [1.2, 1, 0.8, 0.35, 0.1, 0, 0] as Level7, // M
  tearOutDepthMm: [6, 5.4, 4.8, 3.6, 2.4, 1.8, 1.8] as Level7, // J (max; min = 1/3)
  chunkPer100: [0.5, 0.4, 0.3, 0.12, 0.04, 0, 0] as Level7, // M
  overTear: [0.35, 0.3, 0.24, 0.12, 0.04, 0, 0] as Level7, // M (per pull boundary)
  core: TEAR_BAND.core, // F (white core width factor; cut/tornLine.ts, with the rest of the band's rule)
  wide: TEAR_BAND.wide, // F (an open band is this many times wider)
  skipMm: 0.11, // x physics (mean sideways skip of the fine edge when a clump of fibres comes out; the same for every hand)
};

/**
 * A skilled tearer does not pull straighter, they change the method: a straight run is folded first and torn along the crease.
 * From CREASE_FROM to CREASE_FULL on the ladder the hand rows on straight runs of at least CREASE_RUN_MM go down to CREASE_KEEP.
 */
const CREASE_FROM = 0.55, CREASE_FULL = 0.7, CREASE_KEEP = 0.25;
const CREASE_RUN_MM = 25;

/** 0..1 per sample of a closed ring (samples `ds` mm apart): 1 inside a straight run long enough to fold along. */
export function straightRuns(info: { tan: readonly Vec2[]; pts: readonly Vec2[] }, ds: number, pxPerMm: number): Float64Array {
  const n = info.pts.length;
  const out = new Float64Array(n);
  const h = Math.max(1, Math.round(4 / ds));
  const min = Math.round(CREASE_RUN_MM / ds);
  if (n < 2 * h + 2) return out;
  const ok = new Uint8Array(n);
  let start = -1;
  for (let i = 0; i < n; i++) {
    const p = info.tan[(i - h + n) % n], q = info.tan[(i + h) % n];
    ok[i] = p[0] * q[0] + p[1] * q[1] > 0.9945 ? 1 : 0; // under 6 degrees over 8 mm
    if (!ok[i]) start = i;
  }
  if (start < 0) return out; // (no corner anywhere: a big circle is not straight)
  for (let k = 1; k <= n; ) {
    let e = k;
    while (e <= n && ok[(start + e) % n]) e++;
    if (e - k >= min) {
      // the whole run must lie on one line, within 1.2 mm
      const A = info.pts[(start + k) % n], B = info.pts[(start + e - 1) % n];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      let dev = 0;
      for (let j = k; j < e; j++) {
        const p = info.pts[(start + j) % n];
        dev = Math.max(dev, Math.abs((p[0] - A[0]) * (B[1] - A[1]) - (p[1] - A[1]) * (B[0] - A[0])) / L);
      }
      // (fades in over 4 mm from its ends)
      if (dev < 1.2 * pxPerMm) for (let j = k; j < e; j++) out[(start + j) % n] = smooth01((Math.min(j - k, e - 1 - j) * ds) / 4);
    }
    k = e + 1;
  }
  return out;
}

const smooth01 = (x: number): number => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

/** `v`, never more than `cap`: from 0.6 x cap on it bends towards it, so a strip pressed against a limit keeps its shape. */
const softMax = (v: number, cap: number): number => (v < 0.6 * cap ? v : cap * (1 - 0.4 * Math.exp(-(v / cap - 0.6) / 0.4)));

/** How ragged a grown-up's tear is where it parts evenly and where it tugs (1 = the old tear, everywhere), and how long the stretches are (mm). */
const CALM = 0.2, RAGGED = 1.1, TUG_MM = 11;
/** Share of the single fibres' teeth that is there everywhere: without them an even stretch looks cut. */
const TEETH_KEEP = 0.45;

export function tornCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const k = toolSkill(ctx);
  const { h, ps } = k;
  const rf = roughFactor(ctx.rough);
  const paper = ctx.paper;
  const fibre = Math.max(0.3, paper.tearFiberMm);
  const rng = ctx.rng;
  const front: Ring[] = [];
  const thin: number[] = [];
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [], front, thin };
  const field = insideField(rings, mm);
  // newsprint is strongly anisotropic (references/03: x0.4 along the grain), others from the paper's anisotropy
  const along = paper.id === 'newspaper' ? 0.4 : ctx.anisotropy !== undefined ? Math.max(0.4, grainAlong(ctx.anisotropy)) : 0.55;
  const J = (v: Level7) => row(k, 'J', v) * rf;
  const M = (v: Level7) => row(k, 'M', v) * rf;
  const F = (v: Level7) => row(k, 'F', v);
  // the band: its mean width (a 2 mm strip can't show a 1.5 mm white band on both sides) and the side of the piece where the
  // front skin is pulled back
  // (a sheet that shows its own dye and no print has no white core: only a slightly paler, narrow fibrous rim here and there)
  const pm = ctx.look.paper.printMode === 'auto' ? paper.defaultPrint : ctx.look.paper.printMode;
  const dyed = pm === 'none' || pm === 'posterize' || pm === 'silhouette';
  // owner, 22 Dec: wider (a dyed sheet had hardly a rim at all, so more there)
  const { coreMm, wide } = tornBandRule(paper, k.s, dyed, ctx.featureMm);
  const side = 2 * Math.PI * mulberry32(hashSeed(ctx.seed, 'torn-side'))();
  const skipMm = TORN.skipMm * ps * (0.65 + 0.35 * fibre) * Math.min(1.5, rf / roughFactor(0.2)); // (1 at the default Roughness)
  const size = ctx.sizeMm ?? 100;
  const sizeScale = Math.min(1, Math.max(0.25, grossAmplitudeScale(size)));
  const ev = (kind: string, q: Vec2, spanMm?: number) => {
    if (!ctx.debug) return;
    const e: { kind: string; x: number; y: number; spanMm?: number } = { kind, x: q[0], y: q[1] };
    if (spanMm !== undefined) e.spanMm = spanMm;
    ctx.debug.events.push(e);
  };
  // the piece's gross pool (lurches), on the region rings
  const gross = grossPool(rings, mm, hashSeed(ctx.seed, 'torn-gross'), k, grossHalfBandMm('torn', k.r), size, TOOL_FACTOR.torn.kGross);
  // the legacy region bias (a bigger piece when cutting with a margin), x human
  const lw = legacyWander('torn', k.r, ctx.rough, ctx.marginMm, ctx.featureMm ?? Infinity);
  lw.unevenMm *= wanderGain(ctx.rough); // SKL-70
  const biasMm = lw.unevenBias * lw.unevenMm * h;
  rings.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const seed = hashSeed(ctx.seed, 'torn', ri);
    // 1. smooth (rounded corners), at a coarse spacing for speed
    const coarse = Math.max(1, 0.25 * mm);
    let r = resample(ring, coarse);
    if (r.length < 8) return;
    // (less smoothing when tearing right on the line, e.g. lettering, so glyphs stay readable)
    const onLine = Math.min(1, 0.4 + Math.max(0, ctx.marginMm) / 4);
    const sigBase = row(k, 'P', TORN.smoothMm) * onLine * mm;
    // amplitudes before the width clamps (px)
    const errAmp = J(TORN.errMm) * onLine * mm;
    const wanderAmp = J(TORN.wanderMm) * onLine * mm;
    const driftAmp = J(TORN.driftMm) * onLine * sizeScale * mm;
    const roughWl0 = atLevelS(k.s, TORN.roughWlMm);
    const roughWl = (1.5 + (roughWl0 - 1.5) * h) * mm;
    // shorter longest wavelength at God-like: drop the coarse octaves, keep the fine ones (fbm amplitude ~ wl^hurst)
    const roughAmp = row(k, 'P', TORN.roughMm) * rf * (0.65 + 0.35 * fibre) * (0.5 + 0.5 * onLine) * Math.pow(roughWl / mm / roughWl0, 0.68) * mm;
    const ripAmp = J(TORN.ripMm) * mm;
    const biteMax = J(TORN.tearOutDepthMm) * onLine * mm;
    // widths above this never limit anything: don't measure further
    const probe = 0.5 * Math.max(sigBase / W_SMOOTH, (wanderAmp + driftAmp) / LATERAL_CAP_FRAC, roughAmp / W_ROUGH, errAmp / W_ERR, biteMax / W_BITE, 4 * mm);
    // a hole (letter counter) is also limited by its own size
    const holeW = isHole ? 2 * inradius(ring) : Infinity;
    const widths = (pts: Vec2[], nrm: Vec2[], spacing: number, stride: number, fromOutside = false, upTo = probe): Float64Array => {
      const hw = field ? ringHalfWidths(field, pts, nrm, spacing, upTo, { stride, minWinPx: 1.2 * mm, fromOutside }) : new Float64Array(pts.length).fill(upTo);
      for (let i = 0; i < hw.length; i++) hw[i] = Math.min(2 * hw[i], holeW);
      return hw;
    };
    const info0 = analyzeRaw(r, coarse);
    const W0 = widths(r, info0.nrm, coarse, 2);
    const sig = new Float64Array(r.length);
    for (let i = 0; i < r.length; i++) sig[i] = Math.min(sigBase, W_SMOOTH * W0[i]);
    r = smoothRingVar(r, sig, coarse);
    if (r.length < 8) return;

    // 2. pulls: chords bent towards the line, with endpoint errors -> soft polygon
    const pi = analyzeRaw(r, coarse);
    // (skilled hands crease a straight run first: what is left of the hand's error there, per sample)
    const crease = (1 - CREASE_KEEP) * smooth01((k.s - CREASE_FROM) / (CREASE_FULL - CREASE_FROM));
    const straight = crease > 0 ? straightRuns(pi, coarse / mm, mm) : null;
    const handAt = (kk: number) => (straight ? 1 - crease * straight[kk] : 1);
    const baseS: number[] = [], baseHand: number[] = [];
    const bounds = planStrokes(pi, [], rng, F(TORN.pullMinMm) * onLine * mm, F(TORN.pullMaxMm) * onLine * mm, F(TORN.pullTurn));
    const m = bounds.length - 1;
    const follow = 1 - (1 - row(k, 'Q', TORN.follow, 1)) * onLine;
    const E = new Float64Array(m + 1);
    let e = 0;
    for (let j = 0; j < m; j++) {
      e = 0.45 * e + rng.gauss() * errAmp;
      E[j] = e;
    }
    E[m] = E[0];
    const n0 = pi.n;
    const base: Vec2[] = [];
    const kinks: number[] = []; // arc length (in base) of the pull boundaries
    let acc = 0;
    let prev: Vec2 | null = null;
    const clampAbs = (v: number, lim: number) => (v > lim ? lim : v < -lim ? -lim : v);
    const bowAmp = J(TORN.bowMm) * mm;
    for (let j = 0; j < m; j++) {
      const a = bounds[j], b = bounds[j + 1];
      const Pa = pi.pts[a % n0], Pb = pi.pts[b % n0];
      const Na = pi.nrm[a % n0], Nb = pi.nrm[b % n0];
      const Ea = clampAbs(E[j], W_ERR * W0[a % n0]), Eb = clampAbs(E[j + 1], W_ERR * W0[b % n0]);
      const A: Vec2 = [Pa[0] + Na[0] * Ea, Pa[1] + Na[1] * Ea];
      const B: Vec2 = [Pb[0] + Nb[0] * Eb, Pb[1] + Nb[1] * Eb];
      const sa = arcAt(pi, a), sb = arcAt(pi, b);
      const span = sb - sa || 1;
      // each pull also bows a little (the hand pulls in an arc)
      const bow = rng.gauss() * bowAmp;
      kinks.push(acc);
      for (let i = a; i < b; i++) {
        const u = (arcAt(pi, i) - sa) / span;
        const kk = i % n0;
        const Q = pi.pts[kk], Nq = pi.nrm[kk];
        const w = W0[kk];
        const hd = handAt(kk);
        const ee = clampAbs((E[j] + (E[j + 1] - E[j]) * u) * hd, W_ERR * w);
        const qx = Q[0] + Nq[0] * ee, qy = Q[1] + Nq[1] * ee;
        const cx = A[0] + (B[0] - A[0]) * u, cy = A[1] + (B[1] - A[1]) * u;
        // the pull's chord may not cut across a narrow part (a strip end, a thin arm)
        let dx = (1 - follow) * (cx - qx), dy = (1 - follow) * (cy - qy);
        const dl = Math.hypot(dx, dy), lim = W_CHORD * w;
        if (dl > lim) {
          dx *= lim / dl;
          dy *= lim / dl;
        }
        const bw = clampAbs(bow * hd * 4 * u * (1 - u), W_BOW * w);
        const p: Vec2 = [qx + dx + Nq[0] * bw, qy + dy + Nq[1] * bw];
        if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        base.push(p);
        baseS.push(acc);
        baseHand.push(hd);
        prev = p;
      }
    }
    let br = removeSelfIntersections(base);
    if (br.length < 8) return;
    // skilled tearers' kinks are soft; kids' are abrupt
    {
      const bi = analyzeRaw(br, coarse);
      const Wb = widths(br, bi.nrm, coarse, 4);
      const s2 = new Float64Array(br.length);
      const sk2 = (1.6 - (1.6 - atLevelS(k.s, TORN.kinkSoftMm)) * h) * mm;
      for (let i = 0; i < br.length; i++) s2[i] = Math.min(sk2, W_SMOOTH * Wb[i]);
      br = smoothRingVar(br, s2, coarse);
    }

    // 3. fine resample for the roughness
    const fine = Math.max(0.45, 0.04 * mm);
    const fr = resample(br, fine);
    const info = analyzeRaw(fr, fine);
    const L = info.L;
    const Wf = widths(fr, info.nrm, fine, Math.max(1, Math.round((0.3 * mm) / fine)));
    // the fine detail and the core band take the width of the paper even where the hand wandered outside the drawn line (Wf is ~0
    // there, which left those stretches as smooth as a scissor cut); the hand's own wander keeps its old limit
    // (the band asks for the width up to BAND_PROBE_MM: a stroke of a letter must not pass for a big sheet)
    const probeD = Math.max(probe, (BAND_PROBE_MM / 2) * mm);
    const Wd = widths(fr, info.nrm, fine, Math.max(1, Math.round((0.3 * mm) / fine)), true, probeD);
    const wander = new LoopFbm(seed, L, { wavelength: 52 * mm, minWavelength: 8 * mm, hurst: 0.85 });
    const drift = driftAmp > 0 ? new ArcDrift(hashSeed(seed, 'drift'), L, driftAmp, F(TORN.driftEllMm) * mm, Math.max(fine, (F(TORN.driftEllMm) * mm) / 4)) : null;
    const rough = new LoopFbm(seed ^ 0x2545f491, L, { wavelength: roughWl, minWavelength: 0.09 * mm, hurst: 0.68 });
    const skips = fibreSkips(hashSeed(seed, 'skips'), info.n, fine / mm, skipMm * (0.25 + 0.75 * h), true); // (God-like: hardly any)
    // occasional bigger "rips" where the tear jumped (steps of 0.5-2 mm over a short distance)
    const rip = new LoopNoise(seed ^ 0x1b873593, L, (9 + 9 * Math.min(1, k.s / 0.75)) * mm);
    // the sheet parts evenly for a while, then tugs: long smooth runs with small teeth between ragged ones (grown-up hands; a child's tear is
    // ragged all along)
    const tug = new LoopNoise(seed ^ 0x3c6ef372, L, TUG_MM * mm), grown = smooth01((k.s - 0.25) / 0.25);
    const calmAt = (s: number) => 1 - grown * (1 - (CALM + (RAGGED - CALM) * smooth01(0.5 + 1.1 * tug.at(s))));
    const disp = new Float64Array(info.n);
    const toBase = acc / info.L;
    let bk = 0;
    // Grain (PAP-38): how strongly this hand and paper feel it, 0..1 (0 = off, grainless paper or God-like)
    // (a careful tearer pulls slowly and short, so the fibres take less of the line)
    const grain = ctx.grainPullMm && ctx.grainAngle !== undefined ? Math.min(1, ctx.grainPullMm / GRAIN_PULL_MAX_MM) * (1 - 0.45 * Math.min(1, k.s / 0.75)) : 0;
    const gx = Math.cos(ctx.grainAngle ?? 0), gy = Math.sin(ctx.grainAngle ?? 0);
    const tearRatio = getPaperGrain(paper.id).tearRatio;
    const raggedAt = (i: number) => (grain > 0 ? raggedness(Math.abs(info.tan[i][0] * gy - info.tan[i][1] * gx), tearRatio) : 1);
    // how much the tear turns within 5 mm at a sample, + on a bulge (tornLine.ts)
    const turnN = Math.min(info.n >> 2, Math.max(1, Math.round((2.5 * mm) / fine)));
    const turnAt = (i: number) => {
      const a = info.nrm[(i - turnN + info.n) % info.n], b = info.nrm[(i + turnN) % info.n], t = info.tan[i];
      return (b[0] - a[0]) * t[0] + (b[1] - a[1]) * t[1];
    };
    // gross lurches of this ring (anchored to region points)
    const gHere = gross.filter((g) => g.ring === ri);
    const gk = gHere.map((g) => ({ g, s0: info.s[nearestVertex(info.pts, g.x, g.y)] }));
    for (const { g, s0 } of gk) ev('gross', info.pts[Math.min(info.n - 1, Math.round(s0 / fine))] ?? info.pts[0], g.lenMm);
    for (let i = 0; i < info.n; i++) {
      const s = info.s[i];
      const w = Wf[i], wd = Wd[i];
      // tears along the grain are straighter
      const t = info.tan[i];
      const gf = grainFactor(Math.atan2(t[1], t[0]), ctx.grainAngle, along);
      while (bk + 1 < baseS.length && baseS[bk + 1] <= s * toBase) bk++;
      const hd = straight ? baseHand[bk] : 1;
      const ripv = Math.tanh(rip.at(s) * 4) * Math.min(ripAmp * hd, W_RIP * w); // smooth-ish steps
      // hand: drift + wander + gross + bias, softly capped by the local width (small work)
      let handv = biasMm * mm + (wander.at(s) * wanderAmp + (drift ? drift.at(s) : 0)) * gf * hd;
      for (const { g, s0 } of gk) {
        let d = s - s0;
        if (d > L / 2) d -= L;
        else if (d < -L / 2) d += L;
        if (Math.abs(d) < (g.lenMm * mm) / 2) handv += (g.kind === 'in' ? -1 : 1) * g.ampMm * mm * (g.kind === 'lurch' ? 1 - Math.abs(d) / ((g.lenMm * mm) / 2) : bumpProfile(d, g.lenMm * mm));
      }
      // Grain: a tear running across the fibres is ragged, along them clean.
      const ragged = raggedAt(i);
      disp[i] = softCap(handv, LATERAL_CAP_FRAC * w) + calmAt(s) * rough.at(s) * Math.min(roughAmp * (0.75 + 0.25 * gf) * ragged, W_ROUGH * wd) + ripv + (TEETH_KEEP + (1 - TEETH_KEEP) * calmAt(s)) * skips[i] * mm * Math.min(ragged, (W_TEETH * wd) / (2.5 * Math.max(1e-6, skipMm * mm)));
    }
    // tear-outs (thumb-pinch bites into the paper, often into the subject) and chunks missing, never through a
    // narrow part
    const brng = mulberry32(hashSeed(seed, 'bites'));
    const bite = (perMm: number, hwRange: [number, number], depthRange: [number, number], kind: string) => {
      const count = Math.floor((L / mm) * perMm + brng());
      for (let c = 0; c < count; c++) {
        const s0 = brng() * L;
        const i0 = Math.floor(s0 / fine) % info.n;
        const w = Wf[i0];
        const hw = Math.min((hwRange[0] + brng() * (hwRange[1] - hwRange[0])) * mm, 1.2 * w);
        const depth = Math.min((depthRange[0] + brng() * (depthRange[1] - depthRange[0])) * onLine * mm, W_BITE * w);
        if (depth < 0.15 * mm) continue;
        const span = Math.ceil(hw / fine);
        for (let di = -span; di <= span; di++) {
          const x = Math.abs(di * fine) / hw;
          if (x >= 1) continue;
          const i = (((i0 + di) % info.n) + info.n) % info.n;
          disp[i] -= depth * Math.pow(1 - x, kind === 'chunk' ? 0.6 : 1.6);
        }
        ev(kind, info.pts[i0]);
      }
    };
    const dMax = biteMax / mm;
    if (M(TORN.tearOutPer100) > 0) bite(M(TORN.tearOutPer100) / 100, [1.5, 4], [dMax / 3, dMax], 'tearout');
    if (M(TORN.chunkPer100) > 0) bite(M(TORN.chunkPer100) / 100, [3, 7.5], [dMax / 4, dMax * 0.6], 'chunk');
    // the second line: how far behind the outline the printed skin ends, and the tongues of core that stick out
    const ratio = info.L / Math.max(1, acc);
    const xs = new Float64Array(info.n), ys = new Float64Array(info.n);
    for (let i = 0; i < info.n; i++) (xs[i] = info.pts[i][0] + info.nrm[i][0] * disp[i]), (ys[i] = info.pts[i][1] + info.nrm[i][1] * disp[i]);
    const bump = outOfCourse(xs, ys, (i) => info.nrm[i], fine / mm, true);
    const { gap, tongue, back, swapMm } = coreGap({
      seed: hashSeed(seed, 'core'),
      n: info.n,
      ds: fine / mm,
      coreMm,
      wide,
      ...(grain > 0 ? { across: (i: number) => Math.abs(info.tan[i][0] * gy - info.tan[i][1] * gx) } : {}),
      turn: turnAt,
      skipMm,
      bump: (i) => bump(i) / mm,
      pulls: kinks.map((kb) => Math.min(info.n - 1, Math.max(0, Math.round((kb * ratio) / fine)))),
      normal: (i) => info.nrm[i],
      side,
      dyed,
      // (measured only up to 2 x probeD: from there on the width limits nothing)
      widthMm: (i) => Wd[i] / mm + 20 * smooth01((Wd[i] / (2 * probeD) - 0.75) / 0.25),
      ragged: raggedAt,
    });
    const pts: Vec2[] = new Array(info.n);
    const inner: Vec2[] = new Array(info.n);
    // (a small child's strip just touches the picture here and there; from Weekend crafter on it stops before it)
    const keepMm = lerp(-0.3, 0.2, Math.min(1, k.s / 0.5));
    for (let i = 0; i < info.n; i++) {
      const q = info.pts[i], nn = info.nrm[i];
      const d = disp[i] + tongue[i] * mm;
      if (ctx.outsidePicture) gap[i] = softMax(gap[i], Math.max(0.05, ctx.outsidePicture(q[0] + nn[0] * d, q[1] + nn[1] * d) / mm - keepMm));
      const e2 = d - gap[i] * mm;
      pts[i] = [q[0] + nn[0] * d, q[1] + nn[1] * d];
      inner[i] = [q[0] + nn[0] * e2, q[1] + nn[1] * e2];
    }
    let res = removeSelfIntersections(pts);
    if (res.length < 3 || area(res) < Math.min(4 * mm * mm, 0.2 * area(ring))) return;
    const sa = signedArea(res);
    if (isHole ? sa > 0 : sa < 0) res = res.reverse();
    out.rings.push(res);
    let skin = removeSelfIntersections(inner);
    // a spur the hand made is narrower than the paper the band was measured on: its print would be gone altogether, millimetres of
    // bare core. The band is made to fit there (lostRuns: nothing to do for nearly every piece)
    for (let pass = 0; pass < 2; pass++) {
      const runs = lostRuns(inner, skin, Math.round((SPUR_MM * mm) / fine));
      if (!runs.length) break;
      const ramp = Math.max(1, Math.round((2 * mm) / fine));
      for (const [a, len] of runs)
        for (let j = -ramp; j < len + ramp; j++) {
          const i = (a + j + 2 * info.n) % info.n, q = info.pts[i], nn = info.nrm[i];
          gap[i] *= 1 - 0.7 * smooth01(Math.min(j + ramp, len + ramp - j) / ramp);
          const e2 = disp[i] + (tongue[i] - gap[i]) * mm;
          inner[i] = [q[0] + nn[0] * e2, q[1] + nn[1] * e2];
        }
      skin = removeSelfIntersections(inner);
    }
    if (skin.length < 3 || area(skin) < 0.3 * area(res)) skin = res;
    else if (Math.sign(signedArea(skin)) !== Math.sign(signedArea(res))) skin = skin.reverse();
    front.push(skin);
    // where the back skin is the missing one: discs that cover the strip between the two lines (and the fibres beyond it)
    let last = -1e9;
    for (let i = 0; i < info.n; i++) {
      // (wide, because the front line may run further back than `gap` where it was untangled; never past a swap)
      const r = Math.min(gap[i] / 2 + 2, 0.15 + swapMm[i]) * mm;
      if (!back[i] || (i - last) * fine < Math.max(0.12 * mm, 0.12 * r)) continue;
      last = i;
      thin.push((pts[i][0] + inner[i][0]) / 2, (pts[i][1] + inner[i][1]) / 2, r);
    }

    // over-tears: short slits running into the paper at some pull boundaries (clumsy tearers)
    const pOver = Math.min(1, M(TORN.overTear));
    if (pOver > 0 && !isHole) {
      const c = 1 - Math.min(1, k.s / 0.75);
      for (const kb of kinks) {
        if (brng() >= pOver) continue;
        const i = Math.min(info.n - 1, Math.max(0, Math.round((kb * ratio) / fine)));
        const p = pts[i], nn = info.nrm[i], t = info.tan[i];
        const len = Math.min((1.5 + brng() * 4) * mm * (0.6 + 0.6 * c) * onLine, W_OVER * Wf[i]);
        const ang = (brng() - 0.5) * 1.1;
        if (len < 0.5 * mm) continue;
        const ca = Math.cos(ang), sa2 = Math.sin(ang);
        // inward direction rotated by +-30 deg
        const dx = -nn[0] * ca + t[0] * sa2, dy = -nn[1] * ca + t[1] * sa2;
        const bend = (brng() - 0.5) * 0.4;
        const pts2: Vec2[] = [];
        for (let q = 0; q <= 4; q++) {
          const u = q / 4;
          const off = bend * len * u * u;
          pts2.push([p[0] + nn[0] * 0.3 * mm + dx * u * len + t[0] * off, p[1] + nn[1] * 0.3 * mm + dy * u * len + t[1] * off]);
        }
        out.slits.push({ points: pts2, widthPx: Math.max(0.6, 0.09 * mm) });
        ev('overtear', p);
      }
    }
  });
  out.meta = {
    coreWidthMm: coreMm,
    fiberMm: paper.tearFiberMm,
    tearSeed: ctx.seed % 65536,
    edgeRoughMm: row(k, 'P', TORN.roughMm) * rf,
  };
  return out;
}

/** Stretches [start, length] of the closed line `all` longer than `min` samples of which `kept` (the same line, untangled) has nothing. */
function lostRuns(all: readonly Vec2[], kept: readonly Vec2[], min: number): [number, number][] {
  const n = all.length, runs: [number, number][] = [];
  if (n - kept.length < min) return runs;
  const has = new Set(kept.map((p) => p[0])), first = all.findIndex((p) => has.has(p[0])); // (copies: same numbers, not the same objects)
  if (first < 0) return runs;
  let len = 0;
  for (let k = 1; k <= n; k++) {
    if (!has.has(all[(first + k) % n][0])) len++;
    else {
      if (len >= min && len < n / 2) runs.push([(first + k - len) % n, len]);
      len = 0;
    }
  }
  return runs;
}

/** Level table value (no human / physics factor). */
function atLevelS(s: number, v: Level7): number {
  return row({ s, r: asResearch(0), h: 1, ps: 1 }, 'F', v);
}
