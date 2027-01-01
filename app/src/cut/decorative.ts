/**
 * Pinking shears and decorative (deckle / scallop) craft scissors. Reference: references/01-scissors-cuts
 * (pinking__*); scissors v2 design section 9 (pinking / deckle).
 *
 * The pattern is a property of the BLADE: within one closure the teeth are regular along the cut; at every new
 * closure the crafter lines the blade up with the teeth already cut. The pattern therefore CONTINUES across a
 * restart (phase[j] = phase[j-1] + len[j-1] / period) plus a restart error: .3-.5 of a period at the low end (a
 * doubled or half tooth), <= .1 at Master paper artist, <= .05 x physics at God-like. Big blades can't steer, so the
 * base path is smooth and long-faceted; the envelope of the tooth tips wanders on a mean-reverting drift (+-2-4 mm
 * at the low end), blunt kid blades chew or skip teeth (5-15 %), the hand's gross wanders come from the piece's
 * pool. God-like: regular period, aligned restarts, an even envelope, no chewed teeth.
 * From drawV 10 (below God-like) each snip is straight and the hand shows where the snips join: snipJoins.ts; from drawV 11 the blades are
 * set in again in the last tooth: seatedJoins.ts.
 */
import type { Ring } from '../geometry/polygon';
import { hashSeed, Rng } from '../util/random';
import { strokeCut, type StrokeCutResult, type StrokeHand, type StrokeParams } from './strokes';
import type { ToolContext } from './context';
import { handJoins } from './snipJoins';
import { grossAmplitudeScale, grossHalfBandMm, hashU01, TOOL_FACTOR, roughFactor, type Level7 } from './scale';
import { EVENT_CAP_FRAC, grossPool, LATERAL_CAP_FRAC, row, toolSkill, type ToolSkill } from './toolRegion';

/** (moved to toolRegion.ts so region parameters need no tool module; re-exported here) */
export { BLADE_FLOOR, bladeScale } from './toolRegion';
import { bladeScale } from './toolRegion';

const D2R = Math.PI / 180;

/** Pinking / deckle tables by level (LEVELS 0 .. .75). */
export const DECO = {
  lenMinMm: [18, 20, 23, 27, 30, 33, 35] as Level7, // F
  lenMaxMm: [40, 44, 50, 56, 62, 67, 70] as Level7, // F
  maxTurnDeg: [38, 35, 31, 28, 25, 23, 22] as Level7, // F
  steer: [0.3, 0.4, 0.5, 0.62, 0.72, 0.8, 0.85] as Level7, // Q
  endErrMm: [0.5, 0.4, 0.3, 0.18, 0.1, 0.06, 0.04] as Level7, // J
  stepMm: [0.3, 0.25, 0.2, 0.12, 0.08, 0.06, 0.05] as Level7, // J
  stepProb: [0.6, 0.6, 0.6, 0.55, 0.5, 0.45, 0.4] as Level7, // M
  bowMm: [0.25, 0.2, 0.15, 0.1, 0.06, 0.04, 0.03] as Level7, // J
  driftMm: [2, 1.6, 1.25, 0.6, 0.3, 0.17, 0.1] as Level7, // J (envelope wander)
  driftEllMm: [15, 17, 20, 24, 28, 32, 35] as Level7, // F
  wobbleMm: [0.15, 0.12, 0.1, 0.06, 0.04, 0.03, 0.02] as Level7, // J
  phaseErr: [0.4, 0.33, 0.26, 0.16, 0.1, 0.07, 0.05] as Level7, // J (fraction of a period)
  chewed: [0.12, 0.1, 0.08, 0.05, 0.02, 0.005, 0] as Level7, // M (share of teeth)
  toothJit: [0.22, 0.18, 0.14, 0.09, 0.05, 0.03, 0.02] as Level7, // J
  periodJit: [0.15, 0.13, 0.11, 0.08, 0.06, 0.05, 0.04] as Level7, // J (deckle scallop widths, x irregularity)
  overshoot: [0.3, 0.26, 0.22, 0.15, 0.1, 0.07, 0.05] as Level7, // M
  chamfer: [0.3, 0.25, 0.2, 0.12, 0.06, 0.02, 0] as Level7, // M
  spike: [0.15, 0.12, 0.09, 0.05, 0.02, 0, 0] as Level7, // M
  slitIn: [0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2] as Level7, // M
  slitOut: [0.4, 0.35, 0.3, 0.22, 0.15, 0.12, 0.1] as Level7, // M
  slitMaxMm: [3.5, 3.1, 2.7, 2.2, 1.8, 1.6, 1.5] as Level7, // J
  fillet: [0.3, 0.25, 0.2, 0.14, 0.08, 0.06, 0.05] as Level7, // M
};
/** Restart alignment floor (fraction of a period, x physics): even a perfect hand lines up to the blade's notch. */
export const PHASE_FLOOR = 0.04;

