import { printsOf, USED_WRINKLE, usualPrint } from './usedPrint';
import type { Layer, LookOverrides, PieceLook, Project, ProjectStyle } from './types';
import { applyMaterials } from './materials';
import { MEASURED_GREY_BOARD } from './measuredPaper';
import { getStyle } from './styles';
import { applyPieceDefaults, followsPieceDefaults } from './pieceDefaults';
import { applyTaskLevels, handSkill } from './tasks';
import { hashSeed } from '../util/random';

function mergeLook(base: PieceLook, o: LookOverrides | undefined): PieceLook {
  if (!o) return base;
  return {
    cut: { ...base.cut, ...stripUndef(o.cut) },
    paper: { ...base.paper, ...stripUndef(o.paper) },
    glue: { ...base.glue, ...stripUndef(o.glue) },
  };
}

function stripUndef<T extends object>(o: T | undefined): Partial<T> {
  if (!o) return {};
  const out: Partial<T> = {};
  for (const k of Object.keys(o) as (keyof T)[]) {
    if (o[k] !== undefined) out[k] = o[k];
  }
  return out;
}

/** The slice of a Project that decides a piece's look (callers pass the whole project so every field flows). */
export type LookProjectInput = Pick<Project, 'styleId' | 'pieceDefaults' | 'sheets' | 'burnedAs' | 'foldedAs' | 'easedAs' | 'printedAs' | 'tracedAs' | 'crackedAs' | 'rubbedAs' | 'measuredAs'> & Partial<Pick<Project, 'id' | 'finish'>>;

/**
 * Effective look of a layer. THE ORDER OF THE STEPS (one place; a later step wins; the maker mixer adds its step
 * between 3 and 4):
 *   1. the style's look
 *   2. the style's per-kind look (lookByKind)
 *   3. the project's piece defaults (skill, glue type; Loose until fixed on a dry-start card), for kinds image, text and shape only
 *   4. the layer's own overrides (layer.look)
 *   5. the levels single tasks have of their own (model/tasks.ts), not over a skill set on the piece
 *   6. the grade of paper (the materials level) and glue (the gluing level) a hand of this skill works with
 *      (model/materials.ts), for the kinds of step 3 only and never over a field step 4 set; nothing at the skill the
 *      style was designed for
 * then the seed rule. Lettering takes a font suggestion between 3 and 4 in the builder and in the panel
 * (fonts/common.ts withDefaults, ui/panels/layerOps.ts effectiveLook), never over a field step 3 set.
 */
