/**
 * Pinking shears and decorative (deckle / scallop) craft scissors. Reference:
 * references/01-scissors-cuts (pinking__*). The pattern is a property of the BLADE: within one
 * closure the teeth are regular along the cut; every new closure restarts the pattern with a
 * slight misalignment (a doubled or half tooth at each restart). Big blades can't steer, so the
 * base path is smooth and long-faceted.
 */
import type { Ring } from '../geometry/polygon';
import { hashSeed, Rng } from '../util/random';
import { strokeCut, type StrokeCutResult, type StrokeParams } from './strokes';
import { lerp, type ToolContext } from './context';

function baseParams(sk: number, rf: number, mm: number, marginMm: number, bladeMm: number): StrokeParams {
  return {
    spacingPx: Math.max(0.6, 0.15 * mm),
    lenMin: lerp(18, 35, sk) * mm,
    lenMax: Math.min(bladeMm, lerp(40, 70, sk)) * mm,
    maxLen: bladeMm * mm,
    maxTurn: (lerp(38, 22, sk) * Math.PI) / 180,
    steer: lerp(0.3, 0.85, sk),
    endErrPx: lerp(0.5, 0.04, sk) * rf * mm,
    endErrRho: 0.4,
    stepPx: lerp(0.3, 0.05, sk) * rf * mm,
    stepProb: 0.6,
    bowPx: lerp(0.25, 0.03, sk) * rf * mm,
    biteProb: 0,
    biteDepthPx: [0, 0],
    jagProb: 0,
    jagHeightPx: [0, 0],
    overshootProb: lerp(0.3, 0.05, sk),
    overshootLenPx: [0.5 * mm, 2 * mm],
    convex: { chamferProb: lerp(0.3, 0, sk), chamferPx: [1 * mm, 3 * mm], spikeProb: lerp(0.15, 0, sk), spikePx: [0.5 * mm, 1.5 * mm] },
    concave: { slitInProb: lerp(0.7, 0.2, sk), slitOutProb: lerp(0.4, 0.1, sk), slitLenPx: [1 * mm, lerp(3.5, 1.5, sk) * mm], notchProb: 0, notchPx: [0, 0], filletProb: lerp(0.3, 0.05, sk), filletPx: [1 * mm, 3 * mm] },
    slitWidthPx: 0.12 * mm,
    cornerWindowPx: Math.max(2.2 * Math.max(marginMm, 0.5) + 1.5, 3) * mm,
    cornerThreshold: (35 * Math.PI) / 180,
    miterProb: lerp(0.5, 0.95, sk),
    miterLimitPx: (1.8 * Math.max(marginMm, 0.5) + 3) * mm,
    miterArcMaxPx: (1.6 * Math.max(marginMm, 0) + 0.5) * mm,
    miterTipRadiusPx: (Math.max(marginMm, 0) + 0.3) * mm,
    profileSpacingPx: Math.max(0.4, 0.06 * mm),
  };
}

/** Smallest decorative blade (craft edgers): pinking teeth ~1.4 mm apart, scallops ~2-3 mm. */
export const BLADE_FLOOR = 0.3;

/**
 * Size of the decorative blade pattern relative to the standard ~5 mm pinking / 8 mm scallop
 * shears, from the subject's stroke width (mm, 2A/P). Letters and thin strips are trimmed with
 * small craft edgers or the pattern would swallow the strokes: on a letter the tooth period stays
 * below ~0.4 of the stroke and the tooth depth below ~0.2 (a 5 mm stroke of a 20 mm letter:
 * ~1.9 mm teeth instead of 3.8 mm), down to BLADE_FLOOR. Pieces with strokes of 8 mm and more
 * (shapes, photos) use the full-size blade.
 */
export function bladeScale(featureMm: number | undefined): number {
  if (featureMm === undefined || !Number.isFinite(featureMm)) return 1;
  if (featureMm >= 8) return 1;
  if (featureMm >= 6) return 0.5 + 0.25 * (featureMm - 6);
  return Math.max(BLADE_FLOOR, featureMm / 12);
}

/** Triangle wave in [-1, 1] with period 1, peak at 0.25. */
function tri(x: number): number {
  const f = x - Math.floor(x);
  return f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4;
}

