/**
 * How often a piece tears on its way off (owner, 22 Dec: "sometimes to rip a bit and sometimes to rip in half where a second
 * peel is done"). Pure and seeded. Two kinds of rip:
 *   small  a corner stays behind for a moment and follows, or the piece has a short tear
 *   half   it tears through; a second quick peel takes the part that was left
 * Never for a loose piece, removable or fresh glue, or a God-like hand. The starting figures are for a glued ordinary piece
 * at the middle skill: 1 in 4 small, 1 in 8 in half; strong glue, thin paper and a clumsier hand tear more.
 *
 * The desk asks `ripsInHalf` while it records the delete, and the animation reads the desk's answer, so what is seen is what
 * then lies there.
 */
import { cureFraction } from '../model/glueCure';
import { resolveLook } from '../model/look';
import type { GlueTypeId, Layer, PaperTypeId, Project } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { paperFx } from './paperFx';
import { clamp01, lerp, type FxKind } from './types';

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

export function tearOdds(a: TearInput): { small: number; half: number } {
  const never = { small: 0, half: 0 };
  if (!a.glued || a.kind === 'glue') return never;
  const hand = skillRips(a.skill) * (1 + 0.4 * clamp01(a.energy ?? 0));
  if (hand <= 0) return never;
  if (a.kind === 'tape' || a.kind === 'sticker') return { small: Math.min(MOST_RIPS, TAPE_RIP * hand), half: 0 };
  // fresh glue lets go: nothing until it is half set, then more and more
  const set = a.ageSeconds === undefined ? 1 : clamp01(2 * cureFraction(a.glue, a.ageSeconds) - 1);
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

/**
 * Does this delete tear the piece through? For the desk, which decides it as part of the edit: `eventNo` is the number its
 * event gets, `atMs` the time of the edit (for how long the glue has had).
 */
export function ripsInHalf(prev: Project, layer: Layer, eventNo: number, atMs: number): boolean {
  if (layer.kind === 'tape' || layer.kind === 'glue' || layer.kind === 'glitter' || layer.kind === 'text' || layer.sticker) return false;
  const look = resolveLook(prev, layer);
  const { half } = tearOdds({
    kind: 'paper',
    glued: look.glue.type !== 'none' && prev.editMode !== 'dry-fit',
    glue: look.glue.type,
    ageSeconds: typeof layer.gluedAt === 'number' ? Math.max(0, (atMs - layer.gluedAt) / 1000) : undefined,
    paper: look.paper.type,
    skill: look.cut.skill,
  });
  return mulberry32(hashSeed(prev.id, eventNo, 'tear', layer.id, layer.seed))() < half;
}
