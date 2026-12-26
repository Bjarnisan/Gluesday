/**
 * What the hands look like, as plain numbers: outlines made of round-ended strips, and where each cut-out is folded. A right hand seen
 * from above, mm from the middle of the palm, y towards the finger tips, thumb on the left. The left hand is the same, mirrored.
 */
import type { Vec2 } from '../model/types';

/** Two round ends and what lies between them: ax, ay, bx, by, radius at a, radius at b. */
export type Limb = readonly [number, number, number, number, number, number];

/**
 * open = fingers spread (it can close round a thing), flat = fingers side by side (smoothing, pressing down), pinch = fingers on top of a
 * piece and thumb under it, tips = a small piece between the ends of forefinger and thumb, the others bent out of the way, point = one finger
 * out, grip = closed round a tool, snip = forefinger and thumb in the rings of a pair of scissors.
 *
 * The hand is seen from above, palm down: the back of the hand and the fingers lie over whatever is held, the thumb under it and under the
 * palm. A thumb that is cut on its own is drawn first; the piece or the tool goes between it and the hand (the scissors' thumb goes through
 * its ring).
 */
export type PoseId = 'open' | 'flat' | 'pinch' | 'tips' | 'point' | 'grip' | 'snip';

export interface Cutout {
  limbs: readonly Limb[];
  /** With an arm: cuff and sleeve are glued on. */
  arm: boolean;
  /** It lies over the piece that the hand holds (the hand with its fingers); absent = under it (a thumb of its own). */
  over?: boolean;
  /** Its fingers can be folded one by one: where one ends and the next begins (x at KNUCKLES and at the top). */
  between?: readonly (readonly [number, number])[];
  /** Its thumb is folded too (THUMB_FOLD). */
  thumb?: boolean;
}

/** Folds across the hand: wrist, knuckles, and the two joints of the fingers. */
export const WRIST = -44, KNUCKLES = 23, JOINT = 43, JOINT2 = 60;
/** The end of the longest finger. */
export const TIP = 84;
/** Pixels of a picture of a hand per mm. */
export const PX = 5;
/** What the picture of a cut-out covers: to the sides, up, and down along the arm. */
export const SIDE = 68, ABOVE = 90, BELOW = 330;

const PALM: Limb = [0, -20, 1, 10, 27, 31];
const HEEL: Limb = [0, -26, 0, -70, 22, 22];
const THUMB: Limb = [-17, -20, -53, 12, 13, 9];

/** The thumb of a spread hand folds across here: from the notch beside the palm, and which way it points. */
export const THUMB_FOLD = { at: [-29, 5] as Vec2, to: [-0.747, 0.665] as Vec2, joint: 16, side: [-40, 19] as Vec2 };

export const POSES: Record<PoseId, readonly Cutout[]> = {
  open: [{
    limbs: [PALM, HEEL, THUMB, [-25, 15, -34, 61, 9, 7.6], [-8.5, 22, -11, 76, 9, 7.8], [8.5, 22, 11.5, 72, 9, 7.6], [25, 13, 34.5, 53, 8.4, 6.8]],
    arm: true,
    over: true,
    between: [[-17, -23], [0, 0.5], [17, 23]],
    thumb: true,
  }],
  flat: [{
    limbs: [PALM, HEEL, [-17, -20, -46, 22, 13, 9], [-24.5, 15, -27, 62, 8.8, 7.6], [-8.2, 22, -9, 76, 8.8, 7.8], [8.2, 22, 9.5, 71, 8.8, 7.6], [24, 13, 27.5, 53, 8.2, 6.8]],
    arm: true,
    over: true,
    between: [[-16.4, -18], [0, 0.2], [16.4, 18.6]],
  }],
  // (the fingers are bent down onto the piece: from above they end just beyond where the thumb meets them underneath)
  pinch: [
    { limbs: [[-18, -22, -37, 9, 14.5, 11], [-37, 9, -13, 53, 11, 8.2]], arm: false },
    { limbs: [[2, -20, 2, 6, 24, 25], HEEL, [-12, 12, -10, 52, 9, 7.6], [2, 14, 3, 55, 9, 7.8], [15, 10, 15, 49, 8.6, 7.2], [25, 2, 25, 38, 8, 6.6]], arm: true, over: true },
  ],
  tips: [
    { limbs: [[-18, -22, -37, 11, 14.5, 11], [-37, 11, -14, 58, 11, 7.2]], arm: false },
    { limbs: [[2, -20, 2, 6, 24, 25], HEEL, [-13, 12, -9, 65, 9, 7.2], [3, 14, 4, 47, 9, 8.2], [16, 8, 16, 38, 8.6, 7.8], [25, 0, 25, 25, 8, 7.2]], arm: true, over: true },
  ],
  point: [
    { limbs: [[-24, -22, -32, 0, 13, 12], [-32, 0, -8, 20, 12, 8.6]], arm: false },
    { limbs: [[1, -20, 1, 8, 26, 29], HEEL, [-21, 14, -20, 74, 9.2, 7.6], [-4, 22, -4, 32, 9.4, 9.2], [12, 21, 12.5, 30, 9.2, 9], [26, 13, 26.5, 21, 8.4, 8]], arm: true, over: true },
  ],
  grip: [
    { limbs: [[-22, -22, -38, 7, 14, 11], [-38, 7, -17, 39, 11, 8.4]], arm: false },
    { limbs: [[1, -20, 1, 8, 26, 29], HEEL, [-19, 18, -19, 30, 9.4, 9], [-3, 22, -3, 33, 9.4, 9.2], [12, 21, 12.5, 30, 9.2, 9], [26, 13, 26.5, 21, 8.4, 8]], arm: true, over: true },
  ],
  snip: [
    { limbs: [[-20, -22, -31, 4, 14, 11], [-31, 4, -36, 54, 11, 7.6]], arm: false },
    { limbs: [[1, -20, 1, 6, 26, 28], HEEL, [-6, 16, 6, 60, 9.2, 7.2], [10, 20, 15, 34, 9.2, 8.8], [20, 14, 22, 25, 8.8, 8.4], [27, 6, 28, 14, 8.2, 7.8]], arm: true, over: true },
  ],
};

/** Distance to the outline, mm; below 0 = on the hand. */
export function distanceTo(limbs: readonly Limb[], x: number, y: number): number {
  let d = 1e9;
  for (const [ax, ay, bx, by, ra, rb] of limbs) {
    const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t) - ra - (rb - ra) * t);
  }
  return d;
}

/** Where the finger tips of a pose are: the point that touches. */
export const TOUCH: Record<PoseId, Vec2> = { open: [0, 76], flat: [0, 30], pinch: [-5, 54], tips: [-11, 63], point: [-20, 76], grip: [-14, 40], snip: [6, 50] };

/**
 * How a hand takes a piece that is `wide` across, mm at its own scale: a large one deep between fingers and thumb, a small one with the very
 * tips at its rim, so that it is still seen. `inside`: how far in from the rim, mm.
 */
export const takes = (wide: number): { pose: 'pinch' | 'tips'; inside: number } => (wide > 62 ? { pose: 'pinch', inside: 9 } : { pose: 'tips', inside: 2.5 });
