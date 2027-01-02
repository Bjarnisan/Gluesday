/**
 * Physical scale, gross / fine bands, detail level and grain helpers shared by every cut tool, plus the skill
 * lookups of the scissors v2 work.
 *
 * - Contract mirrors (verbatim from the contact design's contract.ts section 7, "requirement 3", S3b): hash32,
 *   hashU01, piecewise, CUT_SCALE, grossAmplitudeScale, grossCount, grossHalfBandMm, grossCandidates,
 *   keepCandidate, arcSeed, HAND_FLOOR_MM, MinFeature, minFeatureMm, overcutSpec, grainAlong, GRAIN_EFFECTS.
 *   grossCount takes beyondHumanScale from model/skill.ts (0 at God-like: no mistakes at all), and
 *   GRAIN_EFFECTS.laser is isotropic (printadjust laser design).
 * - The ladder conversions (ladderToResearch, beyondHumanScale, beyondPhysicsScale, MASTER_LEVEL) are IMPORTED
 *   from model/skill.ts, never mirrored.
 * - New: LEVELS / atLevel (tables by ladder level), skillRow (how God-like follows from Master per row kind),
 *   PAPER_ANISOTROPY / anisotropyOf, DULL_FUZZ, bladeSharpnessFor, SHARED_CURVE, TOOL_FACTOR.
 *
 * Handed to the S3b (cut-scale-grain) role unchanged; S3b extends it and does not re-mirror what is here.
 * Pure functions, no Math.random.
 */
import type { Research } from '../model/skill';
import type { CutToolId, PaperTypeId } from '../model/types';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch, MASTER_LEVEL } from '../model/skill';

export { beyondHumanScale, beyondPhysicsScale, ladderToResearch, MASTER_LEVEL };

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ---------------------------------------------------------------------------------------------------------------
// Contract mirrors (verbatim)
// ---------------------------------------------------------------------------------------------------------------

/** Piecewise-linear lookup through sorted knots [x, y]. */
export function piecewise(knots: readonly (readonly [number, number])[], x: number): number {
  if (x <= knots[0]![0]) return knots[0]![1];
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i]!;
    const [x0, y0] = knots[i - 1]!;
    if (x <= x1) return x1 === x0 ? y1 : lerp(y0, y1, (x - x0) / (x1 - x0));
  }
  return knots[knots.length - 1]![1];
}

