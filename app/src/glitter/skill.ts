/**
 * The skill table of the glitter simulation (docs/GLITTER.md 1.6).
 *
 * The skill is a ladder value 0..1 (model/skill.ts: Daycare 0, Kindergarten .25, Weekend crafter .5, Master paper
 * artist .75, God-like 1) read ONCE when a job starts (`effectiveDefault(project, 'skill')`) and stored in the action.
 * Mistakes (pour wander, breath aim error, a breath that misses part of its row) shrink with the skill and are
 * multiplied by `beyondHumanScale`, so God-like has none. Physics (cling) is multiplied by `beyondPhysicsScale`
 * (0.75 at God-like), so seams still catch and a tiny physical floor remains. Skill never changes what the person may
 * choose, only how well it goes. Every knot below is a starting value, calibrated in lane G4.
 *
 * Pure and DOM-free; no Math.tan / exp in here (the aim slope is a short series).
 */
import { MASTER_LEVEL, beyondHumanScale, beyondPhysicsScale, nearestStop } from '../model/skill';
import type { BlowDir } from './model';

/** Table values at the five levels, in ladder order (Daycare .. God-like). */
export const LEVEL_KNOTS = [0, 0.25, 0.5, 0.75, 1] as const;

/** Stream wander (mm of sideways drift of the pour path) at the five levels; God-like is cut to 0 by beyondHumanScale. */
export const WANDER_MM = [4, 2.5, 1.2, 0.5, 0.5] as const;
/** Breath aim error (degrees) at the five levels. */
export const AIM_ERR_DEG = [25, 15, 8, 3, 3] as const;
/** Share of a breath's row that the breath really covers (Master value repeated: God-like is 1 by beyondHumanScale). */
export const PUFF_COVERAGE = [0.82, 0.87, 0.92, 0.97, 0.97] as const;
/**
 * Chance that a loose flake clings through one breath station (physics: x beyondPhysicsScale at God-like). Lane G4 centred
 * the 24-seed means of the retention bands (docs/GLITTER.md 1.6) with these: Daycare 12.7, Kindergarten 5.8, Weekend crafter
 * 2.2, Master 0.53, God-like 0.20 per cent (bands 8-15, 4-8, 1-3, 0.3-1, 0.05-0.3).
 */
export const CLING_P = [0.25, 0.25, 0.23, 0.16, 0.16] as const;
/** How much of the seam catch the level keeps (design: 1 / 0.9 / 0.7 / 0.6 / 0.5). */
export const SEAM_CATCH = [1, 0.9, 0.7, 0.6, 0.5] as const;
/**
 * How patchy a pour lies on its glue, 0 (even) .. 1 (dense clumps, bare gaps, a speckled fringe: owner request 19 Dec 2026,
 * from photos of real glitter). A careless hand and a quick shake leave more gaps; God-like has none (beyondHumanScale).
 */
export const PATCHINESS = [1, 0.7, 0.375, 0.2, 0.2] as const;
/**
 * How strongly a flake that did not stick on its own slot clings to a neighbour it can touch instead (cohesion: flakes clump, owner
 * request), 0..1. A careless hand leaves clusters on the wet glue; God-like has none (beyondHumanScale). Acts only on a patchy pour.
 */
export const COHESION = [0.6, 0.45, 0.25, 0.12, 0.12] as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Piecewise-linear table lookup at a ladder value. */
function lerpKnots(vals: readonly number[], s: number): number {
  const x = clamp01(s);
  const t = x * 4;
  const i = Math.min(3, Math.floor(t));
  const f = t - i;
  return vals[i] + (vals[i + 1] - vals[i]) * f;
}

/** Small-angle tangent (short series, arithmetic only), good to 1e-4 up to 0.5 rad. */
export function tanSmall(rad: number): number {
  const x2 = rad * rad;
  return rad * (1 + x2 * (1 / 3 + x2 * (2 / 15 + x2 * (17 / 315))));
}

