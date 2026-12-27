/**
 * How often a piece tears on its way off (owner, 22 Dec: "sometimes to rip a bit and sometimes to rip in half where a second
 * peel is done"). Pure and seeded. Two kinds of rip:
 *   small  a corner stays stuck when the piece comes off, and a second short pull takes it
 *   half   it tears through; a second quick peel takes the part that was left
 * Never for a loose piece, removable or fresh glue, or a God-like hand. The starting figures are for a glued ordinary piece
 * at the middle skill: 1 in 4 small, 1 in 8 in half; strong glue, thin paper and a clumsier hand tear more.
 */
import { handSkill } from '../model/tasks';
import { cureFraction } from '../model/glueCure';
import { resolveLook } from '../model/look';
import type { GlueTypeId, Layer, PaperTypeId, Project } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { paperFx } from './paperFx';
import { clamp01, lerp, type Corner, type FxKind } from './types';

/** A small rip is small: this share of the piece. */
export const SHARE_MIN = 0.05;
export const SHARE_MAX = 0.07;

export const SMALL_RIP = 0.25;
export const HALF_RIP = 0.125;
/** Tape and stickers: a torn bit, rarely. */
export const TAPE_RIP = 0.04;
/** From this skill on nothing tears (God-like). */
export const NEVER_TEARS_SKILL = 0.95;
/** Nobody tears every time. */
export const MOST_RIPS = 0.9;
/** Tissue that is stuck down nearly always tears (DOC-146). */
const TISSUE_RIPS = 0.92;

/** How hard each glue holds against the paper. 0 = it lets go: removable. */
const GLUE_RIPS: Readonly<Record<GlueTypeId, number>> = {
  stitched: 0,
  none: 0,
  spray: 0,
  'rubber-cement': 0,
  'foam-pads': 0,
  'tape-corners': 0,
  'glue-stick': 1,
  'glitter-glue': 1.25,
  pva: 1.5,
  'hot-glue': 1.8,
};

export interface TearInput {
  kind: FxKind;
  /** Stuck to the card (false = loose, or Dry fit). */
  glued: boolean;
  glue: GlueTypeId;
  /** Seconds since it was glued; absent = the glue has set. */
  ageSeconds?: number;
  paper: PaperTypeId;
  /** Ladder skill 0..1 of the piece. */
  skill: number;
  /** 0..1 pace and frustration together (only the animation knows it). */
  energy?: number;
}

/** Clumsier hands tear more, a God-like one never: 1.5, 1.25, 1, 0.65, 0 on the five rungs. */
export function skillRips(skill: number): number {
  const s = clamp01(skill);
  if (s >= NEVER_TEARS_SKILL) return 0;
  if (s <= 0.5) return 1.5 - s;
  if (s <= 0.75) return lerp(1, 0.65, (s - 0.5) / 0.25);
  return lerp(0.65, 0.1, (s - 0.75) / (NEVER_TEARS_SKILL - 0.75));
}

/** Thin paper gives way first; card hardly ever. */
export function paperRips(paper: PaperTypeId): number {
  const s = paperFx(paper).stiffness;
  return s <= 0.2 ? 1.4 : s < 0.7 ? 1 : s < 0.95 ? 0.3 : 0.12;
}

/** How firmly glue holds a thing: the paper's rule (loose, removable or fresh glue lets go). 0 comes easily .. 1. */
export function glueHolds(a: Pick<TearInput, 'glued' | 'glue' | 'ageSeconds'>): number {
  if (!a.glued) return 0;
  return clamp01((GLUE_RIPS[a.glue] * setness(a)) / GLUE_RIPS.pva);
}
/** Fresh glue lets go: nothing until it is half set, then more and more. */
const setness = (a: Pick<TearInput, 'glue' | 'ageSeconds'>): number => (a.ageSeconds === undefined ? 1 : clamp01(2 * cureFraction(a.glue, a.ageSeconds) - 1));

export function tearOdds(a: TearInput): { small: number; half: number } {
  const never = { small: 0, half: 0 };
  if (!a.glued || a.kind === 'glue') return never;
  const hand = skillRips(a.skill) * (1 + 0.4 * clamp01(a.energy ?? 0));
  if (hand <= 0) return never;
  if (a.kind === 'tape' || a.kind === 'sticker') return { small: Math.min(MOST_RIPS, TAPE_RIP * hand), half: 0 };
  const set = setness(a);
  const k = GLUE_RIPS[a.glue] * set * paperRips(a.paper) * hand;
  if (k <= 0) return never;
  let small = SMALL_RIP * k, half = HALF_RIP * k;
  if (paperFx(a.paper).fragile && set >= 1) {
    const more = Math.max(1, TISSUE_RIPS / (small + half));
    small *= more;
    half *= more;
  }
  const most = paperFx(a.paper).fragile ? TISSUE_RIPS : MOST_RIPS;
  const fit = Math.min(1, most / (small + half));
  small *= fit;
  half *= fit;
  // a letter is too small to be seen tearing in two
  return a.kind === 'letter' ? { small: small + half, half: 0 } : { small, half };
}

export interface Tear {
  kind: 'small' | 'half';
  /** The corner the piece is taken by; a small rip tears its bit off at the opposite one. */
  corner: Corner;
  /** A small rip: the share of the piece that is torn off. */
  share: number;
}

/**
 * Does removing this piece tear it, and how? The one answer for the card (its torn patch), the desk (two halves) and the
 * animation. Seeded by the card as it was before the step, so undo and doing it again tear alike. `atMs` = when (how long
 * the glue has had).
 */
export function tearOf(prev: Project, layer: Layer, atMs: number): Tear | null {
  // (flakes, craft box things and ink are not paper: nothing to tear)
  if (layer.kind === 'glue' || layer.kind === 'glitter' || layer.kind === 'craft' || (layer.kind === 'text' && layer.written)) return null;
  let input: TearInput;
  if (layer.kind === 'tape') input = { kind: 'tape', glued: true, glue: 'tape-corners', paper: 'magazine', skill: layer.laid?.skill ?? 0.5 };
  else {
    const look = resolveLook(prev, layer);
    input = {
      kind: layer.sticker ? 'sticker' : layer.kind === 'text' ? 'letter' : 'paper',
      glued: look.glue.type !== 'none' && prev.editMode !== 'dry-fit',
      glue: look.glue.type,
      ageSeconds: typeof layer.gluedAt === 'number' ? Math.max(0, (atMs - layer.gluedAt) / 1000) : undefined,
      paper: look.paper.type,
      skill: handSkill(look, 'tidiness'), // (the ladder value: tearOdds takes the ladder)
    };
  }
  const { small, half } = tearOdds(input);
  const rng = mulberry32(hashSeed(prev.id, 'tear', layer.id, layer.seed, prev.peels?.length ?? 0));
  const u = rng();
  const kind = u < half ? 'half' : u < half + small ? 'small' : null;
  return kind && { kind, corner: Math.floor(rng() * 4) as Corner, share: SHARE_MIN + (SHARE_MAX - SHARE_MIN) * rng() };
}

/** For the desk: it tears through. */
export const ripsInHalf = (prev: Project, layer: Layer, atMs: number): boolean => tearOf(prev, layer, atMs)?.kind === 'half';
