/**
 * Pure CPU contact helpers (GLU-032..043): how well a glued piece touches what is below it.
 * No DOM, no shader, no state. The pressing values are used by glueMap, gluePass, the renderer and the Look panel; the
 * contact fractions and contactLiftMm are not used yet. Skill is the 0..1 ladder (model/skill.ts).
 */
import { handSkill } from '../model/tasks';
import type { GlueTypeId, PaperType, PieceLook } from '../model/types';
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

/** The piece's pressing: its own explicit value (clamped 0..1), else the default of its maker's skill. */
export function effectivePressing(look: PieceLook): number {
  const { skill } = look.cut;
  const p = look.glue.pressing;
  return typeof p === 'number' && Number.isFinite(p) ? clamp01(p) : defaultPressing(skill);
}

/**
 * Multiplier on the squeeze-out / spread width of wet glue for an EXPLICIT pressing, relative to what the maker's default
 * pressing gives (so exactly 1 when pressing is absent or equal to the default: existing cards are untouched). Reads
 * glueSpreadMm; 1 where that is 0 (dry glue, God-like: only the laid width).
 */
export function pressingSpreadScale(look: PieceLook): number {
  const raw = look.glue.pressing;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  const { skill } = look.cut;
  const { type, amount } = look.glue;
  const base = glueSpreadMm(type, amount, skill);
  if (!(base > 0)) return 1;
  return glueSpreadMm(type, amount, skill, clamp01(raw)) / base;
}

/**
 * Multiplier on wet-through / cockle strength for an EXPLICIT pressing, relative to the default pressing. Uneven glue
 * (low glueEvenness) pools where pressed hard and soaks through; an even film does not care. Exactly 1 when pressing is
 * absent or equal to the default.
 */
export function pressingWetScale(look: PieceLook): number {
  const raw = look.glue.pressing;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  const { skill } = look.cut;
  const dp = defaultPressing(skill);
  const p = clamp01(raw);
  return Math.max(0.2, 1 + (1 - glueEvenness(skill)) * 0.8 * (p - dp) * (p === dp ? 0 : 1));
}

/**
 * How much the unglued edges and corners of a piece stand up (the 'Lifted edges' value, 0..1) after its pressing (GLU-035).
 * Unchanged when pressing is absent or the maker's own, for a loose piece, and for a card saved before pressing moved the
 * edges (no pressingV). Pressed less than the maker would, they stand up more; pressed all the way, they lie flat.
 */
export function pressedLift(look: PieceLook): number {
  const { pressing, pressingV, lift, type } = look.glue;
  const own = clamp01(lift);
  if (pressingV !== 2 || typeof pressing !== 'number' || !Number.isFinite(pressing) || type === 'none') return own;
  const dp = defaultPressing(handSkill(look, 'gluing')), p = clamp01(pressing);
  if (p < dp) return own + (1 - own) * 0.85 * ((dp - p) / dp);
  return p > dp ? own * (1 - (p - dp) / (1 - dp)) : own;
}

/**
 * How far (mm) the unglued stretches of a piece stand off the card because the contact left an air gap (GLU-035): the air
 * gap fraction times how much the paper wants to lift (the Lifted edges slider) and how limp it is. 0 for no glue. Not
 * used by bigSheetBow (it would move outputs at the default skills); for the later glue-build stage.
 */
export function contactLiftMm(look: PieceLook, paper: Pick<PaperType, 'stiffness'>): number {
  const { skill } = look.cut;
  const { type, lift } = look.glue;
  if (type === 'none') return 0;
  const gap = airGapFraction(type, paper, skill, look.glue.pressing);
  const limp = 1 - 0.6 * clamp01(paper.stiffness);
  return gap * (0.2 + 1.8 * clamp01(lift)) * limp;
}
