/**
 * The Materials channel of the skill ladder (ledger SKL-46..SKL-49, PAP-43/44): skill also sets the QUALITY of the
 * paper, glue and blades used, never WHICH paper, glue or tool. Pure, deterministic, no randomness, imports only
 * ./papers and cut/scale (bladeSharpnessFor).
 *
 * One number drives everything: quality q = the ladder value (0 Daycare .. 1 God-like), so every effect is monotone in
 * skill. Each effect is `worst x (1 - q)` on top of the IDEAL value: God-like (q = 1) adds exactly nothing (the ideal is
 * the current default), Daycare adds the full worst case.
 *
 * What it feeds (all existing parameters, no new shader, no new stored field; derive, never store):
 *   - paper: thickness factor, extra wrinkle (curl / cockle tendency), extra aging, extra show-through;
 *     `evenness` (1 = uniform formation) is derived for the renderer to read later (not consumed yet);
 *   - glue: extra mess, amount, lift (hot glue runs cooler, so a little more); `tack` (1 = full grab);
 *   - blade: sharpness, taken from cut/scale.ts bladeSharpnessFor (the one existing sharpness source) -- NOT a second
 *     roughness: the skill that already drives errors (cut roughness, gross mistakes) is not counted twice.
 * Applying to a look NEVER overrides a field the owner (or the piece) chose explicitly.
 */
import type { GlueTypeId, LookOverrides, PieceLook } from './types';
import { bladeSharpnessFor } from '../cut/scale';
import { getPaperType } from './papers';

/** Bump when the curves change (so a later reader can tell which table a derived default came from). */
export const MATERIALS_VERSION = 1;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const r3 = (v: number): number => Math.round(v * 1000 + 1e-6) / 1000;

export interface Materials {
  version: number;
  /** Quality 0..1 (= the clamped ladder value; NaN counts as Weekend crafter). */
  quality: number;
  paper: {
    /** Times the paper type's own thickness (cheap paper is thinner): 0.7 .. 1. */
    thicknessFactor: number;
    /** 1 = uniform formation and thickness; low = cloudy, thin spots. */
    evenness: number;
    /** Added to paper.wrinkle (curl and cockle tendency). */
    wrinkleAdd: number;
    /** Added to paper.aging (cheap stock yellows). */
    agingAdd: number;
    /** Added to paper.showThrough (thin paper shows what is behind). */
    showThroughAdd: number;
  };
  glue: {
    /** Added to glue.mess / amount / lift for a stick or paste; hot glue has `hotGlueExtra` times as much. */
    messAdd: number;
    amountAdd: number;
    liftAdd: number;
    /** 1 = full tack; cheap glue grabs slowly. Descriptive today (no consumer yet). */
    tack: number;
    /** Multiplier of the adds for hot glue (a cooler gun). */
    hotGlueExtra: number;
  };
  blade: {
    /** 0..1, 1 = razor: the existing cut/scale.ts bladeSharpnessFor value. */
    sharpness: number;
  };
}

/** The worst case (Daycare) of every add. */
export const MATERIALS_WORST = {
  thicknessLoss: 0.3,
  evennessLoss: 0.8,
  wrinkleAdd: 0.12,
  agingAdd: 0.1,
  showThroughAdd: 0.15,
  messAdd: 0.3,
  amountAdd: 0.25,
  liftAdd: 0.2,
  tackLoss: 0.5,
  hotGlueExtra: 1.3,
} as const;

export function materialsOf(ladderSkill: number): Materials {
  const q = clamp01(Number.isFinite(ladderSkill) ? ladderSkill : 0.5);
  const w = 1 - q;
  const W = MATERIALS_WORST;
  return {
    version: MATERIALS_VERSION,
    quality: r3(q),
    paper: {
      thicknessFactor: r3(1 - W.thicknessLoss * w),
      evenness: r3(1 - W.evennessLoss * w),
      wrinkleAdd: r3(W.wrinkleAdd * w),
      agingAdd: r3(W.agingAdd * w),
      showThroughAdd: r3(W.showThroughAdd * w),
    },
    glue: {
      messAdd: r3(W.messAdd * w),
      amountAdd: r3(W.amountAdd * w),
      liftAdd: r3(W.liftAdd * w),
      tack: r3(1 - W.tackLoss * w),
      hotGlueExtra: r3(1 + (W.hotGlueExtra - 1) * w),
    },
    blade: { sharpness: r3(bladeSharpnessFor(q)) },
  };
}

