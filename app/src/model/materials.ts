/**
 * The Materials channel of the skill ladder (ledger SKL-46..SKL-49, PAP-43/44): skill also sets the QUALITY of the
 * paper and glue used, never WHICH paper, glue or tool. Pure, deterministic, no randomness, imports only ./papers and ./skill.
 *
 * Two parts:
 *   materialsOf(skill)   the grade at a ladder level, as steps away from what a Weekend crafter works with (the default
 *                        style is made by one, so there every step is 0).
 *   applyMaterials(...)  a look made by a hand of `skill`, given that the style itself was designed for a hand of
 *                        `styleSkill`: value + step(skill) - step(styleSkill). A style at its own skill is therefore
 *                        exactly the style, and turning the skill up or down moves away from it from there.
 * model/look.ts resolveLook applies it last, so a value stored on the piece always wins. Derived, never stored.
 *
 * The steps are the ones the quick card already uses by hand (quick/composeCard.ts HAND, judged on pictures); a test keeps
 * the two equal. Blade sharpness has its own scale, read directly by the cutting tools (cut/scale.ts bladeSharpnessFor).
 * There is no "tack": a piece that was not held long enough shows as lift here and as a slide in model/skillTasks.ts press.down.
 */
import type { GlueParams, LookOverrides, PaperParams, PaperTypeId, PieceLook } from './types';
import { getPaperType } from './papers';
import { beyondHumanScale } from './skill';

/** Bump when the curves change (so a later reader can tell which table a derived value came from). */
export const MATERIALS_VERSION = 3;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const r3 = (v: number): number => Math.round(v * 1000 + 1e-6) / 1000;

export interface Materials {
  version: number;
  paper: {
    /** Times the paper type's own thickness (cheap paper is thinner): .82 .. 1. */
    thicknessFactor: number;
    /** 1 = uniform formation, thickness and colour; low = cloudy, thin spots, sheets that do not match. */
    evenness: number;
    /** Steps of paper.wrinkle (curl and cockle), paper.aging (cheap stock yellows) and paper.showThrough. */
    wrinkle: number;
    aging: number;
    showThrough: number;
    /** How badly pictures come out of the printer (paper.printFaults): 1 at Daycare, a clean print from Weekend crafter up. */
    printFaults: number;
  };
  /** Steps of glue.mess, glue.amount and glue.lift. */
  glue: { mess: number; amount: number; lift: number };
}

/** Every value at Daycare, Kindergarten, Weekend crafter, Master paper artist and God-like; straight lines between them. */
type Five = readonly [number, number, number, number, number];
const TABLE = {
  thicknessFactor: [0.82, 0.91, 1, 1, 1],
  evenness: [0.4, 0.7, 1, 1, 1],
  wrinkle: [0.28, 0.14, 0, -0.04, -0.06],
  // (on a card with the mark easedAs: with real folds (sheet/folds.ts) 0.34 on a piece nobody has crumpled was a piece crumpled all over)
  wrinkleEased: [0.12, 0.05, 0, -0.04, -0.06],
  aging: [0.1, 0.05, 0, 0, 0],
  showThrough: [0.1, 0.05, 0, 0, 0],
  printFaults: [1, 0.5, 0, 0, 0],
  mess: [0.75, 0.4, 0, -0.05, -0.05],
  // (never less than an even film: glue that does not reach the edge lets it lift, and more skill must not do that)
  amount: [0.45, 0.3, 0, 0, 0],
  lift: [0.39, 0.22, 0, -0.01, -0.03],
} as const satisfies Record<string, Five>;

function at(t: Five, skill: number): number {
  const x = clamp01(skill) * 4;
  const i = Math.min(3, Math.floor(x));
  return r3(t[i]! + (t[i + 1]! - t[i]!) * (x - i));
}

/** The grade at a ladder value (a number that is not one counts as Weekend crafter). */
export function materialsOf(ladderSkill: number): Materials {
  const s = Number.isFinite(ladderSkill) ? ladderSkill : 0.5;
  const v = (k: keyof typeof TABLE): number => at(TABLE[k], s);
  return {
    version: MATERIALS_VERSION,
    paper: { thicknessFactor: v('thicknessFactor'), evenness: v('evenness'), wrinkle: v('wrinkle'), aging: v('aging'), showThrough: v('showThrough'), printFaults: v('printFaults') },
    glue: { mess: v('mess'), amount: v('amount'), lift: v('lift') },
  };
}

/** What the default style's own glue mess adds to the steps above: with it, mess is an amount and not only a step. */
const DEFAULT_MESS = 0.05;

/**
 * Glue mess of a style's `v` when a hand better than the style's takes over. A mess is a mistake, not a look, so it shrinks in
 * proportion and is gone at God-like (a fixed step would leave a kindergarten style's crumbs on a God-like card).
 */
function tidier(v: number, skill: number, styleSkill: number): number {
  const was = DEFAULT_MESS + materialsOf(styleSkill).glue.mess;
  const is = DEFAULT_MESS + materialsOf(skill).glue.mess;
  return r3(v * (was > 0 ? is / was : 1) * beyondHumanScale(skill));
}

