/**
 * The one shared skill ladder (the user's named levels, 2026-12-18). Every skill value the user sees or
 * stores (look.cut.skill, the planned maker skill mixer, the cutting mat) is a LADDER value:
 * 0 = Daycare .. 1 = God-like. Rename a level here, in one place.
 *
 * The physical generators are calibrated on the hand-precision study's RESEARCH index (0 = toddler .. 1 = expert):
 * r = ladderToResearch(s), converted once where a value leaves the model (cut/index.ts).
 *
 * God-like means NO mistakes and slightly better than the tool physically allows (the user: "God like means no
 * mistakes. It should be slightly better than what is physically possible for a given tool. It's meant to be
 * G O D god-like"):
 *   - beyondHumanScale takes gross mistakes and hand jitter from a Master paper artist's level (x1 at 0.9) down to
 *     none (x0 at 1);
 *   - beyondPhysicsScale takes the tool's PHYSICAL limits (smallest curve radius or detail a blade can follow, kerf
 *     and char width, fibre wander of a tear, grain deflection, laser registration...) to GOD_LIKE_PHYSICS (x0.75)
 *     at 1, so God-like slightly beats what is physically possible.
 * What a tool's edge IS stays recognisable (a torn edge still shows fibres, a burned one char): impossibly
 * precise, never a vector outline.
 *
 * Source: the contact design's contract section 3 (scratchpad contactdesign/final/contract.ts), with God-like
 * changed from "x0.5, never zero" to "as perfect as possible".
 */

export type SkillStopId = 'daycare' | 'preschool' | 'kindergarten' | 'elementary' | 'middle' | 'weekend' | 'regular' | 'engineer' | 'master' | 'god';

export interface SkillStop {
  id: SkillStopId;
  name: string;
  /** Ladder value 0..1. */
  value: number;
  /** Short text for narrow chip rows (the full name goes in the tooltip). */
  chip: string;
  /** One line for tooltips. */
  description: string;
}

export const SKILL_LADDER: readonly SkillStop[] = [
  { id: 'daycare', name: 'Daycare', value: 0, chip: 'Daycare', description: 'Age 1-3: chops and tears more than cuts; glue everywhere.' },
  { id: 'preschool', name: 'Preschool', value: 0.12, chip: 'Presch.', description: 'Age 3-4: chops roughly along, skips small details.' },
  { id: 'kindergarten', name: 'Kindergarten', value: 0.24, chip: 'Kinder.', description: 'Age 5: follows a thick line with big wobbles; far too much glue.' },
  { id: 'elementary', name: 'Elementary school', value: 0.36, chip: 'Elem.', description: 'Age 7-8: stays within about a millimetre of the line; corners get rounded.' },
  { id: 'middle', name: 'Middle school', value: 0.48, chip: 'Middle', description: 'Age 11-13: careful when it matters, still rushes the corners.' },
  { id: 'weekend', name: 'Weekend crafter', value: 0.6, chip: 'Crafter', description: 'An ordinary adult: neat enough, the odd slip and lifted corner.' },
  { id: 'regular', name: 'Scrapbook club regular', value: 0.7, chip: 'Club', description: 'Crafts every week: clean cuts, tidy glue, the odd impatient press.' },
  { id: 'engineer', name: 'Paper engineer', value: 0.8, chip: 'Engineer', description: 'Designs pop-ups and paper mechanisms: cuts on the line, even glue, pressed flat.' },
  { id: 'master', name: 'Master paper artist', value: 0.9, chip: 'Master', description: 'Expert hands: fine detail and invisible seams, almost perfect.' },
  { id: 'god', name: 'God-like', value: 1, chip: 'God-like', description: 'No mistakes at all: slightly better than the tool physically allows, yet still visibly paper and glue.' },
];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const q100 = (v: number): number => Math.round(v * 100);
const round2 = (v: number): number => Math.round(v * 100) / 100;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Piecewise-linear lookup in sorted [x, y] knots (clamped at the ends). */
function piecewise(knots: readonly (readonly [number, number])[], x: number): number {
  if (x <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i];
    if (x <= x1) {
      const [x0, y0] = knots[i - 1];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return knots[knots.length - 1][1];
}

/**
 * Research anchors placed by WHO is cutting (scratchpad mechresearch/verify-hand-precision/report.md):
 * research 0.25 = age 5 = Kindergarten; 0.5 = age 7-8 = Elementary school; 0.75 = ordinary adult = Weekend crafter;
 * 1 = expert = Master paper artist. The other stops are interpolated; God-like keeps research 1 plus beyondHumanScale.
 */
export const RESEARCH_KNOTS: readonly (readonly [number, number])[] = [
  [0, 0], [0.12, 0.12], [0.24, 0.25], [0.36, 0.5], [0.48, 0.62], [0.6, 0.75], [0.7, 0.83], [0.8, 0.92], [0.9, 1], [1, 1],
];
export const ladderToResearch = (s: number): number => piecewise(RESEARCH_KNOTS, clamp01(s));
/** Inverse on the strictly increasing part (research 1 -> 0.9, Master paper artist). */
export function researchToLadder(r: number): number {
  const inv = RESEARCH_KNOTS.slice(0, 9).map(([s, rr]) => [rr, s] as const);
  return piecewise(inv, clamp01(r));
}
/**
 * God-like: gross mistakes and hand jitter times this. 1 up to Master paper artist (0.9), 0 at God-like (1): no
 * mistakes at all.
 */
export const beyondHumanScale = (s: number): number => 1 - smoothstep(0.9, 1, clamp01(s));
/** The tool's physical limits at God-like, as a fraction of what is physically possible ("slightly better"). */
export const GOD_LIKE_PHYSICS = 0.75;
/**
 * The tool's PHYSICAL limits (minimum radius/detail, kerf, char width, tear fibre wander, grain deflection, laser
 * registration...) times this: 1 up to Master paper artist (0.9), GOD_LIKE_PHYSICS at God-like (1).
 */
export const beyondPhysicsScale = (s: number): number => 1 - (1 - GOD_LIKE_PHYSICS) * smoothstep(0.9, 1, clamp01(s));
/** Converts a pre-ladder (research-indexed) skill to the ladder. */
export const convertStyleSkill = (research: number): number => round2(researchToLadder(research));

export function nearestStop(v: number): SkillStop {
  let best: SkillStop = SKILL_LADDER[0];
  for (const s of SKILL_LADDER) if (Math.abs(s.value - v) < Math.abs(best.value - v) - 1e-9) best = s;
  return best;
}
/** Nearest stop name (ties go to the lower stop). */
export const skillName = (v: number): string => nearestStop(v).name;
/** "Weekend crafter +" between stops (|v - stop| >= 0.02), the bare name on a stop. */
export function skillLabel(v: number): string {
  const s = nearestStop(v);
  const d = q100(v) - q100(s.value);
  return d >= 2 ? `${s.name} +` : d <= -2 ? `${s.name} −` : s.name;
}
/** "Paper engineer · 80". */
export const formatSkill = (v: number): string => `${skillLabel(v)} · ${q100(v)}`;
/** The ladder as slider stop chips: short text, full name and description as the tooltip. */
export const SKILL_CHIPS: { label: string; value: number; hint: string }[] = SKILL_LADDER.map((s) => ({ label: s.chip, value: s.value, hint: `${s.name}: ${s.description}` }));
