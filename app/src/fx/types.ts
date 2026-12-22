/**
 * Delete animations (docs/REQUIREMENTS.md DOC-140..184): the words every fx module shares. Pure, no DOM.
 *
 * A delete has two stages: REMOVAL from the card (lifted, peeled, bent off, ripped, wiped) and DISPOSAL (laid aside,
 * crumpled, torn up, flicked away, ...). Which pair plays is an `Outcome`: chosen once per piece and action from a seed,
 * then kept with the undo step (fx/registry.ts), so redo and undo show exactly what was seen. Lengths are mm on the card.
 */
import type { DiscardManner } from '../desk/types';
import type { EditMode } from '../state/mode';
import type { GlueTypeId, PaperTypeId, Vec2 } from '../model/types';

export type Removal = 'lift' | 'peel' | 'bend' | 'rip' | 'wipe';
export type Disposal =
  | 'aside' // laid on the desk
  | 'crumple' // squeezed into a ball and tossed
  | 'tear-up' // torn into 2-4 parts
  | 'flick' // flicked away
  | 'wad' // tape: rolled into a sticky lump
  | 'fold' // sticker: folded onto its own sticky side
  | 'hand' // Cut: lifted into the hand
  | 'gone'; // glue: wiped away, nothing is left

export const REMOVALS: readonly Removal[] = ['lift', 'peel', 'bend', 'rip', 'wipe'];
export const DISPOSALS: readonly Disposal[] = ['aside', 'crumple', 'tear-up', 'flick', 'wad', 'fold', 'hand', 'gone'];

/** Corner of the piece's own box: 0 top left, 1 top right, 2 bottom right, 3 bottom left. */
export type Corner = 0 | 1 | 2 | 3;

export interface Outcome {
  removal: Removal;
  disposal: Disposal;
  /** Everything that varies (paths, creases, toss, timing) is drawn from this. */
  seed: number;
  /** Where the curl (or the rip) starts; the peel marks start there too (DOC-141). */
  corner: Corner;
  /** Share of the piece's area that stays glued to the card (0 = none; DOC-140). */
  scrap: number;
  /** How many parts leave the card (1 = whole). Removal 'rip' with 2: in half; with 1: a corner stays behind (scrap > 0) or a short tear. */
  parts: 1 | 2 | 3 | 4;
  /** 0 unhurried .. 1 brisk: only ever makes the motion quicker (DOC-159). Not written by encodeOutcome. */
  tempo: number;
}

export type FxKind = 'paper' | 'letter' | 'sticker' | 'tape' | 'glue';

/** What the choice of an outcome depends on. */
export interface OutcomeInput {
  kind: FxKind;
  mode: EditMode;
  /** The piece is held by something (false = loose, or Dry fit). */
  glued: boolean;
  glue: GlueTypeId;
  /** Seconds since it was glued; absent = the glue has set. */
  ageSeconds?: number;
  paper: PaperTypeId;
  /** The piece's box in its own axes, mm. */
  wMm: number;
  hMm: number;
  /** Ladder skill 0..1 of the piece. */
  skill: number;
  /** 0..1 estimates (fx/mood.ts); 0 when Lively paper is off. */
  pace: number;
  frustration: number;
  /** Cut (Ctrl+X) instead of Delete. */
  cut?: boolean;
  /** How the desk says it was thrown away, when it has recorded this delete: that is what will then lie there. */
  thrown?: DiscardManner;
  /** Whether and how it tears, when the edit has decided that (tear.ts tearOf); absent = the dice here decide. */
  tear?: 'small' | 'half' | null;
  /** The share of a small rip's torn-off bit. */
  tearShare?: number;
  seed: number;
  /** The corner the peel marks start from, when the lift left any. */
  markCorner?: Corner;
}

export type Pt = Vec2;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Clamp to 0..1; NaN counts as 0. */
export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