export function pinkingCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const sk = ctx.skill;
  const rf = 0.6 + 0.8 * ctx.rough;
  const rng = new Rng(hashSeed(ctx.seed, 'pink', ring.length));
  const bs = bladeScale(ctx.featureMm);
  const blade = 75 * Math.sqrt(bs);
  const p = baseParams(sk, rf, mm, ctx.marginMm, blade);
  const period = 4.6 * bs * mm;
  const amp = 1.1 * bs * mm;
  const toothJit = lerp(0.22, 0.02, sk) * rf;
  p.halfWidthAt = ctx.halfWidthAt;
  p.profileAmpPx = amp * (1 + toothJit);
  // per-stroke phase offsets (misalignment when the blade re-enters) and per-tooth jitter
  const phase: number[] = [];
  const toothA = new Float32Array(64);
  for (let i = 0; i < toothA.length; i++) toothA[i] = 1 + (rng.float() * 2 - 1) * toothJit;
  let carry = rng.float();
  p.profile = (j, u) => {
    while (phase.length <= j) {
      carry += rng.gauss() * lerp(0.3, 0.06, sk) * rf + (rng.float() < 0.5 ? 0 : 0.5) * (1 - sk) * 0.4;
      phase.push(carry);
    }
    const x = u / period + phase[j];
    const ti = ((Math.floor(x) % 64) + 64) % 64;
    return tri(x) * amp * toothA[ti];
  };
  return strokeCut(ring, p, rng, hashSeed(ctx.seed, 'pinkw'));
}

export function deckleCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const sk = ctx.skill;
  const rf = 0.6 + 0.8 * ctx.rough;
  const rng = new Rng(hashSeed(ctx.seed, 'deckle', ring.length));
  // The blade pattern (fixed per piece seed, repeats each closure): scallops of 6-10 mm with
  // irregular deckle character growing with roughness.
  const bladeMm = rng.range(52, 64);
  const bladeRng = new Rng(hashSeed(ctx.seed >>> 4, 'blade'));
  const cuts: number[] = [0];
  const irregular = 0.25 + 0.75 * ctx.rough;
  while (cuts[cuts.length - 1] < bladeMm) cuts.push(cuts[cuts.length - 1] + bladeRng.range(lerp(7.5, 5.5, irregular), lerp(8.5, 10, irregular)));
  const amps = cuts.map(() => bladeRng.range(lerp(0.95, 0.7, irregular), lerp(1.05, 1.35, irregular)));
  const sub = cuts.map(() => bladeRng.float());
  const profileMm = (u: number): number => {
    // u in mm along the blade
    let i = 0;
    while (i + 1 < cuts.length && cuts[i + 1] <= u) i++;
    const w = (cuts[i + 1] ?? cuts[i] + 8) - cuts[i];
    const v = (u - cuts[i]) / w; // 0..1 across this scallop
    const hump = Math.pow(Math.max(0, 1 - (2 * v - 1) * (2 * v - 1)), 0.55); // rounded bump, sharp cusps
    // deckle irregularity: a smaller secondary wave
    const wig = Math.sin((v * 2 + sub[i]) * Math.PI * 2) * 0.18 * irregular;
    return (hump - 0.55 + wig) * amps[i] * 1.25;
  };
  const bs = bladeScale(ctx.featureMm);
  const p = baseParams(sk, rf, mm, ctx.marginMm, bladeMm * bs);
  p.halfWidthAt = ctx.halfWidthAt;
  // largest bump: (hump 0.45 + wiggle) x amp (up to 1.35) x 1.25
  p.profileAmpPx = (0.45 + 0.18 * irregular) * lerp(1.05, 1.35, irregular) * 1.25 * mm * bs;
  const phase: number[] = [];
  p.profile = (j, u) => {
    while (phase.length <= j) phase.push(Math.max(0, rng.gauss() * lerp(2.2, 0.4, sk) * rf + lerp(1.5, 0.3, sk)));
    const um = u / (mm * bs) + phase[j];
    return profileMm(um % bladeMm) * mm * bs * lerp(0.85, 1, sk);
  };
  return strokeCut(ring, p, rng, hashSeed(ctx.seed, 'decklew'));
}