/** 32-bit integer hash (platform independent). Used for arc-length-anchored edge seeds (requirement 3). */
export function hash32(a: number, b: number): number {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(((b | 0) + 0x7f4a7c15) | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
export const hashU01 = (a: number, b: number): number => hash32(a, b) / 4294967296;

export function overcutSpec(tool: CutToolId, r: Research): { probability: number; meanLengthMm: number; maxLengthMm: number } {
  const s = clamp01(r);
  const p = tool === 'knife' ? lerp(0.8, 0.15, s) : tool === 'scissors' ? lerp(0.6, 0.05, s) : 0;
  return { probability: p, meanLengthMm: lerp(1.6, 0.35, s), maxLengthMm: 2 };
}

/** 'along' factor of cut/context.ts grainFactor from the paper's anisotropy: newsprint/wrapping 0.4, printer 0.7, foil 1. */
export const grainAlong = (anisotropy: number): number => 1 - 0.6 * clamp01(anisotropy);
/** What the grain scales, per tool (every tool responds; requirement 2). */
export const GRAIN_EFFECTS: Readonly<Record<CutToolId, string>> = {
  scissors: 'drift and chatter amplitude, fibre fringe across the grain',
  knife: 'fibre pull-out and fringe, micro-wander',
  torn: 'wander amplitude and white-lip width (straighter along the grain)',
  burned: 'char front spreads along the grain (char width x 1/grainFactor along, x grainFactor across)',
  folded: 'fold roughness and crack strength across the grain (coated papers crack)',
  pinking: 'tooth irregularity and fringe',
  deckle: 'deckle irregularity and fringe',
  laser: 'band and kerf isotropic (no evidence of grain dependence); torn-free stretches and tabs use the full grain factor',
};

export const CUT_SCALE = {
  /** Re-cut when |ln(scale / cutScale)| > ln(1 + threshold). Within it, the existing cut is magnified (<= 13 % feature error). */
  threshold: 0.13,
  /** Gross mistakes: amplitude x (size / refSize)^alpha, count x (perimeter / refPerimeter)^beta (research: alpha 0.6, beta 0.4). */
  alpha: 0.6,
  beta: 0.4,
  refSizeMm: 100,
  refPerimeterMm: 350,
  /** Gross / fine crossover: about one tool stroke (research 10-30 mm). Fine features stay in physical mm, anchored to mm arc length. */
  crossoverMm: 15,
  /** Candidate pool covers up to 4x the reference size. */
  maxSizeFactor: 4,
} as const;
export const grossAmplitudeScale = (sizeMm: number): number => Math.pow(Math.max(1e-3, sizeMm) / CUT_SCALE.refSizeMm, CUT_SCALE.alpha);
/**
 * Expected gross-mistake count on an outline of the given physical perimeter at a research skill r. `s` is the
 * LADDER value (beyondHumanScale: 1 up to Master paper artist, 0 at God-like); it defaults to Master.
 */
export function grossCount(perimeterMm: number, r: Research, s = MASTER_LEVEL): number {
  const per100 = piecewise([[0, 5], [0.25, 2.75], [0.5, 0.5], [0.75, 0.2], [1, 0.02]], clamp01(r));
  const atRef = (per100 * CUT_SCALE.refPerimeterMm) / 100;
  return atRef * Math.pow(Math.max(1e-3, perimeterMm) / CUT_SCALE.refPerimeterMm, CUT_SCALE.beta) * beyondHumanScale(s);
}
/** Gross half-band (allowed deviation) at the reference size, mm (research tables). */
export function grossHalfBandMm(tool: CutToolId, r: Research): number {
  const knife: readonly (readonly [number, number])[] = [[0, 3], [0.25, 2], [0.5, 1], [0.75, 0.6], [1, 0.35]];
  const scissors: readonly (readonly [number, number])[] = [[0, 4.5], [0.25, 2.5], [0.5, 1], [0.75, 0.75], [1, 0.25]];
  if (tool === 'laser') return 0;
  return piecewise(tool === 'knife' ? knife : scissors, clamp01(r));
}
/**
 * Seeded candidate set along the NORMALISED outline (position t in [0,1), keep rank u). Candidate i is kept when
 * u_i < count / poolSize, so enlarging keeps every existing mistake and adds the next-ranked; shrinking drops the
 * highest u first. Halving keeps 2^-beta = 76 % (gate G26 >= 70 %).
 */
export function grossCandidates(seed: number, poolSize: number): { t: number; u: number; shape: number }[] {
  const out: { t: number; u: number; shape: number }[] = [];
  for (let i = 0; i < poolSize; i++) out.push({ t: (i + hashU01(seed, 3 * i)) / poolSize, u: hashU01(seed, 3 * i + 1), shape: hashU01(seed, 3 * i + 2) });
  return out;
}
export const keepCandidate = (u: number, count: number, poolSize: number): boolean => u < count / Math.max(1, poolSize);
/** Fine features: seed per arc-length cell in mm, so a re-cut at a new scale keeps them in place and adds/removes at the end. */
export const arcSeed = (seed: number, arcMm: number, cellMm: number): number => hash32(seed, Math.floor(arcMm / Math.max(1e-3, cellMm)));
/** No hand-cut feature below this (hand floor: 0.17 mm RMS hold, 0.41 mm max). */
export const HAND_FLOOR_MM = 0.3;
export interface MinFeature {
  /** Smallest radius the cut can turn (concave notches tighter than this are bridged). */
  radiusMm: number;
  /** Narrowest spike kept. */
  spikeMm: number;
  /** Narrowest gap kept (Infinity = never cut). */
  gapMm: number;
  /** Smallest hole bothered with (Infinity = skipped). */
  holeMm: number;
}
/** Detail level per tool and research skill (verify-hand-precision "Minimum feature size", midpoints). Physical mm. */
export function minFeatureMm(tool: CutToolId, r: Research): MinFeature {
  const s = clamp01(r);
  const tbl = (k: readonly [MinFeature, MinFeature, MinFeature]): MinFeature => ({
    radiusMm: piecewise([[0, k[0].radiusMm], [0.5, k[1].radiusMm], [1, k[2].radiusMm]], s),
    spikeMm: piecewise([[0, k[0].spikeMm], [0.5, k[1].spikeMm], [1, k[2].spikeMm]], s),
    gapMm: Number.isFinite(k[0].gapMm) && Number.isFinite(k[1].gapMm) ? piecewise([[0, k[0].gapMm], [0.5, k[1].gapMm], [1, k[2].gapMm]], s) : s < 0.75 ? Infinity : k[2].gapMm,
    holeMm: Number.isFinite(k[0].holeMm) ? piecewise([[0, k[0].holeMm], [0.5, k[1].holeMm], [1, k[2].holeMm]], s) : s < 0.25 ? Infinity : piecewise([[0.25, 20], [0.5, k[1].holeMm], [1, k[2].holeMm]], s),
  });
  const F = (radiusMm: number, spikeMm: number, gapMm: number, holeMm: number): MinFeature => ({ radiusMm, spikeMm, gapMm, holeMm });
  let m: MinFeature;
  if (tool === 'laser') m = F(0.1, 0.2, 0.15, 0.3);
  else if (tool === 'knife') m = tbl([F(3.5, 4.5, 1, 4), F(1.25, 1.75, 0.6, 1.5), F(0.4, 0.5, 0.3, 0.8)]);
  else if (tool === 'torn' || tool === 'burned') m = tbl([F(27.5, 17.5, Infinity, Infinity), F(12.5, 9, Infinity, Infinity), F(6.5, 5, 5, Infinity)]);
  else {
    m = tbl([F(13.5, 11, 9, Infinity), F(5.5, 3.5, 3, 12), F(2.25, 0.9, 1.25, 4)]);
    if (tool === 'pinking' || tool === 'deckle') m = { ...m, radiusMm: m.radiusMm * 1.5 };
  }
  if (tool !== 'laser') m = { radiusMm: Math.max(m.radiusMm, HAND_FLOOR_MM), spikeMm: Math.max(m.spikeMm, HAND_FLOOR_MM), gapMm: Math.max(m.gapMm, HAND_FLOOR_MM), holeMm: Math.max(m.holeMm, HAND_FLOOR_MM) };
  return m;
}

// ---------------------------------------------------------------------------------------------------------------
// Tables by ladder level
// ---------------------------------------------------------------------------------------------------------------

/**
 * The ladder points every per-level table is given at: Daycare 0, .125, Kindergarten .25, .375, Weekend crafter .5,
 * .625, Master paper artist .75. God-like (1) follows from Master by the row kind (skillRow). ladderToResearch is
 * linear between its knots, so a table at these ladder points equals a table at research [0, .125, .25, .5, .75,
 * .875, 1].
 */
export const LEVELS: readonly number[] = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75];
export type Level7 = readonly [number, number, number, number, number, number, number];

/**
 * The roughness factor every cut tool multiplies its hand error by (owner answer skill-roughness-slider: widen the slider so
 * it changes shapes visibly at every skill level). `rough` is look.cut.roughness 0..1.
 *
 * 0 .. 0.5: the long-standing 0.6 + 0.8 rough (0.6 .. 1.0), unchanged, so every style preset (roughness 0 .. 0.5) and the
 * default look keep their exact shapes. 0.5 .. 1: a steeper second half, up to 3.0 at 1 (the old top was 1.4), so the top of the
 * slider is a wildly ragged hand at Daycare and still clearly rougher at Master. God-like multiplies it by a human scale of 0:
 * its hand error stays zero whatever the slider says. Continuous at 0.5, strictly rising, finite for any input.
 */
export function roughFactor(rough: number): number {
  const r = Number.isFinite(rough) ? (rough < 0 ? 0 : rough > 1 ? 1 : rough) : 0;
  return r <= 0.5 ? 0.6 + 0.8 * r : 1.0 + 4 * (r - 0.5);
}

/** SKL-70: how much more the widened Roughness slider wanders than the frozen pre-v2 0.6 + 0.8 r (1 up to r = 0.5). */
export function wanderGain(rough: number): number {
  const r = Math.min(1, Math.max(0, Number.isFinite(rough) ? rough : 0));
  return roughFactor(r) / (0.6 + 0.8 * r);
}

/** Piecewise-linear lookup of a 7-value table at LEVELS by ladder value s (clamped to [0, .75]). */
export function atLevel(s: number, v: Level7): number {
  const x = Math.min(0.75, Math.max(0, Number.isFinite(s) ? s : 0)) * 8; // 0..6
  const i = Math.min(5, Math.floor(x));
  return lerp(v[i], v[i + 1], x - i);
}

/**
 * How God-like follows from Master paper artist for one table row (design section 2.1):
 *  - 'M' mistake rate and 'J' hand jitter / error size: x beyondHumanScale (0 at God-like);
 *  - 'Q' quality (higher is better): perfect - (perfect - v) x beyondHumanScale (perfect at God-like);
 *  - 'P' physical limit (radius, spike, gap, hole, shortest facet): x beyondPhysicsScale (.75 at God-like);
 *  - 'F' fixed habit (snip length, regrip spacing, correlation length): the Master value.
 */
export type RowKind = 'M' | 'J' | 'Q' | 'P' | 'F';
export function skillRow(kind: RowKind, s: number, v: Level7, perfect = 1): number {
  const base = atLevel(s, v);
  switch (kind) {
    case 'M':
    case 'J':
      return base * beyondHumanScale(s);
    case 'Q':
      return perfect - (perfect - base) * beyondHumanScale(s);
    case 'P':
      return base * beyondPhysicsScale(s);
    default:
      return base;
  }
}

/** The ladder conversions of one cut, computed once (cut/index.ts). */
export interface SkillScales {
  /** Ladder value s (0 = Daycare .. 1 = God-like). */
  ladder: number;
  /** Research index r = ladderToResearch(s) (what the research-calibrated tables take). */
  r: Research;
  /** beyondHumanScale(s): 1 up to Master paper artist, 0 at God-like. */
  human: number;
  /** beyondPhysicsScale(s): 1 up to Master paper artist, .75 at God-like. */
  physics: number;
}
export function skillScales(ladder: number): SkillScales {
  const s = clamp01(Number.isFinite(ladder) ? ladder : 0.5);
  return { ladder: s, r: ladderToResearch(s), human: beyondHumanScale(s), physics: beyondPhysicsScale(s) };
}

// ---------------------------------------------------------------------------------------------------------------
// Papers: grain anisotropy, fuzz (how a dull blade shows), blade sharpness
// ---------------------------------------------------------------------------------------------------------------

/** Grain anisotropy strength 0..1 per paper (contract PAPER_CONTACT.anisotropy, amendment d: lives here until papers carry it). */
export const PAPER_ANISOTROPY: Readonly<Record<PaperTypeId, number>> = {
  tissue: 0.9,
  newspaper: 1,
  magazine: 0.6,
  wrapping: 1,
  printer: 0.5,
  vellum: 0.3,
  kraft: 0.8,
  parchment: 0.4,
  foil: 0,
  construction: 0.5,
  felt: 0.5,
  'matte-photo': 0.2,
  'glossy-photo': 0.15,
  cardstock: 0.4,
  'cardstock-ribbed': 0.4,
  'cardstock-canvas': 0.4,
  glitter: 0.1,
  watercolor: 0.2,
  handmade: 0.15,
  recycled: 0.5,
  crepe: 0.8,
  washi: 0.6,
  laid: 0.5,
  linen: 0.4,
  greyboard: 0.5,
  'watercolor-smooth': 0.2,
  'watercolor-rough': 0.2,
  cardboard: 0.7,
};
export const anisotropyOf = (paper: PaperTypeId | string | undefined): number => (paper && paper in PAPER_ANISOTROPY ? PAPER_ANISOTROPY[paper as PaperTypeId] : 0.5);

/** How much a dull blade chews / tears / folds over the edge of this paper (dull = (1 - sharpness) x fuzz). */
export const DULL_FUZZ: Readonly<Record<PaperTypeId, number>> = {
  newspaper: 2,
  tissue: 2,
  magazine: 1.5,
  wrapping: 1.5,
  construction: 1.2,
  felt: 1.4,
  printer: 1,
  kraft: 1,
  foil: 1,
  parchment: 0.8,
  vellum: 0.8,
  watercolor: 0.7,
  handmade: 0.9,
  recycled: 1.1,
  crepe: 1.9,
  washi: 1.8,
  laid: 0.9,
  linen: 0.5,
  greyboard: 0.8,
  'watercolor-smooth': 0.6,
  'watercolor-rough': 0.8,
  cardboard: 0.6,
  cardstock: 0.5,
  'cardstock-ribbed': 0.5,
  'cardstock-canvas': 0.5,
  glitter: 0.5,
  'matte-photo': 0.3,
  'glossy-photo': 0.3,
};
export const fuzzOf = (paper: PaperTypeId | string | undefined): number => (paper && paper in DULL_FUZZ ? DULL_FUZZ[paper as PaperTypeId] : 1);

/**
 * Blade sharpness 0..1 from the level (the grade of kit, design section 2.2): blunt child safety scissors with short
 * blades at Daycare, a fresh blade at Master paper artist, flawless at God-like (row kind Q). The future Materials
 * channel of the skill mixer replaces the ladder value in this one call (cut/index.ts).
 */
export const BLADE_SHARPNESS: Level7 = [0.15, 0.25, 0.35, 0.6, 0.8, 0.9, 0.95];
export const bladeSharpnessFor = (s: number): number => skillRow('Q', s, BLADE_SHARPNESS, 1);
/** How much of the blade's dullness each tool turns into a lip. A punch is a pair of dies: it stays sharp longer than a knife. */
export const LIP_TOOL = { knife: 1, punch: 0.8 } as const;
/**
 * The lip of a dull craft knife or punch, 0..1: a blade that no longer slices pushes the sheet's top face down before it goes
 * through (roll-over). Follows the level's blade sharpness: 1 at Daycare, about a fifth of it at Weekend crafter, exactly 0 from
 * Master (a fresh blade) up. The scissors have a roll-over of their own (snips.ts).
 */
export function bladeLip(tool: keyof typeof LIP_TOOL, ladder: number): number {
  const fresh = 1 - bladeSharpnessFor(0.75), most = 1 - bladeSharpnessFor(0);
  return LIP_TOOL[tool] * clamp01((1 - bladeSharpnessFor(ladder) - fresh) / (most - fresh));
}
/** Dullness of the blade on this paper (0 = razor). */
export const dullness = (sharpness: number, paper: PaperTypeId | string | undefined): number => Math.max(0, 1 - clamp01(sharpness)) * fuzzOf(paper);

// ---------------------------------------------------------------------------------------------------------------
// Comparable tools: one shared precision curve per level and a difficulty factor per tool (design section 3)
// ---------------------------------------------------------------------------------------------------------------

/** Ladder points of SHARED_CURVE (the five levels and their midpoints). */
export const CURVE_LEVELS: readonly number[] = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
export interface SharedCurvePoint {
  ladder: number;
  /** Deviation from the tool's intended line (excluding discrete mistakes and gross spans), RMS and p95, mm. */
  devRmsMm: number;
  devP95Mm: number;
  /** Gross mistakes per 100 mm on a 350 mm outline (contract grossCount, x beyondHumanScale). */
  grossPer100: number;
  /** Scissors minimum radius (mm, contract minFeatureMm x beyondPhysicsScale). */
  scissorsMinRadiusMm: number;
  /** Scissors 'auto' hole size (inscribed diameter, mm; Infinity = none). */
  scissorsDAutoMm: number;
  /** Share of convex corners mitred: [lo, hi]. */
  mitredShare: readonly [number, number];
}
/** The precision of the same person at each level, scissors = reference (k = 1). */
export const SHARED_CURVE: readonly SharedCurvePoint[] = [
  { ladder: 0, devRmsMm: 1.45, devP95Mm: 3.5, grossPer100: 5, scissorsMinRadiusMm: 13.5, scissorsDAutoMm: Infinity, mitredShare: [0.15, 0.35] },
  { ladder: 0.125, devRmsMm: 1.15, devP95Mm: 2.8, grossPer100: 3.9, scissorsMinRadiusMm: 11.5, scissorsDAutoMm: Infinity, mitredShare: [0.2, 0.4] },
  { ladder: 0.25, devRmsMm: 0.9, devP95Mm: 2.2, grossPer100: 2.75, scissorsMinRadiusMm: 9.5, scissorsDAutoMm: 20, mitredShare: [0.25, 0.45] },
  { ladder: 0.375, devRmsMm: 0.45, devP95Mm: 1.0, grossPer100: 0.5, scissorsMinRadiusMm: 5.5, scissorsDAutoMm: 12, mitredShare: [0.5, 0.7] },
  { ladder: 0.5, devRmsMm: 0.21, devP95Mm: 0.45, grossPer100: 0.2, scissorsMinRadiusMm: 3.9, scissorsDAutoMm: 8, mitredShare: [0.8, 1] },
  { ladder: 0.625, devRmsMm: 0.13, devP95Mm: 0.27, grossPer100: 0.11, scissorsMinRadiusMm: 3.1, scissorsDAutoMm: 6, mitredShare: [0.9, 1] },
  { ladder: 0.75, devRmsMm: 0.076, devP95Mm: 0.16, grossPer100: 0.02, scissorsMinRadiusMm: 2.25, scissorsDAutoMm: 4, mitredShare: [0.97, 1] },
  { ladder: 0.875, devRmsMm: 0.038, devP95Mm: 0.08, grossPer100: 0.01, scissorsMinRadiusMm: 2.0, scissorsDAutoMm: 3.5, mitredShare: [1, 1] },
  { ladder: 1, devRmsMm: 0.02, devP95Mm: 0.05, grossPer100: 0, scissorsMinRadiusMm: 1.69, scissorsDAutoMm: 3, mitredShare: [1, 1] },
];
/** SHARED_CURVE interpolated at a ladder value (Infinity hole sizes stay Infinity below Kindergarten). */
export function sharedCurve(s: number): SharedCurvePoint {
  const x = clamp01(Number.isFinite(s) ? s : 0) * 8;
  const i = Math.min(7, Math.floor(x));
  const t = x - i;
  const a = SHARED_CURVE[i]!, b = SHARED_CURVE[i + 1]!;
  const L = (p: number, q: number) => (Number.isFinite(p) && Number.isFinite(q) ? lerp(p, q, t) : t >= 1 ? q : p);
  return {
    ladder: lerp(a.ladder, b.ladder, t),
    devRmsMm: L(a.devRmsMm, b.devRmsMm),
    devP95Mm: L(a.devP95Mm, b.devP95Mm),
    grossPer100: L(a.grossPer100, b.grossPer100),
    scissorsMinRadiusMm: L(a.scissorsMinRadiusMm, b.scissorsMinRadiusMm),
    scissorsDAutoMm: L(a.scissorsDAutoMm, b.scissorsDAutoMm),
    mitredShare: [L(a.mitredShare[0], b.mitredShare[0]), L(a.mitredShare[1], b.mitredShare[1])],
  };
}

export interface ToolFactor {
  /** Deviation factor: the tool's dev RMS / k_dev sits on the shared curve. */
  kDev: number;
  /** Gross-rate factor. */
  kGross: number;
  /** What the deviation is measured against. */
  measuredAgainst: string;
  /** The laser: a machine, skill is the set-up (its own table), no hand factor. */
  setup?: boolean;
  /** Source: [E] estimate, [C] contract, [M] measured. */
  note: string;
}
/** Documented difficulty factor per tool (design section 3): the same person at the same level reads as equally careful. */
export const TOOL_FACTOR: Readonly<Record<CutToolId, ToolFactor>> = {
  scissors: { kDev: 1, kGross: 1, measuredAgainst: 'plan rings', note: 'reference' },
  knife: { kDev: 0.8, kGross: 1, measuredAgainst: 'region rings', note: '[E] on a mat, steadier; contract knife band .67-.8x scissors at r <= .5 [C]; experts cut a 1 mm tunnel [M]' },
  pinking: { kDev: 1.3, kGross: 1, measuredAgainst: 'low-pass tooth-tip envelope', note: '[E] heavier blades; pattern restarts' },
  deckle: { kDev: 1.3, kGross: 1, measuredAgainst: 'low-pass tooth-tip envelope', note: '[E] heavier blades; pattern restarts' },
  folded: { kDev: 2, kGross: 0.7, measuredAgainst: 'fold plan polygon', note: '[E] folds are straight; error is fold placement' },
  burned: { kDev: 3, kGross: 1.5, measuredAgainst: 'low-pass (sigma .5 mm) edge', note: '[E] flame control is coarse; no data' },
  torn: { kDev: 4, kGross: 1.5, measuredAgainst: 'low-pass (sigma .5 mm) edge', note: '[E] no data on freehand tearing; wander split into a hand part (x human) and a physics part (x physics)' },
  laser: { kDev: 1, kGross: 0, measuredAgainst: 'subject + m - kerf/2', setup: true, note: '[P] a machine: skill is the set-up (laser setup table), not a hand' },
};
