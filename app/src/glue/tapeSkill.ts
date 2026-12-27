/**
 * The skill table of a tape strip (owner requirement GLU-135: "how well the tape is placed on the paper should be
 * determined by skill level, with more wrinkles and more uneven cutting/ripping of the paper as you get worse").
 *
 * The skill is a ladder value 0..1 (model/skill.ts: Daycare 0 .. God-like 1) read ONCE when the strip is laid and stored
 * with the layer (`TapeLayer.laid`), so a strip looks the same on undo, redo, save and reopen. Every number below is the
 * level's value at Daycare, Kindergarten, Weekend crafter, Master paper artist (God-like repeats Master and is then cut to
 * exactly zero by `beyondHumanScale`: no mistakes at all, a perfectly flat, straight, cleanly cut strip).
 *
 * Pure and DOM-free. The random draws that use these numbers (which end, which crease where) are hashes of the strip's seed
 * in tapeLook.tapeSpec, never of anything here.
 */
import { beyondHumanScale } from '../model/skill';

/** What is stored with a tape layer when it is laid. `v` is the version seam of this record. */
export interface TapeLaid {
  /** 1 = laid straight; 2 = also turned and pinched by the hand (glue/tapePose.ts); 3 = clear tape may also lie loose in places (tapeLoose);
   * 4 = drawn as real tape lies (tapeReal). Each version keeps everything the ones before it have. */
  v: 1 | 2 | 3 | 4;
  /** The ladder value (0..1) that laid it. */
  skill: number;
}

export const TAPE_LAID_VERSION = 4;

/**
 * Strips laid since version 4: a wrinkle is a thin crease, trapped air a flat pale patch, the film hangs free beside a step, a clear strip may
 * carry one patch of shine from the lamp, duct tape has few straight loose threads and washi's print is uneven. Older strips keep their look.
 */
export const tapeReal = (laid: TapeLaid | undefined): boolean => !!laid && laid.v >= 4;

/** The record to store when a strip is laid by a hand of this skill. */
export const tapeLaid = (skill: number): TapeLaid => ({ v: TAPE_LAID_VERSION, skill: clamp01(Number.isFinite(skill) ? skill : 0.5) });

/** How much of a clear strip was never rubbed down: 1 at Daycare, .6 at Kindergarten, 0 from Weekend crafter up. Only strips laid since version 3. */
export const tapeLoose = (laid: TapeLaid | undefined): number => (laid && laid.v >= 3 ? lerpKnots([1, 0.6, 0, 0, 0], laid.skill) : 0);

/** Ladder values of the table knots (Daycare .. God-like). */
export const TAPE_KNOTS = [0, 0.25, 0.5, 0.75, 1] as const;

/** Multiplier on the raggedness of a torn / stretched end (1 = the plain look of the tape kind). */
export const TEAR_SCALE = [2.4, 1.7, 1, 0.45, 0.45] as const;
/** Sideways wobble (mm) of a scissors cut line over the width of the strip. */
export const CUT_WAVER_MM = [1.4, 0.9, 0.35, 0.08, 0.08] as const;
/** Multiplier on the angle an end is off square (the crooked line). */
export const END_SKEW = [3, 2, 1, 0.3, 0.3] as const;
/** Waviness (mm, each side) of the long edges: the strip was not pulled straight. */
export const EDGE_WAVE_MM = [0, 0, 0, 0, 0] as const; // tape is slit to one width: nothing at any level (docs/SKILL_MODEL.md D.2)
/** Jaggedness (mm) of a cut or tear: the snips of a clumsy hand, a polyline of straight bits along the end. */
export const CUT_JAG_MM = [1.3, 0.85, 0.35, 0.07, 0.07] as const;
/** Taper (mm, half width at one end minus the other): the strip was pulled at an angle and is narrower at one end. */
export const TAPER_MM = [0, 0, 0, 0, 0] as const;
/** Uneven pressure: slope of the low-frequency stretch / bunch of the film (0 = pressed flat). */
export const PRESS = [0.34, 0.24, 0.13, 0.04, 0.04] as const;
/** Multiplier on how far the very tips curl up (the glued underside holds the rest flat). */
export const TIP_CURL = [1.9, 1.5, 1, 0.7, 0.7] as const;
/** Expected air bubbles under a strip. */
export const BUBBLES_PER_STRIP = [2.2, 1.55, 0.25, 0.1, 0.1] as const;
/** Chance that a wrinkle comes with a parallel neighbour (bunched film). */
export const BUNCH_CHANCE = [0.7, 0.5, 0.25, 0.05, 0.05] as const;
/** Expected number of wrinkles (creases across the strip) on a 40 mm strip. */
export const WRINKLES_PER_40MM = [4.5, 3.2, 0.4, 0.1, 0.1] as const;
/** Strength of a wrinkle (1 = the old crease strength). */
export const WRINKLE_STRENGTH = [1.6, 1.3, 0.9, 0.5, 0.5] as const;
/** Most wrinkles a strip can show (the shader's crease array). */
export const MAX_WRINKLES = 8;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function lerpKnots(vals: readonly number[], s: number): number {
  const t = clamp01(s) * 4;
  const i = Math.min(3, Math.floor(t));
  return vals[i] + (vals[i + 1] - vals[i]) * (t - i);
}

export interface TapeHand {
  /** The ladder value these were made from. */
  skill: number;
  /** True at God-like: nothing is torn, crooked, wavy or wrinkled; ends are straight scissors cuts. */
  clean: boolean;
  /** Torn-end raggedness multiplier (0 at God-like). */
  tear: number;
  /** Scissors cut wobble, mm (0 at God-like). */
  waver: number;
  /** End angle multiplier (0 at God-like). */
  skew: number;
  /** Long-edge waviness, mm (0 at God-like). */
  wave: number;
  /** Expected wrinkles per 40 mm of strip (0 at God-like). */
  wrinkles: number;
  /** Wrinkle strength (0 at God-like). */
  wrinkleStrength: number;
  /** Cut/tear jaggedness, mm (0 at God-like). */
  jag: number;
  /** Taper of the strip, mm (0 at God-like). */
  taper: number;
  /** Uneven pressure slope (0 at God-like). */
  press: number;
  /** Multiplier on tip curl (0 at God-like). */
  curl: number;
  /** Expected air bubbles (0 at God-like). */
  bubbles: number;
  /** Chance of a bunched (doubled) wrinkle (0 at God-like). */
  bunch: number;
}

/** The effects at a ladder value: every field is monotone (worse hands, more of it) and exactly 0 at God-like. */
export function tapeHand(skill: number): TapeHand {
  const s = clamp01(Number.isFinite(skill) ? skill : 0.5);
  const h = beyondHumanScale(s);
  return {
    skill: s,
    clean: h === 0,
    tear: lerpKnots(TEAR_SCALE, s) * h,
    waver: lerpKnots(CUT_WAVER_MM, s) * h,
    skew: lerpKnots(END_SKEW, s) * h,
    wave: lerpKnots(EDGE_WAVE_MM, s) * h,
    wrinkles: lerpKnots(WRINKLES_PER_40MM, s) * h,
    wrinkleStrength: lerpKnots(WRINKLE_STRENGTH, s) * h,
    jag: lerpKnots(CUT_JAG_MM, s) * h,
    taper: lerpKnots(TAPER_MM, s) * h,
    press: lerpKnots(PRESS, s) * h,
    curl: lerpKnots(TIP_CURL, s) * h,
    bubbles: lerpKnots(BUBBLES_PER_STRIP, s) * h,
    bunch: lerpKnots(BUNCH_CHANCE, s) * h,
  };
}