export function resolveLook(project: LookProjectInput, layer: Pick<Layer, 'kind' | 'look' | 'seed' | 'gluedAt' | 'drawV'> & { sticker?: unknown; usedV?: 1; pageV?: 1; coreV?: 1; fill?: unknown }, style?: ProjectStyle): PieceLook {
  const s = style ?? getStyle(project.styleId);
  let look = mergeLook(s.look, s.lookByKind?.[layer.kind]); // 1, 2
  const styleSkill = look.cut.skill;
  const follows = followsPieceDefaults(layer.kind);
  // (nobody has crumpled a new piece: with real folds (sheet/folds.ts) the styles' 0.03 to 0.06 showed as crinkles all over white paper)
  if (project.easedAs && follows && look.paper.wrinkle <= 0.06) look = { ...look, paper: { ...look.paper, wrinkle: Math.round((look.paper.wrinkle / 3) * 1000) / 1000 } };
  if (follows) look = applyPieceDefaults(look, project.pieceDefaults, layer.gluedAt !== undefined); // 3
  look = mergeLook(look, layer.look); // 4
  if (follows) look = applyTaskLevels(look, project.pieceDefaults?.tasks, layer.kind, layer.look.cut?.skill !== undefined); // 5
  if (follows) look = applyMaterials(look, handSkill(look, 'materials'), styleSkill, layer.look, !!layer.sticker, !!project.easedAs, handSkill(look, 'gluing')); // 6
  // Seed: style seed is a placeholder; a layer without explicit cut seed uses its own seed.
  if (layer.look.cut?.seed === undefined) look = { ...look, cut: { ...look.cut, seed: layer.seed } };
  if (project.burnedAs && look.cut.tool === 'burned') look = { ...look, cut: { ...look.cut, eaten: true, ...(project.burnedAs >= 3 ? { held: true as const } : {}) } };
  // (3 is 2 with what hangs by a hair coming off a scissors cut, 4 is 3 cut as a real hand cuts)
  const d = layer.drawV ?? 0;
  if (d >= 2) look = { ...look, cut: { ...look.cut, v: 2, ...(d >= 3 ? { tagsFall: true as const } : {}), ...(d >= 4 ? { handCut: true as const } : {}), ...(d >= 5 ? { lips: true as const } : {}), ...(d >= 7 ? { steered: true as const, unevenRim: true as const } : {}), ...(d >= 9 ? { smallRound: true as const } : {}), ...(d >= 10 ? { snipJoins: d >= 11 ? (2 as const) : (true as const) } : {}), ...(d >= 12 ? { clumsyJoins: true as const } : {}), ...(d >= 13 ? { roundByHand: true as const } : {}) }, glue: { ...look.glue, v: d >= 8 ? 3 : 2 } };
  // (5: what a clumsy hand's cut shows lies where paper would have it: cut/lips.ts, cut/templateLine.ts)
  if (d >= 5) look = { ...look, paper: { ...look.paper, template: true } };
  // (6 is 5 shaded with the grain it is cut with: build/oneGrain.ts; 7 is 6 with curves cut by a hand that steers, cut/steered.ts, and a rim that comes and goes, model/rimWander.ts; 8 is 7 with the glue stick put on by a hand, glue/stickHand.ts; 9 is 8 with small rounds cut round, cut/smallRound.ts; 10 is 9 with patterned scissors whose joins show, cut/snipJoins.ts; 11 is 10 with the blades set in again in the last tooth, cut/seatedJoins.ts; 12 is 11 with a clumsy hand's snips that meet as scissors can make them, cut/clumsyJoins.ts; 13 is 12 with curves for which a clumsy hand turns the sheet, cut/roundByHand.ts)
  if (d >= 6) look = { ...look, paper: { ...look.paper, oneGrain: true } };
  // (11 is 10 with patterned scissors whose cuts go on from each other, cut/seatedJoins.ts, and with threads of hot glue drawn out of the melt, glue/strings/)
  if (d >= 11 && follows && look.glue.type === 'hot-glue') look = { ...look, glue: { ...look.glue, threadV: 1 } };
  // (gift wrap was round something before this: words, and a few creases, where nothing else was chosen)
  const print = look.paper.used === undefined ? usualPrint(look.paper.type, layer) : undefined;
  if (print && printsOf(look.paper.type, layer.kind).includes(print)) look = { ...look, paper: { ...look.paper, used: print, ...(print !== 'page' && layer.look.paper?.wrinkle === undefined ? { wrinkle: Math.max(USED_WRINKLE, look.paper.wrinkle) } : {}) } };
  if (look.paper.used === 'plain' || (look.paper.used && !printsOf(look.paper.type, layer.kind).includes(look.paper.used))) { const { used: _none, ...paper } = look.paper; look = { ...look, paper }; }
  if (look.paper.used) look = { ...look, paper: { ...look.paper, usedRoll: hashSeed(project.id ?? '', look.paper.used, JSON.stringify(layer.fill ?? null), 'roll') } };
  if (layer.coreV) {
    // (the cut side shows where the blades leaned, cut/lean.ts; and a worn piece has lost print at its corners and creases, build/rubbed.ts. Of the card's Handling only whether it was
    //  handled at all: how much must not build every piece anew while its slider is dragged)
    const rub: 1 | 2 = (project.finish?.handling ?? 0) > 0.01 ? 2 : 1;
    look = { ...look, cut: { ...look.cut, leans: true }, ...(!layer.sticker && !look.paper.clearFilm ? { paper: { ...look.paper, rub, ...(project.crackedAs === 2 ? { splits: 1 as const } : {}), ...(project.rubbedAs ? { edged: 1 as const } : {}) } } : {}) };
  }
  if (project.foldedAs) look = { ...look, paper: { ...look.paper, folds: project.foldedAs } };
  if (project.tracedAs) look = { ...look, paper: { ...look.paper, remains: true } };
  if (project.printedAs) look = { ...look, paper: { ...look.paper, homeInk: true } };
  // (grey board as measured: lighter and warmer, unless somebody chose a colour)
  if (project.measuredAs && look.paper.type === 'greyboard' && !look.paper.tint) look = { ...look, paper: { ...look.paper, tint: MEASURED_GREY_BOARD } };
  if (look.paper.type === 'handmade' && look.paper.sheetId) {
    const sheet = project.sheets?.list.find((h) => h.id === look.paper.sheetId);
    if (sheet) look = { ...look, paper: { ...look.paper, sheet } };
  }
  return look;
}

/** The paper of the card itself, with the card's mark for its wrinkles. */
export const cardPaperOf = (p: Pick<Project, 'background' | 'foldedAs'>): Project['background']['paper'] =>
  p.foldedAs && !p.background.paper.folds ? { ...p.background.paper, folds: p.foldedAs } : p.background.paper;

/** Which look fields the layer overrides (for UI "reset to style" affordances). */
export function isOverridden(layer: Layer, section: keyof LookOverrides, field: string): boolean {
  const sec = layer.look[section] as Record<string, unknown> | undefined;
  return !!sec && sec[field] !== undefined;
}