function baseParams(k: ToolSkill, rf: number, mm: number, marginMm: number, bladeMm: number): StrokeParams {
  const J = (v: Level7) => row(k, 'J', v) * rf;
  const M = (v: Level7) => Math.min(1, row(k, 'M', v));
  const F = (v: Level7) => row(k, 'F', v);
  return {
    spacingPx: Math.max(0.6, 0.15 * mm),
    lenMin: Math.min(bladeMm, F(DECO.lenMinMm)) * mm,
    lenMax: Math.min(bladeMm, F(DECO.lenMaxMm)) * mm,
    maxLen: bladeMm * mm,
    maxTurn: F(DECO.maxTurnDeg) * D2R,
    steer: row(k, 'Q', DECO.steer, 1),
    endErrPx: J(DECO.endErrMm) * mm,
    endErrRho: 0.4,
    stepPx: J(DECO.stepMm) * mm,
    stepProb: M(DECO.stepProb),
    bowPx: J(DECO.bowMm) * mm,
    biteProb: 0,
    biteDepthPx: [0, 0],
    jagProb: 0,
    jagHeightPx: [0, 0],
    overshootProb: M(DECO.overshoot),
    overshootLenPx: [0.5 * mm, 2 * mm],
    convex: { chamferProb: M(DECO.chamfer), chamferPx: [1 * mm, 3 * mm], spikeProb: M(DECO.spike), spikePx: [0.5 * mm, 1.5 * mm] },
    concave: { slitInProb: M(DECO.slitIn), slitOutProb: M(DECO.slitOut), slitLenPx: [1 * mm, Math.max(1, J(DECO.slitMaxMm)) * mm], notchProb: 0, notchPx: [0, 0], filletProb: M(DECO.fillet), filletPx: [1 * mm, 3 * mm] },
    slitWidthPx: 0.12 * mm,
    cornerWindowPx: Math.max(2.2 * Math.max(marginMm, 0.5) + 1.5, 3) * mm,
    cornerThreshold: 35 * D2R,
    miterProb: 1,
    miterLimitPx: (1.8 * Math.max(marginMm, 0.5) + 3) * mm,
    miterArcMaxPx: (1.6 * Math.max(marginMm, 0) + 0.5) * mm,
    miterTipRadiusPx: (Math.max(marginMm, 0) + 0.3) * mm,
    profileSpacingPx: Math.max(0.4, 0.06 * mm),
  };
}

/** The hand of a decorative blade on one ring (one gross pool per ring: decorative cuts are called ring by ring). */
function decoHand(ring: Ring, ctx: ToolContext, k: ToolSkill, tool: 'pinking' | 'deckle', seed: number, rf: number): StrokeHand {
  const mm = ctx.pxPerMm;
  const size = ctx.sizeMm ?? 100;
  const scale = Math.min(1, Math.max(0.25, grossAmplitudeScale(size)));
  const gross = grossPool([ring], mm, hashSeed(ctx.seed, tool, ring.length), k, grossHalfBandMm(tool, k.r), size, TOOL_FACTOR[tool].kGross);
  return {
    driftPx: row(k, 'J', DECO.driftMm) * rf * scale * mm,
    driftEllPx: row(k, 'F', DECO.driftEllMm) * mm,
    wobbleRmsPx: row(k, 'J', DECO.wobbleMm) * rf * mm,
    wobbleWlPx: 6 * mm,
    gross: gross.map((g) => ({ x: g.x, y: g.y, ampPx: g.ampMm * mm, lenPx: g.lenMm * mm, sign: g.kind === 'in' ? -1 : 1, lurch: g.kind === 'lurch' })),
    capFrac: LATERAL_CAP_FRAC,
    eventFrac: EVENT_CAP_FRAC,
    leashOutPx: Infinity,
    hardLeashPx: Infinity,
    miterAll: true,
    events: ctx.debug?.events,
    pxPerMm: mm,
    seed,
  };
}

