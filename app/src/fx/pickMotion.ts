/**
 * How a craft box thing is taken off the card: a tug where it is glued, then away. Pure numbers; fx/overlay/pickOff.ts draws.
 * `holds` 0..1 is how firmly the glue has it (tear.ts glueHolds): a loose thing comes at once.
 */
import { clamp01, smooth } from './types';

/** How long the tug takes before it comes free. */
export const tugMs = (holds: number): number => 80 + 260 * clamp01(holds);
/** From free to out of sight. */
export const AWAY_MS = 560;
export const pickMs = (holds: number): number => tugMs(holds) + AWAY_MS;

export interface PickPose {
  /** Height off the card, mm. */
  lift: number;
  /** Drawn out towards the hand, share of its size, while the glue still has it. */
  stretch: number;
  /** 0 on its spot .. 1 gone. */
  away: number;
  /** It has come off. */
  free: boolean;
  /** Yarn: the share of its length that is off the card. */
  pulled: number;
  /** What is left on the card (glue, fibres): how much of it shows. */
  left: number;
}

export function pickPose(t: number, holds: number): PickPose {
  const h = clamp01(holds), tug = tugMs(h), total = pickMs(h);
  if (t <= 0) return { lift: 0, stretch: 0, away: 0, free: false, pulled: 0, left: 0 };
  const free = t >= tug;
  const k = clamp01(t / tug), go = clamp01((t - tug) / AWAY_MS);
  // while held it gives a little, more and more; let go, it springs up and the hand carries it off
  const held = 1.6 * h * k * k + 0.8 * k;
  return {
    lift: free ? held + 9 * smooth(go * 2.5) + 6 * go : held,
    stretch: free ? 0 : 0.07 * h * k * k,
    away: go * go,
    free,
    pulled: free ? 0.12 + 0.88 * smooth(go / 0.65) : 0.12 * k * k,
    // (it is there for a moment, then it is not shown any more)
    left: free ? 1 - smooth((t - (total - 180)) / 180) : 0,
  };
}
