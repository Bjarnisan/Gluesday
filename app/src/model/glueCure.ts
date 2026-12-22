/**
 * A simple glue cure model (docs/REQUIREMENTS.md DOC-088) and the tear-through risk of a lift (DOC-098). Pure.
 *
 * Cure: each glue takes a set time to dry (PVA minutes, glue stick half a minute, hot glue seconds, tape and foam none,
 * rubber cement contact-dries). `cureFraction` runs 0 (just glued) .. 1 (set). Fresh wet glue lifts clean; dried glue grips
 * and tears fibres, so a peel mark made early is weaker and smaller (`peelStrength`, a 0.4..1 multiplier).
 */
import type { GlueTypeId, PaperType } from './types';
import { TASKS, taskSkill } from './skillTasks';

/** Seconds a glue needs to set (0 = it grips at once). Tunable. */
export const SET_SECONDS: Record<GlueTypeId, number> = {
  stitched: 0,
  none: 0,
  'glue-stick': 30,
  pva: 600,
  'rubber-cement': 120,
  spray: 20,
  'glitter-glue': 600,
  'hot-glue': 5,
  'foam-pads': 0,
  'tape-corners': 0,
};

/** Share of the full peel strength a fresh, wet join has (a piece lifted at once still leaves a faint mark). */
export const WET_PEEL = 0.4;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);

/** 0 just glued .. 1 fully set. Instant glues are always 1; a bad age counts as set. */
export function cureFraction(glue: GlueTypeId, ageSeconds: number): number {
  const set = SET_SECONDS[glue] ?? 0;
  if (!(set > 0)) return 1;
  if (!Number.isFinite(ageSeconds)) return 1;
  return clamp01(ageSeconds / set);
}

/** Multiplier 0.4..1 for the strength of a peel mark made `ageSeconds` after gluing (1 = set glue, or an instant one). */
export function peelStrength(glue: GlueTypeId, ageSeconds: number): number {
  return WET_PEEL + (1 - WET_PEEL) * cureFraction(glue, ageSeconds);
}

/** Seconds until a glue laid `ageSeconds` ago has set (0 when set). */
export const secondsToSet = (glue: GlueTypeId, ageSeconds: number): number => Math.max(0, (SET_SECONDS[glue] ?? 0) - (Number.isFinite(ageSeconds) ? Math.max(0, ageSeconds) : Infinity));

/**
 * The status line for pieces just glued: 'Glue is setting on 7 pieces: about 3 min'; '' when every glue is instant.
 * `glues` = the glue of each piece just glued down.
 */
export function settingSummary(glues: readonly GlueTypeId[]): string {
  const slow = glues.filter((g) => (SET_SECONDS[g] ?? 0) > 0);
  if (!slow.length) return '';
  const secs = Math.max(...slow.map((g) => SET_SECONDS[g]));
  const when = secs < 60 ? `${Math.round(secs)} s` : `${Math.max(1, Math.round(secs / 60))} min`;
  return `Glue is setting on ${slow.length} ${slow.length === 1 ? 'piece' : 'pieces'}: about ${when}`;
}

/** How firmly each glue holds (0..1) when set; tape and foam come off easily, hot glue and PVA do not. */
const GRIP: Record<GlueTypeId, number> = {
  stitched: 1,
  none: 0,
  'glue-stick': 0.35,
  pva: 0.9,
  'rubber-cement': 0.5,
  spray: 0.2,
  'glitter-glue': 0.6,
  'hot-glue': 1,
  'foam-pads': 0.15,
  'tape-corners': 0.4,
};
/** How firmly a glue laid `ageSeconds` ago holds, 0..1: a third of its strength while it is wet, all of it once set. */
export const glueGrip = (glue: GlueTypeId, ageSeconds: number): number => (GRIP[glue] ?? 0) * (0.3 + 0.7 * cureFraction(glue, ageSeconds));

/**
 * How much of the worst damage a peel by this hand does, 1 (clumsiest) .. 0 (God-like): the rate of the 'tidy.peel'
 * fault over its rate for a hand with no ability (model/skillTasks.ts, docs/SKILL_MODEL.md C.21).
 */
export function peelDamage(skill: number, fault: 'skinnedPaper' | 'residue' = 'skinnedPaper'): number {
  return clamp01(taskSkill(clamp01(skill), 'tidy.peel').faults[fault].rate / TASKS['tidy.peel'].faults[fault].rate.worst);
}

/**
 * Risk 0..1 that lifting a piece tears through the paper: strong glue, thin or soft paper and a clumsy hand all raise it.
 * 0 for Loose. `paper` is the piece's paper type; `skill` the ladder value 0..1; `clumsy` 0..1 how hard the hand pulls.
 */
export function tugRisk(paper: Pick<PaperType, 'stiffness' | 'edgeFuzz'>, glue: GlueTypeId, skill: number, clumsy = peelDamage(skill)): number {
  const grip = GRIP[glue] ?? 0;
  if (grip <= 0) return 0;
  const stiff = clamp01(paper.stiffness);
  const fuzz = clamp01(paper.edgeFuzz);
  const weak = clamp01(1 - stiff * 0.7 + fuzz * 0.2);
  return Math.round(clamp01(grip * weak * (0.4 + 0.6 * clumsy) * 1.15) * 1000) / 1000;
}

/** A glued piece is worth a warning badge above this tear-through risk. */
export const TUG_BADGE_RISK = 0.5;
