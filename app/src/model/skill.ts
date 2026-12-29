/**
 * The one shared skill ladder (the user's named levels, 2026-12-18; cut to five evenly spaced levels the same day).
 * Every skill value the user sees or stores (look.cut.skill, the planned maker skill mixer, the cutting mat) is a
 * LADDER value: 0 = Daycare .. 1 = God-like. Rename a level here, in one place.
 *
 * Skill sets how well things are made AND the quality of the materials and kit used (paper uniformity, print
 * quality, glue grade, blade sharpness, laser setup), never which paper, glue or tool is allowed.
 *
 * The physical generators are calibrated on the hand-precision study's RESEARCH index (0 = Daycare hand .. 1 = expert):
 * r = ladderToResearch(s), converted once where a value leaves the model (cut/index.ts).
 *
 * God-like means NO mistakes and slightly better than the tool physically allows (the user: "God like means no
 * mistakes. It should be slightly better than what is physically possible for a given tool. It's meant to be
 * G O D god-like"):
 *   - beyondHumanScale takes gross mistakes and hand jitter from a Master paper artist's level (x1 at 0.75) down to
 *     none (x0 at 1);
 *   - beyondPhysicsScale takes the tool's PHYSICAL limits (smallest curve radius or detail a blade can follow, kerf
 *     and char width, fibre wander of a tear, grain deflection, laser registration...) to GOD_LIKE_PHYSICS (x0.75)
 *     at 1, so God-like slightly beats what is physically possible.
 * What a tool's edge IS stays recognisable (a torn edge still shows fibres, a burned one char): impossibly
 * precise, never a vector outline.
 *
 * Source: the contact design's contract section 3 (contact design notes, not in repo), with God-like
 * changed to "no mistakes at all, slightly better than physically possible".
 */

export type SkillStopId = 'daycare' | 'kindergarten' | 'weekend' | 'master' | 'god';

export interface SkillStop {
  id: SkillStopId;
  name: string;
  /** Ladder value 0..1. */
  value: number;
  /** One line for tooltips. */
  description: string;
}

/** Five named levels, evenly spaced (the user: "There are too many names for skill levels. Drop half of them"). */
export const SKILL_LADDER: readonly SkillStop[] = [
  { id: 'daycare', name: 'Daycare', value: 0, description: 'Very young hands: chops and tears more than cuts, cheap thin paper, a streaky print, glue everywhere.' },
  { id: 'kindergarten', name: 'Kindergarten', value: 0.25, description: 'Age 5: follows a thick line with big wobbles, uneven burns and folds, whatever paper is at hand, far too much glue.' },
  { id: 'weekend', name: 'Weekend crafter', value: 0.5, description: 'An ordinary adult with decent supplies: neat enough, the odd slip and lifted corner.' },
  { id: 'master', name: 'Master paper artist', value: 0.75, description: 'The best real hands with the best materials: fine detail, invisible seams, almost perfect.' },
  { id: 'god', name: 'God-like', value: 1, description: 'No mistakes at all: slightly better than the tool and materials physically allow, yet still visibly paper and glue.' },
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
 * Research anchors placed by WHO is cutting (hand-precision research notes, not in repo):
 * research 0 = Daycare; 0.25 = age 5 = Kindergarten; 0.75 = ordinary adult = Weekend crafter;
 * 1 = expert = Master paper artist. God-like keeps research 1 plus beyondHumanScale / beyondPhysicsScale.
 */
export const RESEARCH_KNOTS: readonly (readonly [number, number])[] = [
  [0, 0], [0.25, 0.25], [0.5, 0.75], [0.75, 1], [1, 1],
];
/** Ladder value of the best real human (research 1). Above it the beyond-human ramps run. */
export const MASTER_LEVEL = 0.75;
declare const RESEARCH: unique symbol;
/**
 * A value on the research scale. A plain number (a ladder value, look.cut.skill) does not fit where one is asked for: ladderToResearch
 * makes it. The other way round the compiler does not help: a Research is a number too.
 */
export type Research = number & { readonly [RESEARCH]: true };
export const ladderToResearch = (s: number): Research => piecewise(RESEARCH_KNOTS, clamp01(s)) as Research;
/** For a number that is on the research scale already (a table of the study, a value kept from an earlier conversion): 0..1. */
export const asResearch = (r: number): Research => clamp01(r) as Research;
/** Inverse on the strictly increasing part (research 1 -> 0.75, Master paper artist). */
export function researchToLadder(r: Research): number {
  const inv = RESEARCH_KNOTS.slice(0, 4).map(([s, rr]) => [rr, s] as const);
  return piecewise(inv, clamp01(r));
}
/**
 * God-like: gross mistakes and hand jitter times this. 1 up to Master paper artist (0.75), 0 at God-like (1): no
 * mistakes at all.
 */
export const beyondHumanScale = (s: number): number => 1 - smoothstep(MASTER_LEVEL, 1, clamp01(s));
/** How much of a small child's way of doing things is left: 1 at Daycare, 0 from Kindergarten (0.25) up. */
export const childScale = (s: number): number => 1 - clamp01(s / 0.25);
/** The tool's physical limits at God-like, as a fraction of what is physically possible ("slightly better"). */
export const GOD_LIKE_PHYSICS = 0.75;
/**
 * The tool's and material's PHYSICAL limits (minimum radius/detail, kerf, char width, tear fibre wander, grain
 * deflection, laser registration, paper thickness variation, print resolution...) times this: 1 up to Master paper
 * artist (0.75), GOD_LIKE_PHYSICS at God-like (1).
 */
export const beyondPhysicsScale = (s: number): number => 1 - (1 - GOD_LIKE_PHYSICS) * smoothstep(MASTER_LEVEL, 1, clamp01(s));
/** Converts a pre-ladder (research-indexed) skill to the ladder. */
export const convertStyleSkill = (research: number): number => round2(researchToLadder(asResearch(research)));

export function nearestStop(v: number): SkillStop {
  let best: SkillStop = SKILL_LADDER[0];
  for (const s of SKILL_LADDER) if (Math.abs(s.value - v) < Math.abs(best.value - v) - 1e-9) best = s;
  return best;
}
/** The names of the lowest and highest level: the labels under the ends of a skill slider (the one source for them). */
export const SKILL_END_NAMES: [string, string] = [SKILL_LADDER[0].name, SKILL_LADDER[SKILL_LADDER.length - 1].name];
/** What a skill slider does, said under it: "Skill" alone does not tell a newcomer that this is the messy slider. */
export const SKILL_WORDS = 'Left: messy and wobbly. Right: neat.';
/** Nearest stop name (ties go to the lower stop). */
export const skillName = (v: number): string => nearestStop(v).name;
/** "Weekend crafter +" between stops (|v - stop| >= 0.03), the bare name on a stop. */
export function skillLabel(v: number): string {
  const s = nearestStop(v);
  const d = q100(v) - q100(s.value);
  return d >= 3 ? `${s.name} +` : d <= -3 ? `${s.name} −` : s.name;
}
/** "Weekend crafter · 50". */
export const formatSkill = (v: number): string => `${skillLabel(v)} · ${q100(v)}`;
