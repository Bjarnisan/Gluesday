/**
 * Where a folding card is really folded, and how well: nobody but a master folds in the very middle and quite straight. The same for every view: the fold drawn on
 * a flat spread (ui/pages/foldLine.ts), the card that stands (ui/pages/card3d/folded.ts) and a crease that went through both leaves (model/foldCreases.ts). Pure.
 */
import { styleDefaultOf } from './pieceDefaults';
import { kitUse } from './skillTasks';
import type { Project } from './types';

const LADDER = [0, 0.25, 0.5, 0.75, 1];
const OFF_MM = [8, 4, 1.5, 0.3, 0];
const SKEW_DEG = [5, 2.5, 1, 0.2, 0];
/** Wander from the straight, mm either way: barely there (a wavy line reads as a tear). */
const WANDER_MM = [0.2, 0.15, 0.1, 0.05, 0];
/** How much rounder the badly pressed stretch is than the rest. */
const SOFT = [2.2, 1.3, 0.4, 0, 0];
/** The valley of a fold burnished with a bone folder (model/skillTasks.ts kitUse), against one pressed with a thumb nail. */
const BURNISHED = 0.75;
/** How much of the fibre line shows: a fold nobody scored breaks more fibres. */
const WEAR = [1, 0.9, 0.7, 0.45, 0.4];

const lerpAt = (table: readonly number[], s: number): number => {
  const x = Math.min(1, Math.max(0, s)) * (LADDER.length - 1);
  const i = Math.min(LADDER.length - 2, Math.floor(x));
  return table[i] + (table[i + 1] - table[i]) * (x - i);
};

/** 0..1, the same for the same numbers. */
export function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise along one line. */
export function noise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i, 0, seed) * (1 - u) + hash(i + 1, 0, seed) * u;
}

export interface FoldShape {
  /** Where the fold lies, mm from the middle of the sheet, at `t` mm along it from its centre. */
  at: (tMm: number) => number;
  /** 1 = pressed sharp; larger = left soft and round there. */
  soft: (tMm: number) => number;
  /** How wide the valley is: 1 = pressed by hand, smaller = burnished sharp with a bone folder. */
  width: number;
  /** The failed first try (youngest hands only): it leaves the fold at `meet` and runs `length` mm towards `dir`. */
  second: { meet: number; dir: 1 | -1; length: number; slope: number } | null;
  wear: number;
  seed: number;
}

export function foldShape(p: Pick<Project, 'id' | 'styleId' | 'pieceDefaults'>): FoldShape {
  // (the skill the card has now, as the desk reads it)
  const skill = p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');
  let seed = 2166136261;
  for (const ch of p.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const off = lerpAt(OFF_MM, skill) * (hash(1, 1, seed) < 0.5 ? -1 : 1);
  const skew = Math.tan((lerpAt(SKEW_DEG, skill) * Math.PI) / 180) * (hash(2, 1, seed) < 0.5 ? -1 : 1);
  const wander = lerpAt(WANDER_MM, skill);
  const burnished = kitUse(skill, 'boneFolder', seed);
  const soft = lerpAt(SOFT, skill) * (1 - burnished);
  const softAt = (hash(3, 1, seed) - 0.5) * 100;
  let second: FoldShape['second'] = null;
  if (skill < 0.15 && hash(4, 1, seed) < 0.75) {
    const meet = (12 + 30 * hash(5, 1, seed)) * (hash(6, 1, seed) < 0.5 ? -1 : 1);
    const slope = Math.tan(((3 + 3 * hash(7, 1, seed)) * Math.PI) / 180) * (hash(8, 1, seed) < 0.5 ? -1 : 1);
    second = { meet, dir: meet > 0 ? -1 : 1, length: 60 + 25 * hash(9, 1, seed), slope };
  }
  return {
    at: (t) => off + skew * t + wander * (noise(t / 38, seed) - 0.5) * 2,
    soft: (t) => 1 + soft * Math.exp(-(((t - softAt) / 32) ** 2)),
    width: 1 + (BURNISHED - 1) * burnished,
    second,
    wear: lerpAt(WEAR, skill),
    seed,
  };
}

/** The straight line the two leaves turn about: how far beside the middle of the sheet, mm, towards the leaf that rests (the one with the back), and how much more for each mm along it (from left to right, or downwards). */
export function foldedAt(p: Pick<Project, 'id' | 'styleId' | 'pieceDefaults'>): { off: number; slope: number } {
  const { at } = foldShape(p);
  return { off: at(0), slope: (at(60) - at(-60)) / 120 };
}
