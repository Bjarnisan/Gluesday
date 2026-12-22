/**
 * How a deleted piece leaves (DOC-140, 142..149, 155..159, 180, 181, 184): the probabilities and the seeded choice.
 * Pure: the same input gives the same outcome.
 *
 * The motion contract these rows cite is in design notes outside the repository, so the formulas here are a first, tunable
 * model that meets the figures the rows quote (outcome.test.ts samples every one of them):
 *   energy   e = 1 - (1 - 0.55 pace)(1 - 0.75 frustration)
 *   care     c = skill, less at most CARE_DROP_MAX when e is high
 *   rip      = small + half of tear.ts (never for a loose piece, removable or fresh glue, or a God-like hand); when the
 *              desk has recorded the delete it has already said whether the piece is torn in half
 *   messy    = 0.02 + 0.04 (1 - c) + 0.98 e^1.2 (x 0.6 while dry-fitting)
 * Every one of these grows with e, and one draw decides each, so a calmer hand is never messier (DOC-157).
 */
import { hashSeed, mulberry32 } from '../util/random';
import { paperFx } from './paperFx';
import { NEVER_TEARS_SKILL, tearOdds } from './tear';
import { clamp, clamp01, DISPOSALS, REMOVALS, type Corner, type Disposal, type Outcome, type OutcomeInput, type Removal } from './types';

/** Mood lowers the care of a hand by at most this much (DOC-159). */
export const CARE_DROP_MAX = 0.28;
/** Pieces smaller than this (their short side, mm) bend off instead of peeling. */
export const SMALL_MM = 15;
export const SCRAP_MIN = 0.05;
export const SCRAP_MAX = 0.45;
/** A corner that stays behind for a moment: at most this share. */
export const CORNER_MAX = 0.08;
const DRY_FIT_FLOURISH = 0.6;

export const energyOf = (pace: number, frustration: number): number => 1 - (1 - 0.55 * clamp01(pace)) * (1 - 0.75 * clamp01(frustration));
export const careOf = (skill: number, energy: number): number => clamp01(clamp01(skill) - CARE_DROP_MAX * clamp01(energy));

export interface Chances {
  removal: Partial<Record<Removal, number>>;
  /** Disposal of a piece that came off whole, and of one that ripped. Each adds up to 1. */
  whole: Partial<Record<Disposal, number>>;
  ripped: Partial<Record<Disposal, number>>;
  /** Of the rips: the share that tears the piece in half. */
  half: number;
}

type ChanceInput = Omit<OutcomeInput, 'seed' | 'markCorner'>;

