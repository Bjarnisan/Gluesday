/**
 * How a strip of tape laid by a hand sits on the card: turned a little off the line the maker meant (docs/SKILL_MODEL.md
 * C.11, model/skillTasks.tapeLay) and, now and then, pinched in the middle where it stuck to itself, so that it goes on in
 * another direction. Pure geometry in tape mm (centre origin, x along the strip), shared by the draw, the hit test and the
 * selection outline. Only strips laid since lay records of version 2 have a pose; older strips stay where they were.
 *
 * A pinch: the pleat takes material on one long edge (none to speak of on the other), so the part beyond it is shorter,
 * keeps the roll's width, and turns about the outer edge until its inner edge overlaps the first part: that overlap is
 * the raised ridge.
 */
import { type Mat3, mat3Apply, mat3Mul, mat3Rotate, mat3Translate } from '../render/glkit';
import { tapeLay } from '../model/skillTasks';
import type { TapeLayer } from '../model/types';
import { Rng, hashSeed } from '../util/random';

/** Chance of a pinch and the range of its change of direction (degrees), at the ladder knots (Daycare .. God-like). */
export const PINCH_CHANCE = [0.2, 0.1, 0, 0, 0] as const;
export const PINCH_MIN_DEG = [6, 2, 0, 0, 0] as const;
export const PINCH_MAX_DEG = [14, 5, 0, 0, 0] as const;
/** What the pleat takes along the outer edge (mm), and the shortest strip that gets one. */
export const PINCH_TAKE_MM = 0.8;
export const PINCH_MIN_LENGTH_MM = 25;

export interface TapePinch {
  /** Where the pleat crosses the strip (tape mm along the length). */
  x: number;
  /** Change of direction (rad, > 0). */
  beta: number;
  /** The long edge the pleat is widest at (and the strip turns towards): +1 = the edge at y > 0. */
  side: 1 | -1;
}

export interface TapePose {
  /** The turn of the whole strip about its centre (rad). */
  angle: number;
  pinch: TapePinch | null;
}

/** One straight piece of a posed strip: tape mm -> posed mm, and which side of `x` (tape mm) it shows (0 = all of it). */
export interface TapePart {
  m: Mat3;
  x: number;
  keep: -1 | 0 | 1;
}

const knot = (t: readonly number[], skill: number): number => {
  const s = Math.min(1, Math.max(0, skill)) * 4;
  const k = Math.min(3, Math.floor(s));
  return t[k] + (t[k + 1] - t[k]) * (s - k);
};

type PoseLayer = Pick<TapeLayer, 'laid' | 'lengthMm' | 'widthMm' | 'seed'>;

export function tapePose(layer: PoseLayer): TapePose | null {
  const laid = layer.laid;
  if (!laid || !(laid.v >= 2)) return null;
  const length = Math.max(1, layer.lengthMm);
  const lay = tapeLay(laid.skill, { lengthMm: length });
  const r = new Rng(hashSeed(layer.seed, 'tape-pose'));
  const max = (lay.angleMaxDeg * Math.PI) / 180;
  const angle = Math.max(-max, Math.min(max, (r.gauss() * lay.angleSdDeg * Math.PI) / 180)) + 0;
  const roll = r.float(), at = r.range(-0.22, 0.22), turn = r.float(), side: 1 | -1 = r.chance(0.5) ? 1 : -1;
  const pinched = length >= PINCH_MIN_LENGTH_MM && roll < knot(PINCH_CHANCE, laid.skill);
  const lo = knot(PINCH_MIN_DEG, laid.skill), hi = knot(PINCH_MAX_DEG, laid.skill);
  const pinch = pinched && hi > 0 ? { x: at * length, beta: ((lo + (hi - lo) * turn) * Math.PI) / 180, side } : null;
  return angle === 0 && !pinch ? null : { angle, pinch };
}

/** The straight pieces of a strip of this width, in drawing order (the part beyond a pinch lies on the first). */
export function tapeParts(pose: TapePose | null, widthMm: number): TapePart[] {
  const base = mat3Rotate(pose?.angle ?? 0);
  const p = pose?.pinch;
  if (!p) return [{ m: base, x: 0, keep: 0 }];
  const edge = (-p.side * widthMm) / 2;
  const bend = mat3Mul(mat3Mul(mat3Translate(p.x, edge), mat3Rotate(p.side * p.beta)), mat3Translate(-(p.x + PINCH_TAKE_MM), -edge));
  return [
    { m: base, x: p.x, keep: -1 },
    { m: mat3Mul(base, bend), x: p.x + PINCH_TAKE_MM, keep: 1 },
  ];
}

/** The outline of the strip as it lies (posed mm, one simple polygon). */
export function tapeOutline(pose: TapePose | null, lengthMm: number, widthMm: number): [number, number][] {
  const parts = tapeParts(pose, widthMm);
  const hl = lengthMm / 2, hw = widthMm / 2;
  const at = (i: number, x: number, y: number): [number, number] => mat3Apply(parts[i].m, x, y);
  const p = pose?.pinch;
  if (!p) return [at(0, -hl, -hw), at(0, hl, -hw), at(0, hl, hw), at(0, -hl, hw)];
  const s = p.side;
  // the inner edges of the two pieces cross a little before the pleat
  const back = (widthMm * (1 - Math.cos(p.beta))) / Math.sin(p.beta);
  const crossing = at(1, p.x + PINCH_TAKE_MM + back, s * hw);
  const ring: [number, number][] = [at(0, -hl, -s * hw), at(0, p.x, -s * hw), at(1, hl, -s * hw), at(1, hl, s * hw), crossing, at(0, -hl, s * hw)];
  return ring;
}
