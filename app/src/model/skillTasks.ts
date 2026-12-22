/**
 * The skill model by TASK (docs/SKILL_MODEL.md): how hard each thing a card maker does really is, and which faults
 * it leaves, as one pure function of (ladder value, task, context).
 *
 * Why: a single curve over the ladder makes easy jobs look as clumsy as hard ones. Laying tape straight is learned
 * early; a clean small inside curve with scissors is learned late. So every task names the ABILITIES it draws on and
 * how much of each it needs; the maker has each ability to a degree set by the ladder; the shortfall is the task's
 * clumsiness. A task is "reliable" from the level where no ability falls short.
 *
 * The rules this module keeps (tested in __tests__/skillTasks.test.ts):
 *  - every output is monotone in the ladder value (more skill never looks worse);
 *  - God-like (1) has exactly zero faults and zero hand error; physical limits are x beyondPhysicsScale (0.75);
 *  - how OFTEN a fault happens falls much faster with skill than how BIG it is: a Master slips rarely, but a slip
 *    still looks like a slip (every fault has a smallest visible size);
 *  - from Weekend crafter up, tape is laid straight (TAPE_GUARANTEE); lettering is readable from Weekend crafter up
 *    (LETTERING_LIMITS from ladder 0.4; looser for the two child levels: letteringLimitsAt);
 *  - no randomness: the only "random" outputs are hashes of a caller's seed (makerTraits, pieceState).
 *
 * Only some jobs read it so far (placing, glue amount, hot glue ends, tape pinches, peeling, the quick card); the other
 * tables in cut/, glue/, glitter/ and sticker/ are their own. docs/SKILL_MODEL.md says what is still open.
 *
 * Every number is tagged in the document as measured, cited, derived or estimated. Pure; imports only ./skill.
 */
import { hashSeed } from '../util/random';
import { MASTER_LEVEL, beyondHumanScale, beyondPhysicsScale } from './skill';

// ---------------------------------------------------------------------------------------------------------------
// Abilities: what a hand and a head bring to a task
// ---------------------------------------------------------------------------------------------------------------

export type AbilityId = 'aim' | 'steadiness' | 'twoHands' | 'force' | 'planning' | 'patience' | 'knowledge' | 'tidiness';

export const ABILITY_IDS: readonly AbilityId[] = ['aim', 'steadiness', 'twoHands', 'force', 'planning', 'patience', 'knowledge', 'tidiness'];

/**
 * How much of each ability a maker has at Daycare, Kindergarten, Weekend crafter and Master paper artist (1 = the
 * best real hands). God-like has the Master values; its faults are removed by beyondHumanScale instead.
 * Aim comes first in life, then steadiness and force; using two hands together, planning, patience, knowing the
 * materials and tidiness come last and are what still separates an ordinary adult from a master.
 */