export function chancesFor(a: ChanceInput): Chances {
  if (a.cut) return { removal: { lift: 1 }, whole: { hand: 1 }, ripped: {}, half: 0 };
  if (a.kind === 'glue') return { removal: { wipe: 1 }, whole: { gone: 1 }, ripped: {}, half: 0 };

  const loose = !a.glued || a.mode === 'dry-fit' || a.glue === 'none';
  const e = energyOf(a.pace, a.frustration);
  const odds = tearOdds({ kind: a.kind, glued: !loose, glue: a.glue, ageSeconds: a.ageSeconds, paper: a.paper, skill: a.skill, energy: e });
  // what the edit has decided (tear.ts), or the desk has recorded, is final; else the dice here decide
  let rip = odds.small + odds.half;
  let half = rip > 0 ? odds.half / rip : 0;
  if (a.tear !== undefined) [rip, half] = [a.tear && !loose ? 1 : 0, a.tear === 'half' && a.kind === 'paper' ? 1 : 0];
  else if (a.thrown === 'ripped' && a.kind === 'paper' && !loose) [rip, half] = [1, 1];
  else if (a.thrown) [rip, half] = [odds.half < 1 ? odds.small / (1 - odds.half) : 0, 0];

  if (a.kind === 'tape') return { removal: { peel: 1 - rip, rip }, whole: { wad: 1 }, ripped: { wad: 1 }, half: 0 };
  if (a.kind === 'sticker') return { removal: { peel: 1 - rip, rip }, whole: { fold: 1 }, ripped: { fold: 1 }, half: 0 };

  const fx = paperFx(a.paper);
  const care = careOf(a.skill, e);
  const small = Math.min(a.wMm, a.hMm) < SMALL_MM;
  const bends = fx.stiff || small || a.skill >= NEVER_TEARS_SKILL;
  const removal: Chances['removal'] = loose ? { lift: 1 } : { rip, [bends ? 'bend' : 'peel']: 1 - rip };

  const messy = clamp((0.02 + 0.04 * (1 - care) + 0.98 * Math.pow(e, 1.2)) * (a.mode === 'dry-fit' ? DRY_FIT_FLOURISH : 1), 0, 0.96);
  // what "messy" means for this paper: soft paper crumples, stiff paper is flicked, a cross hand tears up what tears
  const flex = 1 - fx.stiffness;
  const flicksOnly = small || a.kind === 'letter';
  const cr = flicksOnly ? 0 : 0.12 + 1.1 * flex;
  // (tearing it up is a rip too: only for what can tear at all)
  const te = flicksOnly || a.paper === 'cardboard' || odds.small + odds.half <= 0 ? 0 : 0.12 + 0.45 * clamp01(a.frustration) * (0.4 + 0.6 * flex);
  const fl = 0.22 + 0.5 * fx.stiffness;
  const sum = cr + te + fl;
  const whole: Chances['whole'] = { aside: 1 - messy, crumple: (messy * cr) / sum, 'tear-up': (messy * te) / sum, flick: (messy * fl) / sum };
  // a piece with a small rip leaves like a whole one, but is not torn again
  const again = 1 - (whole['tear-up'] ?? 0);
  const ripped: Chances['ripped'] = { aside: (1 - messy) / again, crumple: (whole.crumple ?? 0) / again, flick: (whole.flick ?? 0) / again };
  return { removal, whole, ripped, half };
}

/** Lifted, peeled or bent off, then laid aside: nothing got hurt. */
export const isNeat = (o: Pick<Outcome, 'removal' | 'disposal'>): boolean => o.removal !== 'rip' && (o.disposal === 'aside' || o.disposal === 'hand' || o.disposal === 'gone' || o.disposal === 'wad' || o.disposal === 'fold');

/** The exact chance of a neat delete (tests, no sampling noise). */
export function neatChance(a: ChanceInput): number {
  const c = chancesFor(a);
  const whole = 1 - (c.removal.rip ?? 0);
  return whole * ((c.whole.aside ?? 0) + (c.whole.hand ?? 0) + (c.whole.gone ?? 0) + (c.whole.wad ?? 0) + (c.whole.fold ?? 0));
}

function pick<T extends string>(order: readonly T[], p: Partial<Record<T, number>>, u: number): T {
  let last: T | undefined;
  let acc = 0;
  for (const k of order) {
    const v = p[k] ?? 0;
    if (v <= 0) continue;
    last = k;
    acc += v;
    if (u < acc) return k;
  }
  return last ?? order[0];
}

/** Neat results first, so the same draw can only get messier as the energy rises. */
const REMOVAL_ORDER: readonly Removal[] = ['lift', 'peel', 'bend', 'wipe', 'rip'];
const DISPOSAL_ORDER: readonly Disposal[] = ['hand', 'gone', 'wad', 'fold', 'aside', 'flick', 'crumple', 'tear-up'];