/** Glue types with no adhesive mess of their own (nothing to be cheap about). */
const NO_MESS: ReadonlySet<GlueTypeId> = new Set<GlueTypeId>(['none']);

/**
 * The look of a NEW piece at `ladderSkill`: `look` (the style's ideal values) with the material grade laid over it.
 * `own` lists what the owner or piece chose explicitly (LookOverrides): those fields are left exactly as they are, so a
 * chosen paper type or thickness is never replaced. Returns `look` itself when nothing changes (God-like).
 */
export function applyMaterials(look: PieceLook, ladderSkill: number, own?: LookOverrides): PieceLook {
  const m = materialsOf(ladderSkill);
  const op = own?.paper ?? {};
  const og = own?.glue ?? {};
  const paper = { ...look.paper };
  const glue = { ...look.glue };
  // an explicitly chosen paper TYPE or thickness is the owner's: its thickness is never graded (grade the style's own)
  if (op.thicknessMm === undefined && op.type === undefined && m.paper.thicknessFactor !== 1) {
    const base = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm;
    paper.thicknessMm = r3(base * m.paper.thicknessFactor);
  }
  if (op.wrinkle === undefined) paper.wrinkle = r3(clamp01(paper.wrinkle + m.paper.wrinkleAdd));
  if (op.aging === undefined) paper.aging = r3(clamp01(paper.aging + m.paper.agingAdd));
  if (op.showThrough === undefined && m.paper.showThroughAdd !== 0) {
    const base = paper.showThrough ?? getPaperType(paper.type).showThrough;
    paper.showThrough = r3(clamp01(base + m.paper.showThroughAdd));
  }
  if (!NO_MESS.has(glue.type)) {
    const k = glue.type === 'hot-glue' ? m.glue.hotGlueExtra : 1;
    if (og.mess === undefined) glue.mess = r3(clamp01(glue.mess + m.glue.messAdd * k));
    if (og.amount === undefined) glue.amount = r3(clamp01(glue.amount + m.glue.amountAdd * k));
    if (og.lift === undefined) glue.lift = r3(clamp01(glue.lift + m.glue.liftAdd * k));
  }
  const same = paper.thicknessMm === look.paper.thicknessMm && paper.wrinkle === look.paper.wrinkle && paper.aging === look.paper.aging && paper.showThrough === look.paper.showThrough && glue.mess === look.glue.mess && glue.amount === look.glue.amount && glue.lift === look.glue.lift;
  return same ? look : { cut: look.cut, paper, glue };
}

/** Plain words for what a skill level gives you (one line each; shown under the skill slider). */
export function materialsLines(ladderSkill: number): { paper: string; glue: string; blades: string } {
  const q = clamp01(Number.isFinite(ladderSkill) ? ladderSkill : 0.5);
  const tier = q < 0.125 ? 0 : q < 0.375 ? 1 : q < 0.625 ? 2 : q < 0.875 ? 3 : 4;
  const paper = ['Cheap, thin paper that curls and cockles.', 'Thin, whatever paper is at hand.', 'Decent craft paper.', 'Thick, even, archival stock.', 'Flawless stock.'][tier]!;
  const glue = ['Cheap glue: messy, slow to grab.', 'Cheap glue: messy, a bit slow to grab.', 'Ordinary glue, the odd smear.', 'Good glue, even and clean.', 'The best glue, perfectly even.'][tier]!;
  const blades = ['Blunt safety scissors.', 'Dull scissors.', 'Decent scissors.', 'Fresh, sharp blades.', 'Perfect blades.'][tier]!;
  return { paper, glue, blades };
}
