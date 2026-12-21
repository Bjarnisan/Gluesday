/**
 * Pure CPU contact helpers (GLU-032..043): how well a glued piece touches what is below it.
 * No DOM, no shader, no state. Not yet wired into glueMap/rasterize, so rendered output is unchanged;
 * these are the numbers the later glue-build stage reads. Skill is the 0..1 ladder (model/skill.ts).
 */
import type { GlueTypeId, PaperType } from '../model/types';
import { beyondHumanScale } from '../model/skill';
import { GLUE_WETNESS } from './glueMap';

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Pressing 0..1 a maker of this skill gives by default (Daycare barely presses, Weekend crafter about 0.7, Master 0.9+). */
export function defaultPressing(skill: number): number {
  const s = clamp01(skill);
  return Math.min(1, 0.35 + 1.3 * s * (1 - 0.3 * s));
}

/** Evenness 0..1 of the glue layer (strokes, spreading): rises with skill, 1 at Master and above. */
export function glueEvenness(skill: number): number {
  const s = clamp01(skill);
  return Math.min(1, 0.3 + 0.93 * s);
}

/**
 * Fraction (0..1) of the glued footprint that really touches the substrate. Pressing and evenness raise it; stiff paper
 * bridges small gaps so it contacts less. Glues with no wet film (foam, tape, hot glue) only touch at their pads: 0.35.
 */
export function contactAreaFraction(type: GlueTypeId, paper: Pick<PaperType, 'stiffness'>, skill: number, pressing?: number): number {
  if (type === 'none') return 0;
  const p = clamp01(pressing ?? defaultPressing(skill));
  const e = glueEvenness(skill);
  const stiff = clamp01(paper.stiffness);
  const base = (GLUE_WETNESS[type] ?? 0) > 0.04 ? 0.7 + 0.3 * e : 0.35;
  return clamp01(base * (0.6 + 0.4 * p) * (1 - 0.15 * stiff));
}

/** Air-gap fraction of the footprint: what contact leaves over. Exactly 1 - contactAreaFraction (none: 1). */
export function airGapFraction(type: GlueTypeId, paper: Pick<PaperType, 'stiffness'>, skill: number, pressing?: number): number {
  return 1 - contactAreaFraction(type, paper, skill, pressing);
}

/**
 * How far (mm) wet glue spreads sideways under pressure beyond its laid width: more pressing, wetter glue, thinner paper
 * and a clumsier hand (too much glue) spread it further. Dry adhesives spread nothing. God-like (beyondHumanScale 0) spreads
 * only the laid width, i.e. 0 extra.
 */
export function glueSpreadMm(type: GlueTypeId, amount: number, skill: number, pressing?: number): number {
  const wet = GLUE_WETNESS[type] ?? 0;
  if (!(wet > 0.04)) return 0;
  const p = clamp01(pressing ?? defaultPressing(skill));
  const a = clamp01(amount);
  const clumsy = 0.5 + (1 - clamp01(skill)) * beyondHumanScale(skill);
  return wet * (0.3 + 1.7 * a) * (0.5 + p) * clumsy * beyondHumanScale(skill);
}