/** Triangle wave in [-1, 1] with period 1, peak at 0.25. */
function tri(x: number): number {
  const f = x - Math.floor(x);
  return f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4;
}

/**
 * Pattern phase (in periods) at the start of each closure: the crafter lines the blade up with the teeth already
 * cut, so the pattern continues by the previous closure's length, plus the restart error (sign random, size
 * sigma x U(.75, 1.25)). The first closure starts at a seeded phase.
 */
function phaseTrack(seed: number, sigma: number) {
  const phase: number[] = [];
  const len: number[] = [];
  return (j: number, strokeLen: number, periodPx: number): number => {
    while (phase.length <= j) {
      const i = phase.length;
      if (i === 0) phase.push(hashU01(seed, 0));
      else {
        const u = hashU01(seed, 2 * i + 1);
        const sign = hashU01(seed, 2 * i + 2) < 0.5 ? -1 : 1;
        phase.push(phase[i - 1] + (len[i - 1] ?? strokeLen) / periodPx + sign * sigma * (0.75 + 0.5 * u));
      }
      len.push(strokeLen);
    }
    if (len[j] === undefined) len[j] = strokeLen;
    return phase[j];
  };
}

export function pinkingCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const k = toolSkill(ctx);
  const rf = roughFactor(ctx.rough);
  const rng = new Rng(hashSeed(ctx.seed, 'pink', ring.length));
  const bs = bladeScale(ctx.featureMm);
  const blade = 75 * Math.sqrt(bs);
  const p = baseParams(k, rf, mm, ctx.marginMm, blade);
  const period = 4.6 * bs * mm;
  const amp = 1.1 * bs * mm;
  // (from drawV 10 the blade is metal: its teeth are all alike, and what a hand does shows at the joins)
  const joins = handJoins(ring, ctx, 'pinking', bs);
  const toothJit = joins ? 0 : row(k, 'J', DECO.toothJit) * rf;
  const chew = Math.min(0.5, row(k, 'M', DECO.chewed) * rf);
  const sigma = Math.max(row(k, 'J', DECO.phaseErr) * rf, PHASE_FLOOR * k.ps);
  const seed = hashSeed(ctx.seed, 'pinkw');
  p.halfWidthAt = ctx.halfWidthAt;
  p.profileAmpPx = amp * (1 + toothJit);
  p.hand = decoHand(ring, ctx, k, 'pinking', seed, rf);
  const tseed = hashSeed(ctx.seed, 'teeth', ring.length);
  const phaseAt = joins?.phaseAt ?? phaseTrack(hashSeed(ctx.seed, 'pphase', ring.length), sigma);
  joins?.take(p);
  // per-tooth amplitude jitter and chewed / skipped teeth, by the tooth's index along the outline
  joins?.seat?.(p, period, amp, { notch: (x) => Math.floor(x - 0.75) + 0.75, nextNotch: (x) => Math.floor(x - 0.75) + 1.75 });
  p.profile = (j, u, strokeLen) => {
    const x = u / period + phaseAt(j, strokeLen, period);
    const ti = Math.floor(x);
    let a = 1 + (2 * hashU01(tseed, ti) - 1) * toothJit;
    if (chew > 0 && hashU01(tseed ^ 0x5f3759df, ti) < chew) {
      // a blunt blade chewed the tooth (torn short) or skipped it (flattened)
      const v = hashU01(tseed ^ 0x2545f491, ti);
      a *= v < 0.35 ? 0.12 : 0.3 + 0.35 * v;
    }
    return tri(x) * amp * a;
  };
  const res = strokeCut(ring, p, rng, seed);
  return joins ? joins.finish(res) : res;
}

