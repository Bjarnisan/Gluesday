/**
 * How the maker's skill shows on the desk (DOC-186, DOC-193, DOC-194). Pure tables over the 0..1 ladder of model/skill.ts.
 *
 * Two channels: Cutting (how many bits a cut leaves and how big they are, how often a try goes wrong) and Tidiness (how far
 * things spread, how often they get stacked, lie on their face, drip or get crumpled). The mixer with separate faders is not
 * built yet, so both read the card's one skill value; `deskSkills` is the only place to change when it is.
 */
import type { Project } from '../model/types';
import { styleDefaultOf } from '../model/pieceDefaults';

export interface DeskSkills {
  cutting: number;
  tidiness: number;
}

export function deskSkills(project: Pick<Project, 'styleId' | 'pieceDefaults'>): DeskSkills {
  const s = clamp01(project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill'));
  return { cutting: s, tidiness: s };
}

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

type Knots = readonly (readonly [number, number])[];
export function along(k: Knots, x: number): number {
  if (!(x > k[0][0])) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i];
    const [x0, y0] = k[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return k[k.length - 1][1];
}

// ladder:                          Daycare      Kindergarten   Weekend      Master        God-like
const BITS: Knots =              [[0, 3],      [0.25, 4],     [0.5, 7],    [0.75, 11],   [1, 14]];
const WASTE_MM: Knots =          [[0, 26],     [0.25, 22],    [0.5, 15],   [0.75, 9],    [1, 7]];
const SPOILT: Knots =            [[0, 0.4],    [0.25, 0.26],  [0.5, 0.1],  [0.75, 0.02], [1, 0]];
const SPREAD: Knots =            [[0, 6],      [0.25, 4.1],   [0.5, 2.5],  [0.75, 1],    [1, 0.85]];
const STACK: Knots =             [[0, 0],      [0.25, 0.12],  [0.5, 0.5],  [0.75, 0.94], [1, 1]];
const FACE_DOWN: Knots =         [[0, 0.5],    [0.25, 0.42],  [0.5, 0.25], [0.75, 0.08], [1, 0.03]];
const DRIPS: Knots =             [[0, 5],      [0.25, 3.4],   [0.5, 0.9],  [0.75, 0],    [1, 0]];
const TAPE_END: Knots =          [[0, 1],      [0.25, 0.9],   [0.5, 0.5],  [0.75, 0.12], [1, 0]];

/** Bits one ordinary cut (300 mm of edge) leaves: few and big from a clumsy hand, many and small from a sure one. */
export const bitsPerCut = (cutting: number): number => along(BITS, cutting);
/** Paper wasted around the piece, mm: how far from the line the sheet still is. */
export const wasteMm = (cutting: number): number => along(WASTE_MM, cutting);
/** Chance that a cut had a first try that went wrong and was crumpled up. */
export const spoiltChance = (cutting: number): number => along(SPOILT, cutting);
/** How far trimmings scatter, times a master's. */
export const spreadOf = (tidiness: number): number => along(SPREAD, tidiness);
/** Chance that a sheet is put on the pile instead of left lying. */
export const stackChance = (tidiness: number): number => along(STACK, tidiness);
export const faceDownChance = (tidiness: number): number => along(FACE_DOWN, tidiness);
/** Drips of wet glue beside the card per gluing, on average. */
export const dripsPerGluing = (tidiness: number): number => along(DRIPS, tidiness);
export const tapeEndChance = (tidiness: number): number => along(TAPE_END, tidiness);
