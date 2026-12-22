/**
 * The skill table of a glue brush bead (hot glue, PVA squeeze line, glue stick): the hand that squeezes the bead.
 *
 * The skill is a LADDER value 0..1 (model/skill.ts: Daycare 0 .. God-like 1). It is the glue layer's stored `laid.skill`
 * if it has one, else the project's default skill (as the tape strips resolve it: gluePass.ts). Every table below has
 * one value per ladder knot (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like repeats Master and is
 * then cut by `beyondHumanScale`: a perfectly even, uniform bead, no mistakes at all).
 *
 * The Weekend crafter row (ladder 0.5, the default styles' skill) is the plain look the brush had before the hand existed:
 * every multiplier is 1 and every extra is 0 there, so a card at the default skill is unchanged.
 *
 * Pure and DOM-free (safe in a Web Worker).
 */
import { beyondHumanScale } from '../model/skill';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function lerpKnots(vals: readonly number[], s: number): number {
  const t = clamp01(s) * 4;
  const i = Math.min(3, Math.floor(t));
  return vals[i] + (vals[i + 1] - vals[i]) * (t - i);
}

/** Multiplier on the bead's width wobble (1 = the plain look: about +-25% on a hot-glue rope; Daycare about +-35%+). */
export const BEAD_WOBBLE = [1.6, 1.3, 1, 0.5, 0.5] as const;
/** Size of the blobs (fraction of the width added where too much glue came out). */
export const BEAD_BLOB = [0.55, 0.3, 0, 0, 0] as const;
/** Depth of the thin spots (fraction of the width lost where the squeeze let up). */
export const BEAD_THIN = [0.45, 0.25, 0, 0, 0] as const;
/** Raggedness of the lifted-off end (fraction of the width the tail wanders sideways). */
export const BEAD_RAG = [0.5, 0.3, 0, 0, 0] as const;
/** Multiplier on the nozzle-start blob. */
export const BEAD_START = [1.4, 1.2, 1, 0.6, 0.6] as const;
/** Narrowest the end gets (fraction of the width): a steady hand leaves a rounded end, a clumsy one drags it out to a needle. */
export const BEAD_TAIL_MIN = [0.14, 0.26, 0.55, 0.75, 0.75] as const;
/** Expected extra stray strings dragged off the end of a bead. */
export const BEAD_STRAY = [1.6, 0.8, 0, 0, 0] as const;

export interface BeadHand {
  /** The ladder value (0..1) this was made from. */
  skill: number;
  /** True at God-like: nothing varies. */
  perfect: boolean;
  wobble: number;
  blob: number;
  thin: number;
  rag: number;
  start: number;
  tailMin: number;
  stray: number;
}

/** The hand at a ladder value; monotone: a worse hand wobbles, blobs and strays more, and everything is exactly even at God-like. */
export function beadHand(skill: number): BeadHand {
  const s = clamp01(Number.isFinite(skill) ? skill : 0.5);
  const h = beyondHumanScale(s);
  return {
    skill: s,
    perfect: h === 0,
    wobble: lerpKnots(BEAD_WOBBLE, s) * h,
    blob: lerpKnots(BEAD_BLOB, s) * h,
    thin: lerpKnots(BEAD_THIN, s) * h,
    rag: lerpKnots(BEAD_RAG, s) * h,
    start: h === 0 ? 0 : lerpKnots(BEAD_START, s),
    tailMin: lerpKnots(BEAD_TAIL_MIN, s),
    stray: lerpKnots(BEAD_STRAY, s) * h,
  };
}

/**
 * Uneven pressure along the bead: a width factor around 1 from the blobs (smooth bumps) and thin spots (smooth dips) at arc
 * length s (mm). `noise` is a smooth 0..1 noise of s (the caller's own noise1 with a seed); exactly 1 for a hand with neither.
 */
export function pressureFactor(hand: BeadHand, n: number): number {
  if (hand.blob <= 0 && hand.thin <= 0) return 1;
  const up = n > 0.7 ? Math.min(1, (n - 0.7) / 0.18) : 0;
  const dn = n < 0.3 ? Math.min(1, (0.3 - n) / 0.18) : 0;
  return 1 + hand.blob * up * up * (3 - 2 * up) - hand.thin * dn * dn * (3 - 2 * dn);
}
