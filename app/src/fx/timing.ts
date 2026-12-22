/**
 * When things happen (DOC-159, 163, 172, 174, 176, 179, 182). All in ms from the moment of the delete.
 */
import { hashSeed, mulberry32 } from '../util/random';
import { clamp, clamp01, lerp, smooth, type FxKind, type Outcome } from './types';

/** Reduced motion, or Animate removing pieces off: one short fade. */
export const FADE_MS = 90;
/** A jump in the History list. */
export const JUMP_FADE_MS = 120;
export const UNDO_MAX_MS = 400;
export const TOTAL_MIN_MS = 160;
/** The longest one piece moves. With the wait for the engine a delete is over within 1 s, a rip in half within 1.5 s. */
export const TOTAL_MAX_MS = 850;
export const HALF_MAX_MS = 1250;
/** The slowest way off the card. */
export const REMOVE_MAX_MS = 400;

export interface Timeline {
  /** Free of the card at this moment. */
  removeMs: number;
  /** Laid down, in the hand or gone. */
  totalMs: number;
  /** A small rip: the last part of `totalMs`, in which the corner that stayed is pulled off too. */
  pullMs?: number;
}

/** The second short pull that takes the corner a small rip left behind. */
export const PULL_MS = 200;

export function timelineFor(o: Outcome, diagMm: number, kind: FxKind): Timeline {
  const rng = mulberry32(hashSeed(o.seed, 'timing'));
  const vary = (): number => 0.92 + 0.16 * rng(); // +-8 % per stage
  const quick = 1 - 0.3 * clamp01(o.tempo); // (a brisk hand is only ever quicker)
  const size = clamp01(diagMm / 200);
  if (o.removal === 'rip' && o.parts > 1) {
    // in half: the first part is free early, the second peel takes the rest of the time
    const totalMs = Math.min(HALF_MAX_MS, lerp(1080, 1200, size) * vary() * (1 - 0.15 * clamp01(o.tempo)));
    return { removeMs: totalMs * 0.38, totalMs };
  }
  let rem: number;
  if (kind === 'sticker') rem = lerp(240, 345, size); // tight curl, front runs the length of it
  else if (o.removal === 'lift') rem = lerp(120, 160, size);
  else if (o.removal === 'peel') rem = lerp(180, 290, size);
  else if (o.removal === 'bend') rem = lerp(140, 200, size);
  else if (o.removal === 'rip') rem = lerp(220, 330, size);
  else rem = lerp(170, 260, size);
  const DISPOSE: Record<Outcome['disposal'], number> = { aside: 260, crumple: 440, 'tear-up': 460, flick: 230, wad: 400, fold: 470, hand: 130, gone: 60 };
  const removeMs = Math.min(REMOVE_MAX_MS, rem * vary() * quick);
  const totalMs = clamp(removeMs + DISPOSE[o.disposal] * vary() * quick, TOTAL_MIN_MS, TOTAL_MAX_MS);
  // (a corner left behind is pulled off after the piece has gone)
  return o.removal === 'rip' && o.scrap > 0 ? { removeMs, totalMs: totalMs + PULL_MS, pullMs: PULL_MS } : { removeMs, totalMs };
}

/** The same course, played faster when it has to fit into `maxMs` (several pieces at once start one after another). */
export function fitTimeline(t: Timeline, maxMs: number): Timeline {
  if (t.totalMs <= maxMs) return t;
  const k = maxMs / t.totalMs;
  return { removeMs: t.removeMs * k, totalMs: maxMs, ...(t.pullMs ? { pullMs: t.pullMs * k } : {}) };
}

/** How long the undo of a delete that took `totalMs` plays. */
export const reverseMs = (totalMs: number): number => clamp(totalMs * 0.55, 140, UNDO_MAX_MS);

/** The moment of the delete shown `t` ms into its undo: from the end back to 0. */
export const reverseTime = (t: number, ms: number, totalMs: number): number => totalMs * (1 - smooth(t / ms));

/** For keeps: a crumpled or torn piece comes back in a few jerky snaps instead of one smooth move (0..1). */
export function jerky(u: number, seed: number, snaps = 4): number {
  const x = clamp01(u);
  if (x >= 1) return 1;
  const rng = mulberry32(hashSeed(seed, 'snaps'));
  const at = Array.from({ length: snaps - 1 }, (_, i) => (i + 1 + (rng() - 0.5) * 0.5) / snaps);
  const edges = [0, ...at, 1];
  const i = edges.findIndex((e, k) => k > 0 && x < e) - 1;
  const local = (x - edges[i]) / (edges[i + 1] - edges[i]);
  // hold for the first half of each part, then snap
  return (i + smooth((local - 0.5) / 0.5)) / snaps;
}

/** Length of one pose at a maker skill: stop-motion for small hands, smooth from Weekend crafter + upwards. */
export const poseMs = (skill: number): number => (skill < 0.125 ? 125 : skill < 0.375 ? 83 : skill < 0.625 ? 42 : 0);

/** The time the DEFORMATION is drawn at (travel, tosses and fades use `t` itself). The end pose is always reached. */
export const posedTime = (t: number, stepMs: number, endMs: number): number => (stepMs <= 0 || t >= endMs ? Math.min(t, endMs) : Math.floor(t / stepMs) * stepMs);

// ---- several at once --------------------------------------------------------------------------------------------------------

export const FULL_MAX = 10;
export const LETTERS_MAX = 10;
export const LAST_START_MS = 300;

export interface StaggerItem {
  id: string;
  /** Place in the stack (higher = on top). */
  z: number;
  areaMm2: number;
}
export interface StaggerSlot {
  id: string;
  startMs: number;
  /** One of the largest: gets its own motion. The rest share a lift and fade. */
  full: boolean;
}

/** Top piece first, 25-45 ms apart, the last one at most 300 ms after the first. */
export function stagger(items: readonly StaggerItem[]): StaggerSlot[] {
  const full = new Set(
    [...items].sort((a, b) => b.areaMm2 - a.areaMm2 || b.z - a.z).slice(0, FULL_MAX).map((i) => i.id),
  );
  const gap = items.length > 1 ? clamp(LAST_START_MS / (items.length - 1), 25, 45) : 0;
  return [...items].sort((a, b) => b.z - a.z).map((it, i) => ({ id: it.id, startMs: Math.min(LAST_START_MS, i * gap), full: full.has(it.id) }));
}