export interface GlitterSkillEffects {
  /** The ladder value these were made from (0..1). */
  skill: number;
  /** Pour path wander in mm (0 at God-like). */
  wanderMm: number;
  /** Breath aim error in degrees (0 at God-like). */
  aimErrDeg: number;
  /** Largest slope (tan of the aim error) one breath leans by. */
  aimTan: number;
  /** Share of a breath's row the breath covers, 0..1 (1 at God-like). */
  puffCoverage: number;
  /** Chance a loose flake clings through one breath station, before the paper's factor. */
  clingP: number;
  /** Multiplier of every seam catch, 0.5..1. */
  seamCatch: number;
  /** How patchy the pour lies on the glue, 0..1 (0 at God-like). */
  patchiness: number;
  /** How strongly flakes land touching held neighbours, 0..1 (0 at God-like). Absent = 0. */
  cohesion?: number;
}

/** The effects at a ladder value: monotone in `skill` for every field (checked by the tests). */
export function glitterSkillEffects(skill: number): GlitterSkillEffects {
  const s = clamp01(Number.isFinite(skill) ? skill : 0.5);
  const human = beyondHumanScale(s);
  const physics = beyondPhysicsScale(s);
  const aimErrDeg = lerpKnots(AIM_ERR_DEG, Math.min(s, MASTER_LEVEL)) * human;
  const cov = lerpKnots(PUFF_COVERAGE, Math.min(s, MASTER_LEVEL));
  return {
    skill: s,
    wanderMm: lerpKnots(WANDER_MM, Math.min(s, MASTER_LEVEL)) * human,
    aimErrDeg,
    aimTan: tanSmall((aimErrDeg * Math.PI) / 180),
    puffCoverage: 1 - (1 - cov) * human,
    clingP: lerpKnots(CLING_P, Math.min(s, MASTER_LEVEL)) * physics,
    seamCatch: lerpKnots(SEAM_CATCH, s),
    patchiness: lerpKnots(PATCHINESS, Math.min(s, MASTER_LEVEL)) * human,
    cohesion: lerpKnots(COHESION, Math.min(s, MASTER_LEVEL)) * human,
  };
}

/**
 * "Daycare never blows towards you" (owner answer glitter-blow-direction): at the Daycare level a blow with a downward
 * part (S, SE, SW) is blown sideways instead, on the same side (S goes to the right). Every other level, and every
 * other direction, is as chosen. The result is what the action stores, so the recipe replays exactly. This is a
 * behaviour of the level, not a lock: the pad still offers all eight and says what Daycare does with them.
 */
export function blowDirForSkill(dirDeg: number, skill: number): { dir: number; changed: boolean } {
  if (nearestStop(skill).id !== 'daycare') return { dir: dirDeg, changed: false };
  const to: Partial<Record<BlowDir, BlowDir>> = { 135: 90, 180: 90, 225: 270 };
  const dir = to[dirDeg as BlowDir];
  if (dir !== undefined) return { dir, changed: true };
  // a free angle with a downward part (91 to 269 degrees) goes sideways on the same side, like its nearest pad direction
  if (dirDeg > 90 && dirDeg < 270 && dirDeg % 45 !== 0) return { dir: dirDeg < 180 ? 90 : 270, changed: true };
  return { dir: dirDeg, changed: false };
}

/** Paper under a flake changes how much it clings (design G-Q6). Index = `ClingClass`. */
export const CLING_CLASS_BARE = 0;
export const CLING_MULT: readonly number[] = [1, 1.5, 1.3, 1.2, 0.8, 0.5];
/** Tape: slippery, so a loose flake clings little, and an edge under or at it catches little (see `CATCH_MULT`). */
export const CLING_CLASS_TAPE = 5;
/**
 * How readily an edge of this material catches a flake, by the same index: fibrous papers hold flakes (tissue, cardboard,
 * watercolour), foil / vellum / glossy are smooth, tape is slippery and its low, sloped edge hardly holds any.
 */
export const CATCH_MULT: readonly number[] = [1, 1.3, 1.15, 1.25, 0.6, 0.08];
/** Paper type id -> cling class (tissue x1.5, watercolour x1.3, cardboard x1.2, foil / vellum / glossy x0.8, else x1). */
export function clingClassOfPaper(paperTypeId: string): number {
  switch (paperTypeId) {
    case 'tissue':
    case 'crepe':
    case 'washi':
      return 1;
    case 'watercolor':
    case 'watercolor-smooth':
    case 'watercolor-rough':
      return 2;
    case 'cardboard':
      return 3;
    case 'foil':
    case 'vellum':
    case 'glossy-photo':
      return 4;
    default:
      return 0;
  }
}
