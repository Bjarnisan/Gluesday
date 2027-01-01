import type { Research } from '../model/skill';
import type { PaperType, PieceLook } from '../model/types';
import type { Rng } from '../util/random';

/** Everything a cut tool needs besides the ideal rings. */
export interface ToolContext {
  /** Mask px per mm. */
  pxPerMm: number;
  /**
   * RESEARCH skill index r = ladderToResearch(look.cut.skill) (0 = Daycare hand .. 1 = expert; the research-calibrated
   * tables take it). The ladder value itself is `ladder`.
   */
  skill: Research;
  /** Ladder skill s (0 = Daycare .. .75 = Master paper artist .. 1 = God-like), as stored in look.cut.skill. */
  ladder?: number;
  /** beyondHumanScale(ladder): mistakes and hand jitter times this (1 up to Master paper artist, 0 at God-like). */
  human?: number;
  /** beyondPhysicsScale(ladder): the tool's physical limits times this (1 up to Master paper artist, .75 at God-like). */
  physics?: number;
  /** Grain anisotropy strength of the paper, 0..1 (scale.ts PAPER_ANISOTROPY; feed grainAlong(anisotropy) to grainFactor). */
  anisotropy?: number;
  /** Max Feret diameter of the piece's largest outer ring, mm (gross amplitudes scale with size^.6). */
  sizeMm?: number;
  /** Blade sharpness 0..1 (scale.ts bladeSharpnessFor; the future Materials channel overrides it in cut/index.ts). */
  bladeSharpness?: number;
  /** Debug sink (set by cut/index.ts while setCutDebug(true)): positions of discrete cut events, mask px. */
  debug?: { events: { kind: string; x: number; y: number }[] };
  rough: number;
  marginMm: number;
  /** How far (mask px) a point lies outside the picture; set only where the look asks for a white or paper-coloured border round it. */
  outsidePicture?: (x: number, y: number) => number;
  seed: number;
  rng: Rng;
  paper: PaperType;
  look: PieceLook;
  /** Decorative scissors: the hand shows where the snips join (CutParams.snipJoins). */
  snipJoins?: true | 2;
  /** The line goes round the subject of a photo: patterned scissors keep their pattern out of it (PieceSource.cutOut, from drawV 11). */
  keepOut?: true;
  /** Burned edge: the fire eats in unevenly (CutParams.eaten). */
  eaten?: boolean;
  /** Burned edge: a child's scoops (CutParams.held). */
  held?: boolean;
  /** Typical stroke width of the subject (mm, 2A/P); Infinity if unknown. */
  featureMm?: number;
  /**
   * Paper grain direction (radians, mask px space): the machine direction of the sheet the piece
   * was printed on (along one side of the sheet, a few degrees off). Tears run straighter and
   * folds crisper along it.
   */
  grainAngle?: number;
  /** Sideways deflection toward the grain, mm (model/grain.ts grainPullMm: 0 or absent = none, as before). */
  grainPullMm?: number;
  /**
   * Local half width (px) of the ideal region at an outline point (x, y) with outward normal
   * (nx, ny), up to maxPx (the inside distance field of all rings, outers and holes, built on
   * first use). Lets stroke tools keep spikes / slits below a fraction of the local stroke width.
   */
  halfWidthAt?: (x: number, y: number, nx: number, ny: number, maxPx: number) => number;
}

/**
 * Grain factor for an edge running at angle `edgeAngle`: ~`along` when the edge follows the
 * grain, ~1.15 across it (references/03: half the wander along the grain, newsprint ~0.4).
 */
export function grainFactor(edgeAngle: number, grainAngle: number | undefined, along: number): number {
  if (grainAngle === undefined) return 1;
  const s = Math.abs(Math.sin(edgeAngle - grainAngle));
  return along + (1.15 - along) * s;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Step timings (ms) of the last cutPiece call (debug / perf tests). Cleared by cutPiece. */
export const cutTimings: Record<string, number> = {};
export const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Adds the time since t0 to cutTimings[key]; returns the current time (chain laps). */
export function lap(t0: number, key: string): number {
  const t = now();
  cutTimings[key] = (cutTimings[key] ?? 0) + (t - t0);
  return t;
}

/**
 * Piecewise-linear lookup of a value given at RESEARCH skill 0, .25, .5, .75 and 1 (reference tables; pass ctx.skill,
 * the research index). Tables by ladder level use scale.ts atLevel / skillRow instead.
 */
export function skillTable(sk: Research, v: readonly [number, number, number, number, number]): number {
  const x = Math.min(1, Math.max(0, sk)) * 4;
  const i = Math.min(3, Math.floor(x));
  return lerp(v[i], v[i + 1], x - i);
}
