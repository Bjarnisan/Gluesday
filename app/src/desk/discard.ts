/**
 * How a deleted piece is got rid of (DOC-195). Decided once per delete from skill, glue, paper and mood; only the answer is
 * stored. The desk owns this choice: a delete animation should read the newest discard event instead of rolling its own dice.
 */
import { mulberry32 } from '../util/random';
import type { DiscardManner } from './types';
import { along, clamp01 } from './skill';

export interface DiscardArgs {
  /** Tidiness, 0..1. */
  skill: number;
  /** It was stuck down, so it came off damaged. */
  glued: boolean;
  thicknessMm: number;
  /** 0 calm .. 1 fed up (`moodFrom`). */
  mood: number;
  sticker?: boolean;
  /** How many separate paper pieces (letters). */
  parts: number;
  seed: number;
  /** It tears through as it comes off (fx/tear.ts decides; absent = this file's own odds). */
  torn?: boolean;
}

const BALL = [[0, 0.5], [0.25, 0.34], [0.5, 0.12], [0.75, 0.03], [1, 0]] as const;
const RIP = [[0, 0.24], [0.25, 0.2], [0.5, 0.12], [0.75, 0.04], [1, 0]] as const;
/** A fed-up maker crumples this much more often (percentage points / 100). */
export const MOOD_BALL = 0.2;

export function discardChances(a: Pick<DiscardArgs, 'skill' | 'glued' | 'thicknessMm' | 'mood'>): { ball: number; ripped: number } {
  const human = a.skill >= 0.75 ? 1 - (clamp01(a.skill) - 0.75) * 4 : 1; // (a God-like maker is never fed up)
  const thin = 1 - 0.75 * clamp01((a.thicknessMm - 0.3) / 0.7); // card does not crumple
  const ball = clamp01((along(BALL, a.skill) + (a.glued ? 0.06 * human : 0) + MOOD_BALL * clamp01(a.mood) * human) * thin);
  return { ball, ripped: Math.min(1 - ball, along(RIP, a.skill) * (a.glued ? 1.25 : 1)) };
}

export function decideDiscard(a: DiscardArgs): { how: DiscardManner; far?: number } {
  if (a.sticker) return { how: 'wad' };
  const rnd = mulberry32(a.seed);
  const { ball, ripped } = discardChances(a);
  const u = rnd();
  if (a.torn && a.parts === 1) return { how: 'ripped' };
  if (u < ball) {
    const far = Math.round(clamp01(a.mood) * (0.5 + 0.5 * rnd()) * 100) / 100;
    return far > 0 ? { how: 'ball', far } : { how: 'ball' };
  }
  if (a.parts > 1) return { how: 'scattered' };
  return { how: u < ball + ripped && a.torn !== false ? 'ripped' : 'aside' };
}

/** Deletes and undos inside this window count towards the mood. */
export const MOOD_WINDOW_MS = 60_000;
/** 0 for the odd delete, 1 when five or more came within a minute. `times`: when they happened, `now` included or not. */
export function moodFrom(times: readonly number[], now: number): number {
  const n = times.filter((t) => t <= now && now - t < MOOD_WINDOW_MS).length;
  return clamp01((n - 1) / 4);
}