export function deckleCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const k = toolSkill(ctx);
  const rf = roughFactor(ctx.rough);
  const rng = new Rng(hashSeed(ctx.seed, 'deckle', ring.length));
  // The blade pattern (fixed per piece seed): scallops of ~8 mm with irregular deckle character growing with
  // roughness. The scallops repeat along the blade; widths vary with the hand (a God-like crafter has a true blade).
  const bladeMm = rng.range(52, 64);
  const bladeRng = new Rng(hashSeed(ctx.seed >>> 4, 'blade'));
  const irregular = 0.25 + 0.75 * ctx.rough;
  const nSc = 7;
  const periodMm = bladeMm / nSc;
  const wj = row(k, 'J', DECO.periodJit) * irregular;
  const widths: number[] = [];
  for (let i = 0; i < nSc; i++) widths.push(1 + wj * (2 * bladeRng.float() - 1));
  const wsum = widths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < nSc; i++) widths[i] *= nSc / wsum;
  const starts: number[] = [0];
  for (let i = 0; i < nSc; i++) starts.push(starts[i] + widths[i]);
  const amps = widths.map(() => bladeRng.range(0.95 - 0.25 * irregular, 1.05 + 0.3 * irregular));
  const sub = widths.map(() => bladeRng.float());
  /** Profile (mm) at pattern position x (in scallop periods, continuous across closures). */
  const chew = Math.min(0.5, row(k, 'M', DECO.chewed) * rf);
  const tseed = hashSeed(ctx.seed, 'scallops', ring.length);
  const profileAt = (x: number): number => {
    const rep = Math.floor(x / nSc);
    const xr = x - rep * nSc;
    let i = 0;
    while (i + 1 < nSc && starts[i + 1] <= xr) i++;
    const v = (xr - starts[i]) / widths[i]; // 0..1 across this scallop
    const hump = Math.pow(Math.max(0, 1 - (2 * v - 1) * (2 * v - 1)), 0.55); // rounded bump, sharp cusps
    // deckle irregularity: a smaller secondary wave
    const wig = Math.sin((v * 2 + sub[i]) * Math.PI * 2) * 0.18 * irregular;
    let a = amps[i];
    const gi = rep * nSc + i;
    if (chew > 0 && hashU01(tseed, gi) < chew) a *= 0.25 + 0.4 * hashU01(tseed ^ 0x2545f491, gi);
    return (hump - 0.55 + wig) * a * 1.25;
  };
  const bs = bladeScale(ctx.featureMm);
  const p = baseParams(k, rf, mm, ctx.marginMm, bladeMm * bs);
  const seed = hashSeed(ctx.seed, 'decklew');
  p.halfWidthAt = ctx.halfWidthAt;
  p.hand = decoHand(ring, ctx, k, 'deckle', seed, rf);
  // largest bump: (hump 0.45 + wiggle) x amp x 1.25
  p.profileAmpPx = (0.45 + 0.18 * irregular) * (1.05 + 0.3 * irregular) * 1.25 * mm * bs;
  const sigma = Math.max(row(k, 'J', DECO.phaseErr) * rf, PHASE_FLOOR * k.ps);
  const joins = handJoins(ring, ctx, 'deckle', bs);
  const phaseAt = joins?.phaseAt ?? phaseTrack(hashSeed(ctx.seed, 'dphase', ring.length), sigma);
  joins?.take(p);
  const pPx = periodMm * mm * bs;
  const depth = 1 - 0.15 * (1 - Math.min(1, k.s / 0.75)) * k.h;
  joins?.seat?.(p, pPx, (0.55 + 0.18 * irregular) * (1.05 + 0.3 * irregular) * 1.25 * mm * bs * depth, {
    // (the scallops meet in the notches of this blade)
    notch: (x) => { const rep = Math.floor(x / nSc) * nSc; let i = nSc; while (rep + starts[i] > x) i--; return rep + starts[i]; },
    nextNotch: (x) => { const rep = Math.floor(x / nSc) * nSc; let i = 0; while (rep + starts[i] <= x) i++; return rep + starts[i]; },
  });
  p.profile = (j, u, strokeLen) => profileAt(u / pPx + phaseAt(j, strokeLen, pPx) * 1) * mm * bs * depth;
  const res = strokeCut(ring, p, rng, seed);
  return joins ? joins.finish(res) : res;
}