/** The least glue a skilled hand takes away to: under it the edges of a piece start to lift. */
const LEAST_AMOUNT = 0.5;

/**
 * `look` as a hand of `skill` makes it, when its values were chosen for a hand of `styleSkill`. `own` = what the piece itself
 * stores (already in `look`): those fields are left exactly as they are, and a paper type the owner picked keeps its own
 * thickness and show-through. A `readyMade` piece (a sticker) is printed vinyl with its own even film of glue at every level: only
 * how well its edges were rubbed down is the hand's (and a tidier hand leaves less of the style's mess round it). Returns `look` itself when nothing changes, always at `styleSkill`.
 */
export function applyMaterials(look: PieceLook, skill: number, styleSkill: number, own: LookOverrides = {}, readyMade = false, eased = false, gluing = skill): PieceLook {
  if (skill === styleSkill && gluing === styleSkill) return look;
  const a = materialsOf(styleSkill);
  const b = materialsOf(skill);
  const g = materialsOf(gluing);
  const paper: PaperParams = { ...look.paper };
  const glue: GlueParams = { ...look.glue };
  const op = own.paper ?? {};
  const og = own.glue ?? {};
  const step = (v: number, from: number, to: number): number => (from === to ? v : r3(clamp01(v + to - from)));
  if (og.lift === undefined && glue.type !== 'none') glue.lift = step(glue.lift, a.glue.lift, g.glue.lift);
  const messy = og.mess === undefined && glue.type !== 'none';
  if (messy && gluing > styleSkill) glue.mess = tidier(glue.mess, gluing, styleSkill);
  if (readyMade) return { ...look, paper, glue };
  if (op.wrinkle === undefined) paper.wrinkle = eased ? step(paper.wrinkle, at(TABLE.wrinkleEased, styleSkill), at(TABLE.wrinkleEased, skill)) : step(paper.wrinkle, a.paper.wrinkle, b.paper.wrinkle);
  if (op.aging === undefined) paper.aging = step(paper.aging, a.paper.aging, b.paper.aging);
  // no stock is better than the type it is sold as: these three only ever go down from the style's own
  if (op.type === undefined) {
    const type = getPaperType(paper.type);
    const thin = Math.min(1, b.paper.thicknessFactor / a.paper.thicknessFactor);
    if (op.thicknessMm === undefined && thin < 1) paper.thicknessMm = r3((paper.thicknessMm ?? type.thicknessMm) * thin);
    const through = b.paper.showThrough - a.paper.showThrough;
    if (op.showThrough === undefined && through > 0) paper.showThrough = r3(clamp01((paper.showThrough ?? type.showThrough) + through));
  }
  const even = Math.min(1, b.paper.evenness / a.paper.evenness);
  if (op.evenness === undefined && even < 1) paper.evenness = r3(even);
  const faults = b.paper.printFaults - a.paper.printFaults;
  if (op.printFaults === undefined && faults > 0) paper.printFaults = r3(clamp01((paper.printFaults ?? 0) + faults));
  if (glue.type !== 'none') {
    if (messy && gluing < styleSkill) glue.mess = step(glue.mess, a.glue.mess, g.glue.mess);
    if (og.amount === undefined) glue.amount = Math.max(step(glue.amount, a.glue.amount, g.glue.amount), Math.min(glue.amount, LEAST_AMOUNT));
  }
  return { ...look, paper, glue };
}

/**
 * The paper of a look whose type is changed after the grade was laid on (a font asks for construction paper): a thickness and
 * show-through that came from the old type are carried over to the new one, so the grade stays and the old type does not.
 */
export function retypePaper(paper: PaperParams, type: PaperTypeId, own: Partial<PaperParams> = {}): PaperParams {
  const from = getPaperType(paper.type);
  const to = getPaperType(type);
  const out: PaperParams = { ...paper, type };
  if (paper.thicknessMm !== undefined && own.thicknessMm === undefined) out.thicknessMm = r3((to.thicknessMm * paper.thicknessMm) / from.thicknessMm);
  if (paper.showThrough !== undefined && own.showThrough === undefined) out.showThrough = r3(clamp01(to.showThrough + paper.showThrough - from.showThrough));
  return out;
}

/** Plain words for what a skill level gives you (one line each; shown under the skill slider). */
export function materialsLines(ladderSkill: number): { paper: string; glue: string; blades: string } {
  const q = clamp01(Number.isFinite(ladderSkill) ? ladderSkill : 0.5);
  const tier = q < 0.125 ? 0 : q < 0.375 ? 1 : q < 0.625 ? 2 : q < 0.875 ? 3 : 4;
  const paper = ['Cheap, thin paper that curls and cockles.', 'Thin, whatever paper is at hand.', 'Decent craft paper.', 'Thick, even, archival stock.', 'Flawless stock.'][tier]!;
  const glue = ['Far too much glue, in blobs.', 'Too much glue, with smears.', 'Ordinary glue, the odd smear.', 'Good glue, even and clean.', 'The best glue, perfectly even.'][tier]!;
  const blades = ['Blunt safety scissors.', 'Dull scissors.', 'Decent scissors.', 'Fresh, sharp blades.', 'Perfect blades.'][tier]!;
  return { paper, glue, blades };
}