export function chooseOutcome(a: OutcomeInput): Outcome {
  const c = chancesFor(a);
  const rng = mulberry32(hashSeed(a.seed, 'outcome'));
  // always the same number of draws, in the same order: one choice never shifts another
  const [uR, uD, uCorner, , uShare, uParts, uTempo] = Array.from({ length: 7 }, rng);
  const removal = pick(REMOVAL_ORDER, c.removal, uR);
  const half = removal === 'rip' && uParts < c.half;
  // (the two halves are laid aside; a ball or a whole piece on the desk is what has to arrive there)
  const lies = a.kind !== 'paper' ? undefined : a.thrown === 'ball' ? 'crumple' : a.thrown === 'aside' ? 'aside' : undefined;
  const disposal = half ? 'aside' : (lies ?? pick(DISPOSAL_ORDER, removal === 'rip' ? c.ripped : c.whole, uD));
  // a small rip: a corner stays stuck for a moment
  const scrap = removal === 'rip' && !half ? clamp(a.tearShare ?? SCRAP_MIN + (CORNER_MAX - SCRAP_MIN) * uShare, SCRAP_MIN, CORNER_MAX) : 0;
  let parts: Outcome['parts'] = half ? 2 : 1;
  if (disposal === 'tear-up') parts = uParts < 0.3 ? 2 : uParts < 0.45 ? 3 : 4;
  const e = energyOf(a.pace, a.frustration);
  return {
    removal,
    disposal,
    seed: hashSeed(a.seed, 'motion'),
    corner: a.markCorner ?? (Math.floor(uCorner * 4) as Corner),
    scrap: Math.round(scrap * 1000) / 1000,
    parts,
    tempo: clamp01(0.85 * e + 0.15 * uTempo),
  };
}

/** The corner a lift starts from, worked out from the seed its peel mark carries, so both tell the same story (DOC-141). */
export const cornerOfMark = (markSeed: number): Corner => (hashSeed(markSeed, 'start corner') & 3) as Corner;

const CODE = /^1([0-4])([0-7])([0-3])([1-4])([0-9a-z]{1,2})\.([0-9a-z]{1,7})$/;

/**
 * The outcome as a short code (under 40 bytes) to keep with a step. The tempo is left out on purpose: it follows the
 * estimates of mood.ts, which must never end up in a file (DOC-160).
 */
export function encodeOutcome(o: Outcome): string {
  return `1${REMOVALS.indexOf(o.removal)}${DISPOSALS.indexOf(o.disposal)}${o.corner}${o.parts}${Math.round(o.scrap * 1000).toString(36)}.${(o.seed >>> 0).toString(36)}`;
}

/** The outcome behind a code, or null when it is not one. The tempo comes back as 0. */
export function decodeOutcome(code: unknown): Outcome | null {
  const m = typeof code === 'string' ? CODE.exec(code) : null;
  if (!m) return null;
  const scrap = parseInt(m[5], 36) / 1000;
  if (scrap > SCRAP_MAX) return null;
  return { removal: REMOVALS[+m[1]], disposal: DISPOSALS[+m[2]], corner: +m[3] as Corner, parts: +m[4] as Outcome['parts'], scrap, seed: parseInt(m[6], 36) >>> 0, tempo: 0 };
}

/**
 * One letter of deleted lettering (DOC-180): the word goes the way that was chosen for it, each letter with its own small
 * variation. Small letters bend off, no letter is crumpled, and in a rip only some letters tear.
 */
export function letterOutcome(word: Outcome, key: string, minMm: number): Outcome {
  const seed = hashSeed(word.seed, 'letter', key);
  const rng = mulberry32(seed);
  const [uRip, uCorner, uScrap, uFlick] = Array.from({ length: 4 }, rng);
  const tears = word.removal === 'rip' && uRip < 0.45;
  const removal: Removal = tears ? 'rip' : word.removal === 'lift' ? 'lift' : minMm < SMALL_MM || word.removal === 'rip' ? 'bend' : word.removal;
  const keep = word.disposal === 'aside' || word.disposal === 'hand' || word.disposal === 'fold';
  const scrap = tears && word.scrap > 0 ? clamp(word.scrap * (0.6 + 0.8 * uScrap), SCRAP_MIN, CORNER_MAX) : 0;
  return { ...word, seed, removal, disposal: keep ? word.disposal : uFlick < 0.8 ? 'flick' : 'aside', corner: Math.floor(uCorner * 4) as Corner, scrap, parts: 1 };
}
