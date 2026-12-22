/**
 * EXPERIMENT (sound of paper): how many snips a cut takes. It runs the card's own scissors (cut/scissors.ts) over the outline,
 * at the piece's skill, and reads the count from the cut's data.
 */
import { planFromRings, scissorsCutPlan } from '../cut/scissors';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch } from '../cut/scale';
import { getPaperType } from '../model/papers';
import { getStyle } from '../model/styles';
import type { PaperTypeId, Vec2 } from '../model/types';
import { Rng } from '../util/random';

export interface CutData {
  snips: number;
  /** Length of everything cut, mm. */
  lengthMm: number;
  thickMm: number;
  /** Chewed places (blunt blades): the snips there stutter. */
  chews: number;
}

const PX = 10;

export function cutData(ringsMm: readonly (readonly (readonly [number, number])[])[], o: { skill: number; paper?: PaperTypeId; seed: number }): CutData {
  const paper = o.paper ?? 'printer';
  const look = structuredClone(getStyle('cartoon').look);
  look.paper.type = paper;
  look.cut = { ...look.cut, tool: 'scissors', skill: o.skill, marginMm: 0, seed: o.seed };
  const rings = ringsMm.map((r) => r.map(([x, y]): Vec2 => [x * PX, y * PX]));
  const plan = planFromRings(rings, { pxPerMm: PX, ladder: o.skill, marginMm: 0 });
  const thickMm = getPaperType(paper).thicknessMm ?? 0.1;
  const cut = scissorsCutPlan(plan, {
    pxPerMm: PX, skill: ladderToResearch(o.skill), ladder: o.skill, human: beyondHumanScale(o.skill), physics: beyondPhysicsScale(o.skill),
    rough: 0.3, marginMm: 0, seed: o.seed, rng: new Rng(o.seed), paper: getPaperType(paper), look,
  });
  return { snips: cut.meta?.['ev.snips'] ?? 0, chews: cut.meta?.['ev.chew'] ?? 0, lengthMm: plan.perimeterMm, thickMm };
}