export const ABILITY_AT_STOPS: Readonly<Record<AbilityId, readonly [number, number, number, number]>> = {
  /** Putting a point, an edge or a tool tip where the eye wants it. */
  aim: [0.15, 0.45, 0.85, 1],
  /** Moving smoothly along a line without jerks or tremor. */
  steadiness: [0.1, 0.35, 0.8, 1],
  /** One hand feeds and turns the paper while the other works the tool. */
  twoHands: [0.05, 0.25, 0.75, 1],
  /** Grading a squeeze, a press or a pull instead of all or nothing. */
  force: [0.1, 0.3, 0.75, 1],
  /** Thinking ahead: where to start, what order, a dry fit, a relief cut. */
  planning: [0.02, 0.15, 0.6, 1],
  /** Going slowly where it matters and waiting for glue. */
  patience: [0.05, 0.2, 0.65, 1],
  /** Knowing the material: how much glue, which way the grain runs, how hot glue strings. */
  knowledge: [0.02, 0.1, 0.55, 1],
  /** Clean hands, wiping up, rubbing out the pencil line. */
  tidiness: [0.05, 0.15, 0.6, 1],
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const finite = (v: number | undefined, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** The ability at a ladder value: linear between the stops, the Master value from Master up. */
export function abilityAt(ability: AbilityId, ladder: number): number {
  const s = Math.min(MASTER_LEVEL, clamp01(finite(ladder, 0.5)));
  const v = ABILITY_AT_STOPS[ability];
  const x = s * 4; // 0..3
  const i = Math.min(2, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

// ---------------------------------------------------------------------------------------------------------------
// The mixer channels (ledger SKL-05) a task belongs to
// ---------------------------------------------------------------------------------------------------------------

export type ChannelId = 'cutting' | 'gluing' | 'spreading' | 'pressing' | 'placing' | 'tidiness' | 'materials';

// ---------------------------------------------------------------------------------------------------------------
// Context: what makes the same task easier or harder this time
// ---------------------------------------------------------------------------------------------------------------

export interface TaskContext {
  /** Length of the cut, strip, bead or line in mm. */
  lengthMm?: number;
  /** Radius of the curve being followed in mm (Infinity or absent = straight). */
  radiusMm?: number;
  /** Size of the thing worked on in mm: stroke width of a letter, width of a strip, diameter of a hole. */
  featureMm?: number;
  /** Paper thickness in mm (0.25 and more is heavy going for scissors). */
  thicknessMm?: number;
  /** Paper stiffness 0..1 (thin floppy paper is harder to place and to smooth). */
  stiffness?: number;
  /** 0 = working along the grain, 1 = across it (only tasks where the paper itself gives way care). */
  acrossGrain?: number;
  /** Grain strength of the paper 0..1 (cut/scale.ts PAPER_ANISOTROPY). */
  anisotropy?: number;
  /** A guide does part of the job: a ruler, a drawn line, a tape dispenser, a template. */
  guided?: boolean;
  /** 0..1, how rushed this piece is (pieceState). */
  hurry?: number;
  /** 0..1, how far into a long session this piece comes (pieceState). */
  fatigue?: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Task definitions
// ---------------------------------------------------------------------------------------------------------------

/** 'hand' sizes are the maker's error (x beyondHumanScale: none at God-like); 'limit' sizes are what the tool can do (x beyondPhysicsScale). */
export type MeasureKind = 'hand' | 'limit';
/** How a size grows with the length of the job: not at all, like a drift (square root), or like an angle set by two ends (shorter = worse). */
export type LengthLaw = 'none' | 'drift' | 'twoEnds';

export interface MeasureSpec {
  /** Value for a hand with none of the abilities, and for the best real hand. Same unit. */
  worst: number;
  master: number;
  unit: 'mm' | 'deg' | 'frac' | 'count' | 'x';
  kind?: MeasureKind;
  /** value = master + (worst - master) x clumsiness^gamma. Below 1 the error lingers into adulthood; above 1 it goes early. Default 1. */
  gamma?: number;
  /** Share 0..1 of the error that is the maker's habit (same sign all over the card) rather than chance. Default 0. */
  habit?: number;
  length?: LengthLaw;
  /** With a guide in use (ctx.guided) the value is multiplied by this: a ruler takes most of the wander out of a knife cut. */
  guided?: number;
  /** The value can never exceed this, whatever the context (a hard guarantee). */
  cap?: number;
  what: string;
}

export type RateUnit =
  | 'per100mm'
  | 'perRestart'
  | 'perCorner'
  | 'perHole'
  | 'perCut'
  | 'perFold'
  | 'perPiece'
  | 'perStrip'
  | 'perEnd'
  | 'perLiftOff'
  | 'perLetter'
  | 'perLine'
  | 'perPeel'
  | 'perSticker'
  | 'shareOfPerimeter';

export type Reaction = 'leave' | 'trim' | 'recut' | 'cover' | 'wipe' | 'rub' | 'relay';

export interface FaultSpec {
  /** How often: expected count per unit (per100mm) or a chance 0..1 (every other unit). */
  rate: { worst: number; master: number; unit: RateUnit; gamma?: number };
  /** How big when it happens (the upper end; the lower end is 0.4 of it, never below minVisible). */
  size: { worst: number; master: number; unit: 'mm' | 'deg' | 'frac'; minVisible: number };
  /**
   * Two kinds of fault. A MARK (true) is the hand's ordinary error showing at one moment (the step where a cut
   * restarts, an overcut at a corner): it shrinks with skill as the error does. An ACCIDENT (absent) is all or
   * nothing (a snip into the piece, a fingerprint, a glue string): its size is set by what happened, not by the
   * maker, so it falls only with the square root of the clumsiness and a Master's rare one is still plain to see.
   */
  mark?: boolean;
  /** The fault only starts once clumsiness passes this (0 = it can happen to anyone short of God-like). */
  onlyAbove?: number;
  /** The fault never grows past 0.4 of ctx.featureMm (small work: a slip on a letter cannot be wider than its stroke allows). */
  smallWorkCap?: boolean;
  /** What the maker does about it, and the share of them a Master puts right. */
  reaction: Reaction;
  fixAtMaster?: number;
  /** One line: the event that makes it. The full sequence is in docs/SKILL_MODEL.md section C. */
  trigger: string;
}

export interface TaskSpec {
  channel: ChannelId;
  /** Ability level the task needs to go right (0..1; above 1 = harder than the best real hand can do cleanly). */
  needs: Partial<Record<AbilityId, number>>;
  /** Which context values make it harder, and the reference size at which the factor is 1. */
  radiusRefMm?: number;
  featureRefMm?: number;
  /** Thick paper makes it harder (force). */
  thickHurts?: boolean;
  /** Floppy paper makes it harder (aim, patience). */
  floppyHurts?: boolean;
  /** The paper's grain matters (knowledge). */
  grainMatters?: boolean;
  /** A guide (ctx.guided) multiplies the needs for steadiness and twoHands by this (0.45 = a ruler does most of it). */
  guideFactor?: number;
  measures: Record<string, MeasureSpec>;
  faults: Record<string, FaultSpec>;
  what: string;
}

const M = (worst: number, master: number, unit: MeasureSpec['unit'], what: string, o: Partial<MeasureSpec> = {}): MeasureSpec => ({ worst, master, unit, what, ...o });
const F = (
  unit: RateUnit,
  rate: [number, number],
  size: [number, number, number],
  sizeUnit: 'mm' | 'deg' | 'frac',
  reaction: Reaction,
  trigger: string,
  o: Partial<FaultSpec> & { rateGamma?: number } = {},
): FaultSpec => {
  const { rateGamma, ...rest } = o;
  return { rate: { worst: rate[0], master: rate[1], unit, gamma: rateGamma }, size: { worst: size[0], master: size[1], minVisible: size[2], unit: sizeUnit }, reaction, trigger, ...rest };
};

/**
 * Every task a maker does in the app. Sizes are [worst, master]: a hand with no ability, and the best real hand.
 * The value at a level follows from the task's needs (taskSkill); the table per level is in the document, section D.
 */
export const TASKS = {
  // ----- cutting: scissors ---------------------------------------------------------------------------------
  'scissors.straight': {
    channel: 'cutting',
    what: 'Scissors along a straight line.',
    needs: { steadiness: 0.9, aim: 0.6, twoHands: 0.5, patience: 0.5 },
    thickHurts: true,
    guideFactor: 0.8,
    measures: {
      devRmsMm: M(1.6, 0.08, 'mm', 'wander off the line, RMS', { habit: 0.5, length: 'drift' }),
    },
    faults: {
      restartStep: F('per100mm', [9, 0.4], [2, 0.15, 0.1], 'mm', 'leave', 'blades closed to the tip, reopened, re-entered off the old line', { smallWorkCap: true, mark: true }),
      hangnail: F('per100mm', [2.5, 0.02], [4, 0.6, 0.5], 'mm', 'trim', 'the new snip starts beside the end of the old one and leaves a sliver', { fixAtMaster: 0.9, smallWorkCap: true }),
      accidentalSnip: F('per100mm', [0.45, 0], [10, 3, 2], 'mm', 'leave', 'the blades close while the hand repositions the paper', { onlyAbove: 0.25, smallWorkCap: true }),
    },
  },
  'scissors.curve': {
    channel: 'cutting',
    what: 'Scissors round an outside curve.',
    needs: { twoHands: 0.95, steadiness: 0.9, patience: 0.6, planning: 0.4 },
    radiusRefMm: 25,
    thickHurts: true,
    measures: {
      devRmsMm: M(1.8, 0.09, 'mm', 'wander off the line, RMS', { habit: 0.4, length: 'drift' }),
      facetMm: M(18, 1.5, 'mm', 'length of the straight chords a curve is cut in'),
      minRadiusMm: M(13.5, 2.25, 'mm', 'tightest curve the blades are steered round', { kind: 'limit' }),
    },
    faults: {
      regripKink: F('perRestart', [0.9, 0.12], [30, 8, 6], 'deg', 'leave', 'the paper hand lets go to turn the sheet; the cut resumes on a new heading', { mark: true }),
      flatSpot: F('per100mm', [3, 0.05], [12, 3, 2.5], 'mm', 'leave', 'one long snip taken where the curve needed several short ones', { smallWorkCap: true }),
      cutIn: F('per100mm', [1.2, 0.01], [3, 0.6, 0.5], 'mm', 'leave', 'the turn comes late and the blade runs inside the line', { smallWorkCap: true }),
    },
  },
  'scissors.insideCorner': {
    channel: 'cutting',
    what: 'Scissors into an inside (concave) corner.',
    needs: { aim: 0.9, planning: 0.9, patience: 0.8, steadiness: 0.7 },
    featureRefMm: 15,
    thickHurts: true,
    measures: {},
    faults: {
      overcut: F('perCorner', [0.65, 0.05], [6, 0.35, 0.3], 'mm', 'leave', 'the snip is closed a little too far and the tips run past the corner', { smallWorkCap: true, mark: true }),
      tornTag: F('perCorner', [0.3, 0.01], [2, 0.4, 0.3], 'mm', 'trim', 'the two cuts stop short of meeting and the waste is pulled off', { fixAtMaster: 0.8, smallWorkCap: true }),
      bridged: F('perCorner', [0.85, 0], [1, 1, 1], 'frac', 'leave', 'the corner is too deep to bother with: one straight cut across its mouth', { onlyAbove: 0.45 }),
    },
  },
  'scissors.hole': {
    channel: 'cutting',
    what: 'Scissors: cutting a hole out of the middle of a piece.',
    needs: { planning: 1, twoHands: 0.9, aim: 0.8, patience: 0.8 },
    featureRefMm: 15,
    thickHurts: true,
    measures: {
      minHoleMm: M(40, 4, 'mm', 'smallest hole bothered with (smaller ones stay filled)', { kind: 'limit', gamma: 1.3 }),
      ovalFrac: M(0.12, 0.035, 'frac', 'how far off round a round hole comes out'),
    },
    faults: {
      entrySlit: F('perHole', [0.95, 0], [40, 5, 5], 'mm', 'cover', 'no way in: a cut is made from the outside edge to the hole', { onlyAbove: 0.3 }),
      closureStep: F('perHole', [0.8, 0.35], [1.2, 0.25, 0.2], 'mm', 'leave', 'the loop comes back to its start a little off', { smallWorkCap: true, mark: true }),
    },
  },
  'scissors.letters': {
    channel: 'cutting',
    what: 'Scissors: small letters (strokes of a few mm).',
    needs: { twoHands: 1, steadiness: 0.95, aim: 0.9, patience: 0.9, planning: 0.7 },
    featureRefMm: 8,
    thickHurts: true,
    measures: {
      strokeVarFrac: M(0.45, 0.05, 'frac', 'how much the stroke width varies along a letter', { cap: 0.35 }),
      minCounterMm: M(14, 2.5, 'mm', 'smallest counter (the hole of an A or O) cut out', { kind: 'limit' }),
    },
    faults: {
      chewedStroke: F('perLetter', [0.6, 0.02], [2, 0.4, 0.3], 'mm', 'leave', 'short restarts close together leave teeth along a stroke', { smallWorkCap: true }),
      lostSerif: F('perLetter', [0.7, 0.03], [3, 0.6, 0.5], 'mm', 'leave', 'a thin end is snipped off while turning the letter', { smallWorkCap: true }),
    },
  },
  // ----- cutting: knife ------------------------------------------------------------------------------------
  'knife.straight': {
    channel: 'cutting',
    what: 'Craft knife along a straight line (against a ruler when the kit has one).',
    needs: { steadiness: 1, force: 0.7, aim: 0.7, patience: 0.6, knowledge: 0.5 },
    thickHurts: true,
    guideFactor: 0.45,
    measures: {
      devRmsMm: M(0.9, 0.12, 'mm', 'wander off the line, RMS (a quarter of it against a ruler)', { length: 'drift', guided: 0.25 }),
    },
    faults: {
      rulerSlip: F('perCut', [0.1, 0], [15, 4, 3], 'mm', 'recut', 'the ruler creeps or the blade climbs onto it; the blade scores a line into the piece', { onlyAbove: 0.12, fixAtMaster: 1 }),
      doublePass: F('perCut', [0.45, 0.01], [0.6, 0.1, 0.08], 'mm', 'leave', 'the first pass did not go through; the second does not land in the same groove', { mark: true }),
      endOverrun: F('perCut', [0.75, 0.1], [4, 0.35, 0.3], 'mm', 'leave', 'the blade is still moving when it reaches the end of the line', { smallWorkCap: true, mark: true }),
    },
  },
  'knife.curve': {
    channel: 'cutting',
    what: 'Craft knife freehand round a curve.',
    needs: { steadiness: 0.95, force: 0.8, patience: 0.8, aim: 0.7 },
    radiusRefMm: 10,
    thickHurts: true,
    measures: {
      devRmsMm: M(1, 0.06, 'mm', 'wander off the line, RMS', { length: 'drift' }),
      facetMm: M(8, 0.8, 'mm', 'length of the straight strokes a curve is cut in'),
      minRadiusMm: M(3.5, 0.4, 'mm', 'tightest curve the blade is taken round', { kind: 'limit' }),
    },
    faults: {
      restartStep: F('per100mm', [12, 0.6], [0.9, 0.06, 0.05], 'mm', 'leave', 'the blade is lifted to turn the sheet and put down beside the old cut', { smallWorkCap: true, mark: true }),
      dragTear: F('per100mm', [2.6, 0.02], [0.9, 0.3, 0.3], 'mm', 'leave', 'a dull tip drags and tears the paper instead of cutting on a tight turn', { smallWorkCap: true }),
    },
  },
  'knife.insideCorner': {
    channel: 'cutting',
    what: 'Craft knife into an inside corner.',
    needs: { aim: 0.85, force: 0.8, patience: 0.7 },
    measures: {},
    faults: {
      overcut: F('perCorner', [0.8, 0.1], [4, 0.35, 0.12], 'mm', 'leave', 'the stroke runs past the corner so the waste drops out', { smallWorkCap: true, mark: true }),
      undercutTear: F('perCorner', [0.3, 0], [2, 0.3, 0.3], 'mm', 'leave', 'the strokes stop short and the waste is pushed out, tearing the last fibres', { onlyAbove: 0.1, smallWorkCap: true }),
    },
  },
  'knife.letters': {
    channel: 'cutting',
    what: 'Craft knife: small letters and their counters.',
    needs: { aim: 0.95, steadiness: 0.9, patience: 0.9, force: 0.7 },
    featureRefMm: 4,
    thickHurts: true,
    measures: {
      strokeVarFrac: M(0.3, 0.03, 'frac', 'how much the stroke width varies along a letter', { cap: 0.35 }),
      minCounterMm: M(4, 0.8, 'mm', 'smallest counter cut out', { kind: 'limit' }),
    },
    faults: {
      hackedCounter: F('perHole', [0.9, 0], [1.5, 0.3, 0.3], 'mm', 'leave', 'a small counter is stabbed out in three or four straight strokes', { onlyAbove: 0.1, smallWorkCap: true }),
    },
  },
  // ----- cutting: patterned blades, tearing, burning, folding, punching, machines ---------------------------
  pinking: {
    channel: 'cutting',
    what: 'Pinking shears: lining the teeth up at every new bite.',
    needs: { aim: 0.95, patience: 0.7, force: 0.6 },
    radiusRefMm: 40,
    thickHurts: true,
    measures: {
      restartPhaseFrac: M(0.45, 0.05, 'frac', 'how far a new bite misses the tooth pattern, as a share of one tooth', { gamma: 0.6 }),
      envelopeRmsMm: M(2, 0.1, 'mm', 'wander of the row of tooth tips, RMS', { length: 'drift' }),
    },
    faults: {
      doubledTooth: F('perRestart', [0.6, 0.05], [0.5, 0.2, 0.2], 'frac', 'leave', 'the blade is set down half a tooth off: a doubled or cut-off tooth', { mark: true }),
      chewedTooth: F('per100mm', [2.4, 0], [1.5, 0.5, 0.5], 'mm', 'leave', 'blunt, loose blades fold the paper into the gap instead of shearing it', { onlyAbove: 0.1 }),
    },
  },
  deckle: {
    channel: 'cutting',
    what: 'Deckle or scallop craft scissors (an irregular pattern hides a missed restart).',
    needs: { aim: 0.5, force: 0.6, patience: 0.4 },
    radiusRefMm: 40,
    thickHurts: true,
    measures: {
      restartPhaseFrac: M(0.4, 0.04, 'frac', 'how far a new bite misses the pattern, as a share of one repeat'),
      envelopeRmsMm: M(2, 0.1, 'mm', 'wander of the edge, RMS', { length: 'drift' }),
    },
    faults: {
      restartSeam: F('perRestart', [0.4, 0.03], [1.5, 0.3, 0.3], 'mm', 'leave', 'a step where two bites meet', { mark: true }),
    },
  },
  'tear.free': {
    channel: 'cutting',
    what: 'Tearing freehand to a line.',
    needs: { knowledge: 0.9, patience: 0.9, steadiness: 0.7, force: 0.7 },
    radiusRefMm: 40,
    grainMatters: true,
    measures: {
      wanderRmsMm: M(6, 0.9, 'mm', 'wander off the line, RMS', { length: 'drift' }),
      minRadiusMm: M(27.5, 6.5, 'mm', 'tightest curve a tear is steered round', { kind: 'limit' }),
    },
    faults: {
      tearOut: F('per100mm', [1.2, 0.05], [6, 2, 2], 'mm', 'leave', 'a long pull lets the crack run where the paper wants (along the grain), into the piece', { smallWorkCap: true }),
      overTear: F('perRestart', [0.35, 0.02], [5, 1.5, 1.5], 'mm', 'leave', 'the pull is not stopped in time and runs past where the next pull should start', { smallWorkCap: true }),
      thumbBite: F('per100mm', [0.5, 0], [8, 3, 3], 'mm', 'leave', 'the pinch is too far from the tear: a chunk comes away with the thumb', { onlyAbove: 0.2, smallWorkCap: true }),
    },
  },
  'tear.guided': {
    channel: 'cutting',
    what: 'Tearing along a crease, a ruler or a wetted line.',
    needs: { knowledge: 0.6, patience: 0.6, force: 0.5 },
    grainMatters: true,
    measures: {
      wanderRmsMm: M(1.5, 0.2, 'mm', 'wander off the guide, RMS'),
    },
    faults: {
      leavesGuide: F('per100mm', [0.8, 0.01], [5, 1.5, 1.5], 'mm', 'leave', 'the pull is too fast or at the wrong angle and the tear leaves the crease', { smallWorkCap: true }),
    },
  },
  burn: {
    channel: 'cutting',
    what: 'Burning an edge with a flame.',
    needs: { knowledge: 0.9, patience: 0.9, steadiness: 0.6, aim: 0.5 },
    measures: {
      wanderRmsMm: M(3.2, 0.5, 'mm', 'wander of the burned edge off the line, RMS', { length: 'drift' }),
      charCv: M(0.5, 0.08, 'frac', 'how uneven the char rim is in width'),
    },
    faults: {
      deepBite: F('per100mm', [3.5, 0.1], [6, 1.2, 1], 'mm', 'leave', 'the flame is held in one place a moment too long', { smallWorkCap: true }),
      flareUp: F('per100mm', [0.75, 0], [10, 4, 4], 'mm', 'leave', 'the edge catches and burns on before it is blown out', { onlyAbove: 0.15, smallWorkCap: true }),
      burnThrough: F('perPiece', [0.9, 0], [8, 3, 3], 'mm', 'leave', 'a thin part burns through from both sides', { onlyAbove: 0.2 }),
    },
  },
  fold: {
    channel: 'cutting',
    what: 'Folding or scoring along a line.',
    needs: { aim: 0.8, planning: 0.6, knowledge: 0.6, force: 0.5 },
    thickHurts: true,
    grainMatters: true,
    measures: {
      posErrMm: M(4, 0.25, 'mm', 'how far the fold misses its line', { gamma: 0.5 }),
      angleErrDeg: M(6, 0.4, 'deg', 'how far the fold is off its direction', { gamma: 0.5, length: 'twoEnds' }),
    },
    faults: {
      ghostCrease: F('perFold', [0.6, 0], [4, 1, 1], 'mm', 'leave', 'the first fold missed, so it is folded again beside it: two parallel creases', { onlyAbove: 0.15 }),
      crackedFold: F('perFold', [0.8, 0.05], [1, 0.3, 0.3], 'frac', 'leave', 'heavy or coated paper folded without scoring, or across the grain: the outside splits white'),
    },
  },
  punch: {
    channel: 'cutting',
    what: 'A hole punch or craft punch (the tool makes the shape; the hand only places it).',
    needs: { aim: 0.9, planning: 0.3, force: 0.3 },
    thickHurts: true,
    measures: {
      placeErrMm: M(4, 0.3, 'mm', 'how far the punched shape is from where it was meant'),
    },
    faults: {
      hangingChad: F('perHole', [0.3, 0], [3, 1, 1], 'mm', 'trim', 'not pressed right through: the punched bit hangs by a few fibres', { onlyAbove: 0.3, fixAtMaster: 1 }),
    },
  },
  machine: {
    channel: 'materials',
    what: 'Laser or die cutting: a machine cuts, the skill is the set-up.',
    needs: { knowledge: 1, planning: 0.6 },
    measures: {
      registrationMm: M(2.5, 0.03, 'mm', 'how far the cut sits from the print', { kind: 'limit', gamma: 2.5 }),
      kerfExtraFrac: M(1.8, 0, 'frac', 'extra cut width from poor focus, as a share of the best kerf', { gamma: 1 }),
    },
    faults: {
      notCutThrough: F('per100mm', [1.5, 0], [10, 5, 5], 'mm', 'leave', 'too little power or too fast: a stretch is not cut through and is torn free', { rateGamma: 2 }),
      cornerBurn: F('perCorner', [0.7, 0.1], [0.4, 0.15, 0.1], 'mm', 'leave', 'the head slows at a sharp turn and burns a small bite', { mark: true }),
    },
  },
  // ----- tape ----------------------------------------------------------------------------------------------
  'tape.lay': {
    channel: 'placing',
    what: 'Laying a strip of tape where it was meant, straight.',
    needs: { aim: 0.9, planning: 0.4, patience: 0.4 },
    floppyHurts: false,
    measures: {
      angleSdDeg: M(16, 0.6, 'deg', 'how far the strip is turned from where it was meant, SD', { gamma: 0.7, habit: 0.3, length: 'twoEnds' }),
      offsetSdMm: M(4, 0.3, 'mm', 'how far the strip is from where it was meant, SD', { gamma: 0.7 }),
      /** A strip of film or paper tape cannot bend in its own plane without wrinkling: it is straight at every level. */
      bowMm: M(0, 0, 'mm', 'sideways bow of the strip (always none: the tape is a straight ribbon)'),
      /** Tape comes off the roll slit to one width: the strip is equally wide all the way, at every level. */
      widthVarMm: M(0, 0, 'mm', 'change of width along the strip (always none: the roll is slit to one width)'),
    },
    faults: {
      /** About 1 strip in 4 at Daycare, 1 in 8 at Kindergarten, 1 in 800 at Weekend crafter, never from Master up. */
      foldedEnd: F('perStrip', [0.35, 0], [12, 4, 4], 'mm', 'leave', 'the free end swings round and its sticky side meets itself; it is pressed down folded over, askew, the sticky back showing and not stuck', { rateGamma: 1.6, onlyAbove: 0.05 }),
      relaid: F('perStrip', [0.3, 0.01], [10, 3, 3], 'mm', 'relay', 'laid crooked, peeled back and laid again: a crease and lifted paper fibres under the tape'),
    },
  },
  'tape.end': {
    channel: 'cutting',
    what: 'Cutting or tearing the end of a strip of tape.',
    needs: { force: 0.6, aim: 0.5, knowledge: 0.4 },
    guideFactor: 0.3,
    measures: {
      endSkewSdDeg: M(14, 1.5, 'deg', 'how far the end is off square, SD'),
      jagMm: M(1.3, 0.07, 'mm', 'jaggedness of the end'),
    },
    faults: {
      stretchedEnd: F('perEnd', [0.5, 0.02], [4, 1, 1], 'mm', 'leave', 'film tape pulled instead of snapped over an edge: a whitened, curled, narrowed end'),
      splitEnd: F('perEnd', [0.3, 0], [8, 3, 3], 'mm', 'leave', 'the tear starts in from the edge and runs along the strip: a tongue', { onlyAbove: 0.2 }),
    },
  },
  'tape.smooth': {
    channel: 'pressing',
    what: 'Rubbing a strip of tape down flat.',
    needs: { force: 0.85, patience: 0.8, planning: 0.5 },
    measures: {
      wrinklesPer40mm: M(5, 0.1, 'count', 'creases across a 40 mm strip', { gamma: 1.3 }),
      bubblesPerStrip: M(2.4, 0.1, 'count', 'air bubbles under a strip', { gamma: 1.3 }),
    },
    faults: {
      bunchedCrease: F('perStrip', [0.7, 0.02], [3, 1, 1], 'mm', 'leave', 'both ends are stuck down first; the slack in the middle is pressed into a doubled crease'),
      liftedTip: F('perEnd', [0.5, 0.08], [3, 0.5, 0.5], 'mm', 'leave', 'the end that was held is not rubbed down and curls up', { mark: true }),
    },
  },
  // ----- glue ----------------------------------------------------------------------------------------------
  'glue.stick': {
    channel: 'gluing',
    what: 'Glue stick: enough of it, out to the edges.',
    needs: { planning: 0.7, force: 0.6, knowledge: 0.5 },
    measures: {
      bareFrac: M(0.6, 0.03, 'frac', 'share of the back left without glue'),
      edgeMissMm: M(8, 1, 'mm', 'width of the unglued band along the edge'),
    },
    faults: {
      liftedCorner: F('perCorner', [0.4, 0.03], [3, 0.3, 0.2], 'mm', 'leave', 'the stick is run round the middle and never reaches the corner; the corner springs up as the glue dries', { mark: true }),
      crumb: F('perPiece', [0.9, 0.03], [3, 1, 1], 'mm', 'leave', 'a lump breaks off a dried-out or over-extended stick and is glued in under the paper'),
    },
  },
  'glue.pvaLine': {
    channel: 'gluing',
    what: 'Liquid glue from a squeeze bottle.',
    needs: { force: 0.95, steadiness: 0.6, knowledge: 0.6, patience: 0.5 },
    measures: {
      amountFactor: M(4.5, 1.05, 'x', 'glue laid, as a multiple of what the piece needs'),
      beadCv: M(0.5, 0.08, 'frac', 'how uneven the bead is in width'),
    },
    faults: {
      startBlob: F('perLiftOff', [0.9, 0.1], [2.5, 1.3, 1.3], 'frac', 'leave', 'the bottle is squeezed before it moves (or air burps out): a blob where the line starts', { mark: true }),
      squeezeOut: F('shareOfPerimeter', [0.7, 0.03], [5, 0.4, 0.3], 'mm', 'wipe', 'too much glue, too near the edge; pressing pushes it out', { fixAtMaster: 0.7, mark: true }),
    },
  },
  'glue.spray': {
    channel: 'gluing',
    what: 'Spray glue.',
    needs: { knowledge: 0.9, planning: 0.8, tidiness: 0.7 },
    measures: {
      haloMm: M(30, 3, 'mm', 'width of the overspray haze round where the piece was sprayed'),
      coatCv: M(0.5, 0.08, 'frac', 'how uneven the coat is'),
    },
    faults: {
      spatter: F('perPiece', [0.9, 0.05], [3, 1, 1], 'mm', 'leave', 'the can is held too close or the nozzle is clogged: drops instead of a mist'),
    },
  },
  'glue.hot': {
    channel: 'gluing',
    what: 'Hot glue from a glue gun.',
    needs: { knowledge: 0.95, force: 0.8, steadiness: 0.6, patience: 0.6 },
    measures: {
      beadCv: M(0.45, 0.1, 'frac', 'how uneven the bead is in width'),
      amountFactor: M(3, 1.05, 'x', 'glue laid, as a multiple of what the piece needs'),
      /** The gun feeds in pulses of the trigger and the hand speed varies: the ridge is uneven for every real hand. */
      ridgeHeightCv: M(0.5, 0.2, 'frac', 'how uneven the height of the top ridge is along the bead', { gamma: 0.7 }),
      ridgeWanderFrac: M(0.35, 0.12, 'frac', 'how far the crest of the ridge wanders off the middle of the bead, as a share of the bead width', { gamma: 0.7 }),
      startLopsidedFrac: M(0.5, 0.15, 'frac', 'how far the starting dab is from round (it leans the way the gun set off)', { gamma: 0.7 }),
    },
    faults: {
      /** Ending a bead cleanly is learned late: even the best hand leaves a worked end on close to half its beads. */
      messyEnd: F('perLiftOff', [0.95, 0.45], [6, 2, 1.5], 'mm', 'leave', 'the glue keeps coming after the trigger is let go and the nozzle is pulled away: the end is a blunt lump, a peak or a short curled tail, never a neat round tip', { mark: true }),
      string: F('perLiftOff', [0.95, 0.15], [40, 6, 4], 'mm', 'rub', 'the nozzle is pulled straight away while the glue is still liquid; a thread is drawn out and falls on the card', { fixAtMaster: 0.9 }),
      coldJoint: F('perPiece', [0.4, 0.02], [1.5, 0.5, 0.5], 'mm', 'leave', 'the glue skins over before the piece is pressed on: the piece sits proud on a hard lump'),
      endBlob: F('perLiftOff', [0.8, 0.1], [2, 1.3, 1.3], 'frac', 'leave', 'the trigger is still squeezed when the gun stops moving', { mark: true }),
    },
  },
  'glue.foamPads': {
    channel: 'gluing',
    what: 'Foam pads: enough of them, hidden, level.',
    needs: { planning: 0.8, aim: 0.5, knowledge: 0.5 },
    floppyHurts: true,
    measures: {
      tiltDeg: M(4, 0.3, 'deg', 'how far the raised piece sits off level'),
    },
    faults: {
      padShows: F('perPiece', [0.5, 0.01], [3, 0.5, 0.5], 'mm', 'leave', 'a pad is put closer than 2 mm to the edge and its side shows'),
      sag: F('perPiece', [0.5, 0.02], [1.5, 0.3, 0.3], 'mm', 'leave', 'pads more than 20 to 30 mm apart under thin paper: it dips between them'),
    },
  },
  spread: {
    channel: 'spreading',
    what: 'Spreading wet glue to a thin, even film that reaches the edges.',
    needs: { patience: 0.8, force: 0.7, planning: 0.6, knowledge: 0.5 },
    floppyHurts: true,
    measures: {
      filmCv: M(0.8, 0.08, 'frac', 'how uneven the glue film is'),
    },
    faults: {
      drySpot: F('perPiece', [0.8, 0.02], [15, 3, 3], 'mm', 'leave', 'a patch is missed; the paper over it never sticks and stands as a blister'),
      puddle: F('perPiece', [0.7, 0.02], [12, 3, 3], 'mm', 'leave', 'a pool is left unspread; the paper over it soaks, darkens and cockles'),
    },
  },
  // ----- pressing ------------------------------------------------------------------------------------------
  'press.down': {
    channel: 'pressing',
    what: 'Pressing a glued piece down, edges and corners too.',
    needs: { force: 0.7, patience: 0.7, planning: 0.5 },
    floppyHurts: true,
    measures: {
      pressCv: M(0.7, 0.05, 'frac', 'how uneven the pressing is over the piece'),
    },
    faults: {
      liftedEdge: F('shareOfPerimeter', [0.35, 0.02], [2, 0.2, 0.2], 'mm', 'leave', 'pressed in the middle with a flat hand; the edges are never run along with a finger', { mark: true }),
      slide: F('perPiece', [0.3, 0.01], [3, 0.5, 0.5], 'mm', 'leave', 'pressed at an angle on wet glue: the piece skids and leaves a smear beside it'),
    },
  },
  'press.smooth': {
    channel: 'pressing',
    what: 'Smoothing out air and wrinkles from the middle outwards.',
    needs: { planning: 0.8, patience: 0.8, force: 0.6, knowledge: 0.6 },
    floppyHurts: true,
    measures: {
      cockleFactor: M(2, 0.3, 'x', 'height of the wet-glue cockle, as a multiple of a normal job'),
    },
    faults: {
      bubble: F('perPiece', [0.9, 0.03], [15, 3, 3], 'mm', 'leave', 'the edges are pressed first and the air in the middle has no way out', { rateGamma: 1.5 }),
      pressedWrinkle: F('perPiece', [0.8, 0.02], [30, 8, 8], 'mm', 'leave', 'wet paper has grown; pressing the slack flat folds it into a sharp crease', { rateGamma: 1.5 }),
    },
  },
  // ----- placing -------------------------------------------------------------------------------------------
  'place.piece': {
    channel: 'placing',
    what: 'Putting a glued piece where it was meant.',
    needs: { aim: 0.95, planning: 0.5, patience: 0.5 },
    floppyHurts: true,
    featureRefMm: 20,
    measures: {
      posSdMm: M(3.5, 0.3, 'mm', 'how far the piece lands from where it was meant, SD', { gamma: 0.6 }),
      rotSdDeg: M(9, 0.5, 'deg', 'how far it is turned, SD', { gamma: 0.6, habit: 0.3 }),
    },
    faults: {
      moved: F('perPiece', [0.3, 0.02], [5, 1, 1], 'mm', 'wipe', 'put down wrong and slid or lifted to where it should be: a glue ghost where it first touched', { fixAtMaster: 0.8 }),
    },
  },
  'place.align': {
    channel: 'placing',
    what: 'Lining pieces up: parallel to an edge, centred, evenly spaced.',
    needs: { planning: 0.9, aim: 0.85, patience: 0.7 },
    measures: {
      parallelSdDeg: M(6, 0.3, 'deg', 'how far off parallel, SD', { gamma: 0.8, habit: 0.4, length: 'twoEnds' }),
      marginSdMm: M(5, 0.3, 'mm', 'how uneven a margin or gap is, SD', { gamma: 0.8 }),
    },
    faults: {},
  },
  'place.lettering': {
    channel: 'placing',
    what: 'Setting cut-out letters in a line: spacing and baseline.',
    needs: { planning: 0.95, aim: 0.85, patience: 0.8 },
    measures: {
      rotSdDeg: M(13, 0.5, 'deg', 'turn of each letter, SD', { gamma: 1.15 }),
      baselineSdFrac: M(0.13, 0.005, 'frac', 'up-and-down scatter of each letter, as a share of the letter height, SD', { gamma: 1.15 }),
      gapCv: M(0.6, 0.04, 'frac', 'how uneven the gaps between letters are'),
      baselineDriftFrac: M(0.5, 0.01, 'frac', 'climb or sag of the whole line over ten letters, as a share of the letter height', { habit: 1, gamma: 1.5 }),
    },
    faults: {
      ranOutOfRoom: F('perLine', [0.85, 0], [0.9, 0.2, 0.2], 'frac', 'leave', 'letters are set from the left with no dry fit; the last ones are squeezed together to fit', { onlyAbove: 0.2 }),
    },
  },
  'place.sticker': {
    channel: 'placing',
    what: 'Peeling a sticker and laying it.',
    needs: { aim: 0.95, force: 0.4, planning: 0.4, patience: 0.4 },
    featureRefMm: 20,
    measures: {
      angleSdDeg: M(8, 0.7, 'deg', 'how far the sticker is turned, SD', { gamma: 0.8 }),
      posSdMm: M(3, 0.4, 'mm', 'how far it lands from where it was meant, SD', { gamma: 0.8 }),
    },
    faults: {
      trappedBubble: F('perSticker', [0.5, 0.03], [6, 2, 2], 'mm', 'leave', 'the sticker is dropped flat instead of rolled on from one edge'),
      foldedEdge: F('perSticker', [0.3, 0], [5, 2, 2], 'mm', 'leave', 'the peeled edge curls onto itself and is stuck down doubled', { onlyAbove: 0.3 }),
    },
  },
  // ----- glitter -------------------------------------------------------------------------------------------
  'glitter.pour': {
    channel: 'spreading',
    what: 'Pouring glitter over wet glue.',
    needs: { force: 0.85, aim: 0.6, patience: 0.6 },
    measures: {
      pourWanderMm: M(4, 0.5, 'mm', 'sideways drift of the pour', { gamma: 0.6 }),
      patchiness: M(1, 0.2, 'frac', 'how patchy the glitter lies on its glue', { gamma: 0.6 }),
    },
    faults: {},
  },
  'glitter.contain': {
    channel: 'tidiness',
    what: 'Keeping glitter to where it belongs (tapping off, blowing, brushing).',
    needs: { tidiness: 0.9, planning: 0.6 },
    measures: {
      strayFrac: M(0.13, 0.005, 'frac', 'share of the loose glitter left on the card off the glue'),
    },
    faults: {},
  },
  // ----- tidiness ------------------------------------------------------------------------------------------
  'tidy.hands': {
    channel: 'tidiness',
    what: 'Keeping glue and dirt off the fingers and so off the card.',
    needs: { tidiness: 0.9, knowledge: 0.4 },
    measures: {},
    faults: {
      fingerprint: F('perPiece', [0.9, 0.02], [15, 8, 8], 'mm', 'leave', 'a gluey fingertip holds the piece down, or touches glossy paper', { rateGamma: 2 }),
      strayGlue: F('perPiece', [0.9, 0.02], [6, 1.5, 1.5], 'mm', 'wipe', 'glue on a finger or the table edge is carried onto the background', { fixAtMaster: 0.8, rateGamma: 2 }),
    },
  },
  'tidy.marks': {
    channel: 'tidiness',
    what: 'Leaving no working marks: pencil lines, score lines, dents.',
    needs: { tidiness: 0.8, planning: 0.6 },
    measures: {},
    faults: {
      pencilLine: F('perPiece', [0.7, 0], [1, 1, 1], 'frac', 'rub', 'the shape was drawn on the front and cut inside or beside the line; nobody rubs it out', { onlyAbove: 0.3 }),
      handlingBend: F('perPiece', [0.75, 0.01], [30, 10, 10], 'mm', 'leave', 'a thin piece is picked up by one corner with gluey fingers and bends', { rateGamma: 2 }),
    },
  },
  'tidy.cleanup': {
    channel: 'tidiness',
    what: 'Cleaning up afterwards: glue strings, squeeze-out, stray glitter, scraps.',
    needs: { tidiness: 0.9, patience: 0.6 },
    measures: {
      leftFrac: M(1, 0.05, 'frac', 'share of the removable mess that is still there'),
    },
    faults: {},
  },
  'tidy.peel': {
    channel: 'tidiness',
    what: 'Peeling something off again (a piece, tape, a sticker) without damage.',
    needs: { patience: 0.9, knowledge: 0.7, tidiness: 0.6 },
    measures: {},
    faults: {
      skinnedPaper: F('perPeel', [0.9, 0.05], [20, 3, 3], 'mm', 'cover', 'pulled up fast and steeply: the top layer of the paper comes away with the glue'),
      residue: F('perPeel', [0.9, 0.1], [15, 3, 3], 'mm', 'rub', 'glue stays behind on the card', { fixAtMaster: 0.9 }),
    },
  },
} as const satisfies Record<string, TaskSpec>;

export type TaskId = keyof typeof TASKS;
export const TASK_IDS = Object.keys(TASKS) as TaskId[];

// ---------------------------------------------------------------------------------------------------------------
// Guarantees
// ---------------------------------------------------------------------------------------------------------------

/** From this ladder value up, a strip of tape is laid straight: no ordinary adult lays tape crooked. */
export const TAPE_GUARANTEE = {
  fromLadder: 0.5,
  /** Largest SD of the strip's angle, in degrees, at any strip length and in any context. */
  maxAngleSdDeg: 2,
  /** Largest angle any one strip may be off (2 SD, enforced by tapeLay). */
  maxAngleDeg: 4,
  /** Sideways bow of the strip in mm, at EVERY level: tape is a straight ribbon. */
  bowMm: 0,
  /** Change of width along the strip in mm, at EVERY level: the roll is slit to one width. */
  widthVarMm: 0,
  /** From this ladder value up no end is ever folded over on itself, in any context. */
  noFoldedEndFrom: 0.5,
  /** Most creases on a 40 mm strip. */
  maxWrinklesPer40mm: 0.75,
} as const;

/** A draw is never more than this many SD (the soft cap every placement slip uses). */
export const SLIP_SD_LIMIT = 2.5;

/**
 * Lettering is readable from Weekend crafter up: from ladder 0.4 no letter may be turned, shifted or thinned past
 * these, whatever the context or the user's jitter setting. The two child levels have looser limits
 * (LETTERING_LIMITS_KINDERGARTEN, LETTERING_LIMITS_DAYCARE; letteringLimitsAt blends them): Kindergarten is clumsy
 * but readable, Daycare may be really hard to read. At every level letters never swap places.
 */
export const LETTERING_LIMITS = {
  /** Largest turn of one letter, degrees (the layout's existing limit at jitter 1). */
  maxRotDeg: 12,
  /** Largest up or down shift of one letter, as a share of the letter height. */
  maxBaselineFrac: 0.12,
  /** Largest climb or sag of a whole line over its length, as a share of the letter height. */
  maxLineDriftFrac: 0.5,
  /** A gap between two letters never closes below this share of its set width (no overlap) nor opens past maxGapScale. */
  minGapScale: 0.25,
  maxGapScale: 2,
  /** A stroke never loses more than this share of its width to a cutting error (cut/toolRegion.ts LATERAL_CAP_FRAC). */
  maxStrokeLossFrac: 0.35,
  /** A cutting fault on a letter is never longer than this share of the stroke (cut/toolRegion.ts EVENT_CAP_FRAC). */
  maxEventFrac: 0.4,
} as const;

export type LetteringLimits = { readonly [K in keyof typeof LETTERING_LIMITS]: number };

/** Kindergarten (ladder 0.25): clumsy, crowded, but every word can still be read. */
export const LETTERING_LIMITS_KINDERGARTEN: LetteringLimits = {
  maxRotDeg: 18,
  maxBaselineFrac: 0.18,
  maxLineDriftFrac: 0.7,
  minGapScale: 0.15,
  maxGapScale: 2.4,
  maxStrokeLossFrac: 0.45,
  maxEventFrac: 0.5,
};

/**
 * Daycare (ladder 0): letters may be really hard to read. Turn and height scatter are the real ranges for small
 * children (up to 20 to 30 degrees, a third of the height); a gap may close to nothing (letters touch, but keep their
 * order); a stroke may lose most of its width and a cutting fault may chop most of an arm.
 */
export const LETTERING_LIMITS_DAYCARE: LetteringLimits = {
  maxRotDeg: 30,
  maxBaselineFrac: 0.3,
  maxLineDriftFrac: 1,
  minGapScale: 0,
  maxGapScale: 3,
  maxStrokeLossFrac: 0.7,
  maxEventFrac: 0.8,
};

/** From this ladder value up the full readability limits (LETTERING_LIMITS) hold. */
export const LETTERING_READABLE_FROM = 0.4;

/** The lettering limits at ladder: Daycare's at 0, Kindergarten's at 0.25, the strict ones from 0.4 up, blended between. */
export function letteringLimitsAt(ladder: number): LetteringLimits {
  const s = clamp01(finite(ladder, 0.5));
  if (s >= LETTERING_READABLE_FROM) return LETTERING_LIMITS;
  const [a, b, t] = s <= 0.25 ? [LETTERING_LIMITS_DAYCARE, LETTERING_LIMITS_KINDERGARTEN, s / 0.25] : [LETTERING_LIMITS_KINDERGARTEN, LETTERING_LIMITS, (s - 0.25) / (LETTERING_READABLE_FROM - 0.25)];
  const out = {} as { -readonly [K in keyof LetteringLimits]: number };
  for (const k of Object.keys(LETTERING_LIMITS) as (keyof LetteringLimits)[]) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The function
// ---------------------------------------------------------------------------------------------------------------

export interface MeasureValue {
  /** The typical size (an SD or RMS where the name says so). 0 at God-like for a hand measure. */
  value: number;
  /** The part that is the maker's habit (one sign for the whole card: makerTraits) and the part that is chance; value^2 = habit^2 + chance^2. */
  habit: number;
  chance: number;
  unit: MeasureSpec['unit'];
}

export interface FaultValue {
  /** How often it happens (expected count per unit, or a chance 0..1). Exactly 0 at God-like. */
  rate: number;
  unit: RateUnit;
  /** Share of them the maker notices and puts right (0..1). */
  fixShare: number;
  /** How often it is left to see: rate x (1 - fixShare). */
  visibleRate: number;
  /** Size range when it happens; [0, 0] when rate is 0. */
  sizeLo: number;
  sizeHi: number;
  sizeUnit: 'mm' | 'deg' | 'frac';
  reaction: Reaction;
}

export interface TaskSkill {
  task: TaskId;
  channel: ChannelId;
  /** The ladder value used (clamped). */
  ladder: number;
  /** 0..1: how well the maker's abilities cover what the task needs here. 1 = as well as the best real hand (and God-like). */
  ability: number;
  /** 1 - ability before the God-like ramp: 0 = reliable, 1 = hopeless. */
  clumsiness: number;
  /** beyondHumanScale and beyondPhysicsScale of the ladder value. */
  human: number;
  physics: number;
  /** The ability that falls shortest (what to practise), or null when none does. */
  limitedBy: AbilityId | null;
  measures: Record<string, MeasureValue>;
  faults: Record<string, FaultValue>;
}

const CLEAN_GUIDE_ABILITIES: readonly AbilityId[] = ['steadiness', 'twoHands'];
/** A need can be pushed past the best hand by a hard context, but not without bound. */
const MAX_NEED = 1.5;
/** A ratio of ability to need never counts as less than this (keeps the logarithm finite). */
const MIN_RATIO = 0.02;

/** What the task needs in this context: the base needs times the context factors (all independent of the ladder). */
export function taskNeeds(task: TaskId, ctx: TaskContext = {}): Partial<Record<AbilityId, number>> {
  const t: TaskSpec = TASKS[task];
  const mul: Partial<Record<AbilityId, number>> = {};
  const times = (a: AbilityId, f: number): void => void (mul[a] = (mul[a] ?? 1) * f);
  // a tight curve asks more of the hands working together and of a steady hand; a straight run asks less
  if (t.radiusRefMm !== undefined) {
    // no radius given = the reference curve; Infinity = a straight run
    const r = finite(ctx.radiusMm, ctx.radiusMm === Infinity ? Infinity : t.radiusRefMm);
    const f = r === Infinity || r <= 0 ? 0.85 : clamp(Math.pow(t.radiusRefMm / r, 0.2), 0.85, 1.25);
    times('twoHands', f);
    times('steadiness', f);
    times('patience', Math.sqrt(f));
  }
  // small work asks more aim and patience
  if (t.featureRefMm !== undefined && ctx.featureMm !== undefined && Number.isFinite(ctx.featureMm) && ctx.featureMm > 0) {
    const f = clamp(Math.pow(t.featureRefMm / ctx.featureMm, 0.3), 0.85, 1.5);
    times('aim', f);
    times('patience', Math.sqrt(f));
  }
  if (t.thickHurts && finite(ctx.thicknessMm, 0) >= 0.25) {
    times('force', 1.25);
    times('steadiness', 1.1);
  }
  if (t.floppyHurts && ctx.stiffness !== undefined) {
    const flop = 1 - clamp01(finite(ctx.stiffness, 0.5));
    times('aim', 1 + 0.2 * flop);
    times('patience', 1 + 0.25 * flop);
  }
  if (t.grainMatters) {
    const g = clamp01(finite(ctx.anisotropy, 0)) * clamp01(finite(ctx.acrossGrain, 0));
    times('knowledge', 1 + 0.35 * g);
  }
  if (ctx.guided && t.guideFactor !== undefined) for (const a of CLEAN_GUIDE_ABILITIES) times(a, t.guideFactor);
  const hurry = clamp01(finite(ctx.hurry, 0));
  const fatigue = clamp01(finite(ctx.fatigue, 0));
  if (hurry > 0) for (const a of ABILITY_IDS) times(a, 1 + 0.25 * hurry);
  if (fatigue > 0) {
    times('patience', 1 + 0.3 * fatigue);
    times('steadiness', 1 + 0.15 * fatigue);
    times('tidiness', 1 + 0.3 * fatigue);
  }
  const out: Partial<Record<AbilityId, number>> = {};
  for (const a of ABILITY_IDS) {
    const base = (t.needs as Partial<Record<AbilityId, number>>)[a];
    if (base === undefined || base <= 0) continue;
    out[a] = Math.min(MAX_NEED, base * (mul[a] ?? 1));
  }
  return out;
}

/**
 * How well the abilities at `ladder` cover the needs: the weighted geometric mean of min(1, ability / need), each
 * need weighing as much as it asks. 1 = nothing falls short.
 */
export function coverage(needs: Partial<Record<AbilityId, number>>, ladder: number): { ability: number; limitedBy: AbilityId | null } {
  let sum = 0;
  let acc = 0;
  let worst = 1;
  let limitedBy: AbilityId | null = null;
  for (const a of ABILITY_IDS) {
    const need = needs[a];
    if (need === undefined || need <= 0) continue;
    const ratio = clamp(abilityAt(a, ladder) / need, MIN_RATIO, 1);
    acc += need * Math.log(ratio);
    sum += need;
    if (ratio < worst - 1e-12) {
      worst = ratio;
      limitedBy = a;
    }
  }
  return { ability: sum > 0 ? Math.exp(acc / sum) : 1, limitedBy };
}

const lengthFactor = (law: LengthLaw | undefined, lengthMm: number | undefined): number => {
  if (!law || law === 'none' || lengthMm === undefined || !Number.isFinite(lengthMm) || lengthMm <= 0) return 1;
  // a drift builds up along a long run; an angle set by where two ends land is worse on a short strip
  return law === 'drift' ? clamp(Math.sqrt(lengthMm / 100), 0.5, 2) : clamp(Math.pow(40 / lengthMm, 0.7), 0.45, 1.6);
};

/** Share of a maker's faults they put right: nothing at Daycare, `fixAtMaster` at Master and above. */
function fixShareAt(fixAtMaster: number, ladder: number): number {
  const care = Math.sqrt(abilityAt('tidiness', ladder) * abilityAt('patience', ladder));
  return clamp01(fixAtMaster) * care * care;
}

/**
 * The skill of a maker at `ladder` (0 Daycare .. 1 God-like) on one task in one context: the ability, each error
 * size and each fault's rate and size. Under the mixer, pass the value of the task's own channel (TASKS[task].channel).
 */
export function taskSkill(ladder: number, task: TaskId, ctx: TaskContext = {}): TaskSkill {
  const t: TaskSpec = TASKS[task];
  const s = clamp01(finite(ladder, 0.5));
  const human = beyondHumanScale(s);
  const physics = beyondPhysicsScale(s);
  const { ability: cover, limitedBy } = coverage(taskNeeds(task, ctx), s);
  const c = 1 - cover;
  const measures: Record<string, MeasureValue> = {};
  for (const [name, m] of Object.entries(t.measures)) {
    const raw = m.master + (m.worst - m.master) * Math.pow(c, m.gamma ?? 1);
    let value = raw * lengthFactor(m.length, ctx.lengthMm) * ((m.kind ?? 'hand') === 'limit' ? physics : human);
    if (ctx.guided && m.guided !== undefined) value *= m.guided;
    if (m.cap !== undefined) value = Math.min(value, m.cap);
    const h = clamp01(m.habit ?? 0);
    measures[name] = { value, habit: value * h, chance: value * Math.sqrt(1 - h * h), unit: m.unit };
  }
  const faults: Record<string, FaultValue> = {};
  const smallCap = ctx.featureMm !== undefined && Number.isFinite(ctx.featureMm) && ctx.featureMm > 0 ? letteringLimitsAt(s).maxEventFrac * ctx.featureMm : Infinity;
  for (const [name, f] of Object.entries(t.faults)) {
    const c0 = f.onlyAbove ?? 0;
    const ce = c0 > 0 ? clamp01((c - c0) / (1 - c0)) : c;
    const isCount = f.rate.unit === 'per100mm';
    let rate = (f.rate.master + (f.rate.worst - f.rate.master) * Math.pow(ce, f.rate.gamma ?? 1)) * human;
    if (c0 > 0 && ce <= 0) rate = 0;
    if (!isCount) rate = clamp01(rate);
    const fixShare = rate > 0 ? fixShareAt(f.fixAtMaster ?? 0, s) : 0;
    let sizeHi = 0;
    let sizeLo = 0;
    if (rate > 0) {
      // a mark shrinks with the clumsiness; an accident only with its square root; neither below what the eye can see
      sizeHi = Math.max(f.size.minVisible, f.size.master + (f.size.worst - f.size.master) * (f.mark ? c : Math.sqrt(c)));
      if (f.smallWorkCap && f.size.unit === 'mm') sizeHi = Math.min(sizeHi, smallCap);
      sizeLo = Math.min(sizeHi, Math.max(f.size.minVisible, 0.4 * sizeHi));
    }
    faults[name] = { rate, unit: f.rate.unit, fixShare, visibleRate: rate * (1 - fixShare), sizeLo, sizeHi, sizeUnit: f.size.unit, reaction: f.reaction };
  }
  return { task, channel: t.channel, ladder: s, ability: 1 - c * human, clumsiness: c, human, physics, limitedBy: c > 1e-9 ? limitedBy : null, measures, faults };
}

/** The lowest ladder value (in steps of 0.01) from which the task's clumsiness stays at or below `limit` in this context; 1 when only God-like manages. */
export function reliableFrom(task: TaskId, ctx: TaskContext = {}, limit = 0.15): number {
  for (let i = 0; i <= 75; i++) if (taskSkill(i / 100, task, ctx).clumsiness <= limit) return i / 100;
  return 1;
}

// ---------------------------------------------------------------------------------------------------------------
// Tape and lettering: the guaranteed forms
// ---------------------------------------------------------------------------------------------------------------

export interface TapeLay {
  /** SD and largest value of the strip's turn (degrees) and of its offset (mm). */
  angleSdDeg: number;
  angleMaxDeg: number;
  offsetSdMm: number;
  offsetMaxMm: number;
  /** Always 0: a strip of tape is straight and equally wide all the way. */
  bowMm: number;
  widthVarMm: number;
  /** Chance that one end is folded over on itself, askew, sticky back showing. */
  foldedEndChance: number;
  wrinklesPer40mm: number;
  bubblesPerStrip: number;
}

/** How a strip of tape is laid at `ladder`, with TAPE_GUARANTEE enforced from Weekend crafter up. */
export function tapeLay(ladder: number, ctx: TaskContext = {}): TapeLay {
  const s = clamp01(finite(ladder, 0.5));
  const laid = taskSkill(s, 'tape.lay', ctx);
  const lay = laid.measures;
  const sm = taskSkill(s, 'tape.smooth', ctx).measures;
  let angleSd = lay.angleSdDeg.value;
  let wrinkles = sm.wrinklesPer40mm.value;
  let angleMax = SLIP_SD_LIMIT * angleSd;
  if (s >= TAPE_GUARANTEE.fromLadder) {
    angleSd = Math.min(angleSd, TAPE_GUARANTEE.maxAngleSdDeg);
    angleMax = Math.min(SLIP_SD_LIMIT * angleSd, TAPE_GUARANTEE.maxAngleDeg);
    wrinkles = Math.min(wrinkles, TAPE_GUARANTEE.maxWrinklesPer40mm);
  }
  return {
    angleSdDeg: angleSd,
    angleMaxDeg: angleMax,
    offsetSdMm: lay.offsetSdMm.value,
    offsetMaxMm: SLIP_SD_LIMIT * lay.offsetSdMm.value,
    bowMm: TAPE_GUARANTEE.bowMm,
    widthVarMm: TAPE_GUARANTEE.widthVarMm,
    foldedEndChance: s >= TAPE_GUARANTEE.noFoldedEndFrom ? 0 : laid.faults.foldedEnd.rate,
    wrinklesPer40mm: wrinkles,
    bubblesPerStrip: sm.bubblesPerStrip.value,
  };
}

export interface LetteringPlacement {
  /** SD and hard limit of each letter's turn (degrees). */
  rotSdDeg: number;
  rotMaxDeg: number;
  /** SD and hard limit of each letter's up or down shift, as a share of the letter height. */
  baselineSdFrac: number;
  baselineMaxFrac: number;
  /** Climb or sag of the whole line over ten letters (share of the letter height; sign from makerTraits) and its limit over the line. */
  lineDriftFrac: number;
  lineDriftMaxFrac: number;
  /** Unevenness of the gaps, and the range a gap is kept in as a multiple of its set width. */
  gapCv: number;
  gapMinScale: number;
  gapMaxScale: number;
  /** Chance that the end of a line is squeezed, and how much the last gaps shrink. */
  squeezeChance: number;
  squeezeFrac: number;
}

/** How cut-out letters are set in a line at `ladder`, inside letteringLimitsAt(ladder): readable from Weekend crafter up. */
export function letteringPlacement(ladder: number, ctx: TaskContext = {}): LetteringPlacement {
  const r = taskSkill(ladder, 'place.lettering', ctx);
  const m = r.measures;
  const L = letteringLimitsAt(ladder);
  const rotSd = Math.min(m.rotSdDeg.value, L.maxRotDeg / SLIP_SD_LIMIT);
  const baseSd = Math.min(m.baselineSdFrac.value, L.maxBaselineFrac / SLIP_SD_LIMIT);
  const gapCv = m.gapCv.value;
  const squeeze = r.faults.ranOutOfRoom;
  return {
    rotSdDeg: rotSd,
    rotMaxDeg: Math.min(L.maxRotDeg, SLIP_SD_LIMIT * rotSd),
    baselineSdFrac: baseSd,
    baselineMaxFrac: Math.min(L.maxBaselineFrac, SLIP_SD_LIMIT * baseSd),
    lineDriftFrac: m.baselineDriftFrac.value,
    lineDriftMaxFrac: Math.min(L.maxLineDriftFrac, 3 * m.baselineDriftFrac.value),
    gapCv,
    gapMinScale: Math.max(L.minGapScale, 1 - SLIP_SD_LIMIT * gapCv),
    gapMaxScale: Math.min(L.maxGapScale, 1 + SLIP_SD_LIMIT * gapCv),
    squeezeChance: squeeze.rate,
    squeezeFrac: Math.min(1 - L.minGapScale, squeeze.sizeHi),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// One maker, one sitting: habits and moods that tie the faults of a card together
// ---------------------------------------------------------------------------------------------------------------

/** 32-bit integer hash (same recipe as cut/scale.ts hash32; repeated here so model/ imports nothing from cut/). */
function hash32(a: number, b: number): number {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(((b | 0) + 0x7f4a7c15) | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
const u01 = (seed: number, k: number): number => hash32(seed, k) / 4294967296;
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

export interface MakerTraits {
  /** One maker in ten is left-handed; every habit below mirrors with the hand. */
  leftHanded: boolean;
  /** +1 = turns things clockwise (tape, stickers, pieces, letters), -1 = anticlockwise. Multiply a measure's `habit` by it. */
  turnSign: 1 | -1;
  /** +1 = a line of letters climbs to the right, -1 = it sags. */
  lineSign: 1 | -1;
  /** +1 = cuts on the waste side of the line (leaves paper), -1 = cuts into the shape. */
  cutSideSign: 1 | -1;
  /** Which way round a shape the scissors go: anticlockwise for a right hand (the line stays in view). */
  cutsClockwise: boolean;
  /** The corner of a piece the pressing hand reaches last (0..3, from top left clockwise): where lifts gather. */
  weakCorner: 0 | 1 | 2 | 3;
}

/** The fixed habits of the maker of one card: a pure function of the card's seed. */
export function makerTraits(seed: number): MakerTraits {
  const sd = Number.isFinite(seed) ? Math.floor(seed) : 0;
  const leftHanded = u01(sd, 1) < 0.1;
  const flip = leftHanded ? -1 : 1;
  // a right hand tends to turn things clockwise and to let a line climb; three makers in four follow their hand
  const follow = (k: number): 1 | -1 => ((u01(sd, k) < 0.75 ? 1 : -1) * flip) as 1 | -1;
  return {
    leftHanded,
    turnSign: follow(2),
    lineSign: follow(3),
    cutSideSign: u01(sd, 4) < 0.8 ? 1 : -1,
    cutsClockwise: leftHanded,
    weakCorner: (Math.floor(u01(sd, 5) * 4) % 4) as 0 | 1 | 2 | 3,
  };
}

/**
 * The mood of one piece: how rushed it was and how late in the sitting it came. Both feed TaskContext, so every task
 * on the same piece gets harder together (a rushed piece is badly cut AND badly glued). `index` of `count` is the
 * piece's place in the order the card was made. Pure: the same seed and key always give the same mood.
 */
export function pieceState(seed: number, pieceKey: string, index = 0, count = 1): { hurry: number; fatigue: number } {
  const sd = hash32(Number.isFinite(seed) ? Math.floor(seed) : 0, hashString(pieceKey));
  // most pieces are made calmly; about one in five is rushed
  const u = u01(sd, 11);
  const hurry = u < 0.8 ? 0.15 * (u / 0.8) : 0.15 + 0.85 * ((u - 0.8) / 0.2);
  const n = Math.max(1, Math.floor(finite(count, 1)));
  const i = clamp(Math.floor(finite(index, 0)), 0, n - 1);
  // tiredness sets in over a long card: none for the first eight pieces, full by the fortieth
  const fatigue = n <= 1 ? 0 : clamp01((i - 8) / 32);
  return { hurry, fatigue };
}

// ---------------------------------------------------------------------------------------------------------------
// The kit: skill also sets the grade of the tools at hand (never which tool may be used)
// ---------------------------------------------------------------------------------------------------------------

/**
 * From which part of the ladder on a maker reaches for a tool now and then, and from where always. In between it depends on the
 * piece (kitUse), so nothing on the card changes all at once while the skill slider moves. The five levels lie outside these
 * ranges or on their ends.
 */
export const KIT_RANGE = { ruler: [0.25, 0.5], tapeDispenser: [0.25, 0.5], boneFolder: [0.5, 0.7] } as const;
/** How much more skill takes one piece from done by hand to done with the tool. */
const KIT_SOFT = 0.1;

/**
 * How far this piece (`seed`) is made with a tool, 0 = by hand .. 1 = with it. Every piece starts at a skill of its own, evenly
 * spread over KIT_RANGE: the more skill, the more pieces, and a piece never goes back.
 */
export function kitUse(ladder: number, tool: keyof typeof KIT_RANGE, seed: number): number {
  const [from, to] = KIT_RANGE[tool];
  const start = from + (to - from - KIT_SOFT) * (hashSeed(seed, 'kit', tool) / 4294967296);
  const t = clamp01((clamp01(finite(ladder, 0.5)) - start) / KIT_SOFT + 1e-9);
  return t * t * (3 - 2 * t);
}

export interface Kit {
  /** Straight knife cuts and tears run against a steel ruler. */
  ruler: boolean;
  /** Tape comes off a dispenser with a serrated cutter (a clean, square, toothed end). */
  tapeDispenser: boolean;
  /** Folds are scored and burnished with a bone folder. */
  boneFolder: boolean;
  /** A self-healing cutting mat under the knife. */
  cuttingMat: boolean;
  /** Small pieces are placed with tweezers. */
  tweezers: boolean;
  /** Working length of the scissors blades in mm: short blunt safety scissors, household scissors, then small detail scissors. */
  scissorsBladeMm: number;
  /** Width of the glue bottle's nozzle in mm (a clogged, cut-open nozzle at the low end, a fine tip at the top). */
  glueNozzleMm: number;
}

/** The accessories a maker at `ladder` has to hand (kitUse: how often they are used). Monotone: a higher level never loses one. */
export function kitFor(ladder: number): Kit {
  const s = clamp01(finite(ladder, 0.5));
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);
  return {
    ruler: s > KIT_RANGE.ruler[0],
    tapeDispenser: s > KIT_RANGE.tapeDispenser[0],
    cuttingMat: s >= 0.45,
    boneFolder: s > KIT_RANGE.boneFolder[0],
    tweezers: s >= 0.7,
    scissorsBladeMm: s < 0.5 ? lerp(45, 90, s / 0.5) : lerp(90, 40, (s - 0.5) / 0.25),
    glueNozzleMm: lerp(4, 0.8, s / 0.75),
  };
}
