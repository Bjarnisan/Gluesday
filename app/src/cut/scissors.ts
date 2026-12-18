/**
 * Ordinary scissors. Reference: references/01-scissors-cuts (NOTES.md section 2 skill table).
 *
 *                    toddler 0   preschool .25  school .5   adult .75   expert 1
 *  aim facet (chord) 14-24 mm    8-15 mm        5-9 mm      (steered)   (steered)
 *  snip (restart)    5-12 mm     8-16 mm        12-22 mm    18-35 mm    15-30 mm
 *  restart step      ~1-2 mm     0.5-1.5 mm     0.3-0.8 mm  0.05-0.3    < 0.05 mm
 *  hangnails/restart 0.25        0.16           0.08        0.02        0
 *  convex corners    chopped     chopped/spiked overshot    crisp-ish   crisp (mitred)
 *  concave corners   long snips  snips 2-5 mm   1-3 mm      0.2-1 mm    rare
 *  accidental slits  ~4 / m      ~2.5 / m       ~0.8 / m    0           0
 *
 * Curves of clumsy cutters become polygons with straight 15-25 mm chords (8-14-gons for a
 * circle); the restarts along each chord leave steps, V-notches and hangnails.
 */
import type { Rng } from '../util/random';
import type { Ring } from '../geometry/polygon';
import { strokeCut, type StrokeParams, type StrokeCutResult } from './strokes';
import { lerp, skillTable } from './context';

export function scissorsParams(skill: number, rough: number, mm: number, marginMm: number): StrokeParams {
  const sk = Math.min(1, Math.max(0, skill));
  const c = 1 - sk; // clumsiness
  const rf = 0.6 + 0.8 * rough;
  const T = (v: [number, number, number, number, number]) => skillTable(sk, v);
  // facets only matter while the hand can't steer during a closure (skill < ~0.7)
  const facetMax = T([24, 15, 9, 4.5, 2.5]) * mm;
  const facetMin = T([14, 8, 5, 2.5, 1.5]) * mm;
  return {
    spacingPx: Math.max(0.6, 0.12 * mm),
    lenMin: T([5, 8, 12, 18, 15]) * mm,
    lenMax: T([12, 16, 22, 35, 30]) * mm,
    facetMin,
    facetMax,
    maxTurn: (T([50, 42, 34, 28, 26]) * Math.PI) / 180,
    steer: T([0.04, 0.2, 0.5, 0.86, 0.95]),
    endErrPx: T([0.9, 0.55, 0.3, 0.1, 0.025]) * rf * mm,
    endErrRho: 0.5,
    stepPx: T([0.75, 0.55, 0.32, 0.12, 0.03]) * rf * mm,
    stepProb: T([0.65, 0.6, 0.55, 0.5, 0.45]),
    stepPersist: T([0.35, 0.3, 0.2, 0.1, 0]),
    bowPx: T([0.35, 0.3, 0.2, 0.06, 0.02]) * rf * mm,
    biteProb: sk < 0.5 ? lerp(0.06, 0, sk / 0.5) * rf : 0,
    biteDepthPx: [1.0 * mm * c, 3.0 * mm * c],
    jagProb: 0,
    jagHeightPx: [0, 0],
    hangnail: {
      prob: T([0.14, 0.1, 0.05, 0.015, 0]) * Math.min(1.4, rf),
      lenPx: [T([1, 0.8, 0.6, 0.4, 0.3]) * mm, T([3.2, 2.5, 1.8, 1, 0.6]) * mm],
      widthPx: [T([0.35, 0.3, 0.2, 0.12, 0.08]) * mm, T([0.9, 0.7, 0.5, 0.3, 0.15]) * mm],
    },
    restartNotch: { prob: T([0.12, 0.09, 0.05, 0.01, 0]) * rf, depthPx: [T([0.5, 0.4, 0.25, 0.1, 0.05]) * mm, T([1.6, 1.2, 0.7, 0.3, 0.1]) * mm] },
    accidental: { perPx: (T([4, 2.5, 0.8, 0, 0]) * rf) / (1000 * mm), lenPx: [T([3, 2.5, 2, 1, 1]) * mm, T([9, 7, 4, 2, 1]) * mm] },
    overshootProb: T([0.35, 0.3, 0.2, 0.08, 0.03]),
    overshootLenPx: [T([1, 0.8, 0.5, 0.2, 0.1]) * mm, T([3.5, 3, 2, 0.6, 0.3]) * mm],
    convex: {
      chamferProb: T([0.5, 0.4, 0.22, 0.05, 0]),
      chamferPx: [T([2, 1.5, 0.8, 0.3, 0.15]) * mm, T([6, 4.5, 2.5, 0.8, 0.3]) * mm],
      spikeProb: T([0.3, 0.25, 0.15, 0.05, 0.02]),
      spikePx: [T([0.8, 0.6, 0.4, 0.2, 0.1]) * mm, T([2.5, 2, 1.2, 0.5, 0.3]) * mm],
    },
    concave: {
      slitInProb: T([0.9, 0.85, 0.65, 0.4, 0.2]),
      slitOutProb: T([0.55, 0.45, 0.3, 0.12, 0.05]),
      slitLenPx: [T([2, 1.8, 1, 0.3, 0.2]) * mm, T([6, 5, 3, 1, 0.5]) * mm],
      notchProb: T([0.25, 0.2, 0.1, 0.02, 0]),
      notchPx: [T([0.8, 0.6, 0.4, 0.2, 0.1]) * mm, T([2.4, 1.8, 1.1, 0.5, 0.3]) * mm],
      filletProb: T([0.35, 0.25, 0.12, 0.03, 0]),
      filletPx: [T([1, 0.8, 0.5, 0.2, 0.1]) * mm, T([3, 2.4, 1.4, 0.6, 0.3]) * mm],
    },
    slitWidthPx: T([0.14, 0.12, 0.1, 0.08, 0.07]) * mm,
    cornerWindowPx: Math.max(2.2 * Math.max(marginMm, 0.3) + 1.0, 1.8) * mm,
    cornerThreshold: (lerp(30, 34, sk) * Math.PI) / 180,
    miterProb: T([0.3, 0.45, 0.65, 0.95, 1]),
    // pros (skill >= 0.8) cut star tips etc. as crisp points: two straight cuts that meet, even
    // when the mitre point lies far out (a 36 deg tip at 2.5 mm margin: ~7.7 mm)
    miterLimitPx: (lerp(1.8, 3.8, Math.min(1, Math.max(0, (sk - 0.65) / 0.2))) * Math.max(marginMm, 0.3) + 2.5) * mm,
    miterArcMaxPx: (1.6 * Math.max(marginMm, 0) + 0.5) * mm,
    miterTipRadiusPx: (Math.max(marginMm, 0) + 0.3) * mm,
  };
}

export function scissorsCut(ring: Ring, skill: number, rough: number, mm: number, marginMm: number, rng: Rng, seed: number, halfWidthAt?: StrokeParams['halfWidthAt']): StrokeCutResult {
  return strokeCut(ring, { ...scissorsParams(skill, rough, mm, marginMm), halfWidthAt }, rng, seed);
}
