/**
 * SKL-70: the hand-wander lookup tables per skill level for the non-scissors tools (knife, torn, burned, folded,
 * pinking, deckle, laser), kept in model/ as plain data keyed by the ONE ladder (model/skill.ts).
 *
 * "Wander" is the low-frequency drift of the hand off the line: its size (unevenMm, mm at a roughness factor of 1)
 * and its outward bias (unevenBias, 0..1; positive = cuts leave extra paper). The five rows per tool are the pre-v2
 * region tables (cut/toolRegion.ts legacyToolRegionParams, frozen by a golden test) evaluated at the five ladder
 * stops through ladderToResearch, with the beyond-human ramp (God-like: none) applied. They are the base values:
 * the caller multiplies by its roughness factor (roughFactor in cut/scale.ts) and its margin scale.
 *
 * Nothing reads these tables yet (toolRegion.ts still has its own copy of the numbers), so every render is
 * unchanged; wiring them in is the follow-up. Pure functions, no randomness.
 */
import type { CutToolId } from './types';
import { SKILL_LADDER, beyondHumanScale, ladderToResearch } from './skill';

export type WanderTool = Exclude<CutToolId, 'scissors'>;

export interface WanderRow {
  /** Size of the wander in mm at roughness factor 1, margin scale 1. */
  unevenMm: number;
  /** Outward bias 0..1. */
  unevenBias: number;
}

/** research 0 -> research 1 ends of each tool's wander (the legacy region lerps). */
const ENDS: Record<WanderTool, { mm: readonly [number, number]; bias: readonly [number, number] }> = {
  knife: { mm: [0.7, 0.04], bias: [0.6, 0] },
  torn: { mm: [2.5, 0.6], bias: [0.5, 0] },
  burned: { mm: [2.2, 0.5], bias: [0.5, 0] },
  folded: { mm: [1.5, 0.2], bias: [0, 0] },
  pinking: { mm: [2.2, 0.3], bias: [0.7, 0] },
  deckle: { mm: [2.2, 0.3], bias: [0.7, 0] },
  laser: { mm: [0, 0], bias: [0, 0] },
};

export const WANDER_TOOLS = Object.keys(ENDS) as WanderTool[];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

function buildRows(tool: WanderTool): readonly WanderRow[] {
  const e = ENDS[tool];
  return SKILL_LADDER.map((stop) => {
    const r = ladderToResearch(stop.value);
    const human = beyondHumanScale(stop.value);
    return { unevenMm: r4(lerp(e.mm[0], e.mm[1], r) * human), unevenBias: r4(lerp(e.bias[0], e.bias[1], r) * human) };
  });
}

/** One row per ladder stop (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like), per tool. */
export const WANDER_TABLE: Readonly<Record<WanderTool, readonly WanderRow[]>> = Object.fromEntries(
  WANDER_TOOLS.map((t) => [t, buildRows(t)]),
) as Record<WanderTool, readonly WanderRow[]>;

/** The wander of a tool at a ladder value 0..1: linear between the neighbouring stops (clamped at the ends). */
export function handWander(tool: WanderTool, ladder: number): WanderRow {
  const rows = WANDER_TABLE[tool];
  const v = ladder < 0 ? 0 : ladder > 1 ? 1 : ladder;
  for (let i = 1; i < SKILL_LADDER.length; i++) {
    const v1 = SKILL_LADDER[i].value;
    if (v <= v1) {
      const v0 = SKILL_LADDER[i - 1].value;
      const t = v1 === v0 ? 1 : (v - v0) / (v1 - v0);
      return { unevenMm: lerp(rows[i - 1].unevenMm, rows[i].unevenMm, t), unevenBias: lerp(rows[i - 1].unevenBias, rows[i].unevenBias, t) };
    }
  }
  return rows[rows.length - 1];
}
