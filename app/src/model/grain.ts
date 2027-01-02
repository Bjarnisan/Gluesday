import { hashSeed, Rng } from '../util/random';
import type { PaperTypeId } from './types';

/**
 * Paper grain data and the per-layer grain angle (PAP-34..PAP-40).
 *
 * Grain is a property of the paper: `strength` 0..1 says how direction-dependent it is (0 = isotropic, foil), and
 * `longFibre` marks the papers whose fibres are long enough to show a preferred direction in the tear and the cockle.
 * Strengths equal cut/scale.ts PAPER_ANISOTROPY (a test keeps them equal). A paper that is not listed has strength 0.
 */
export interface PaperGrain {
  /** Anisotropy strength 0..1 (wrapping / newspaper 1 .. foil 0). */
  strength: number;
  /** Long visible fibres that lie along the machine direction: tears and wet cockle prefer that axis. */
  longFibre: boolean;
  /**
   * Tear grain ratio r (>= 1): tear length / effort across the grain over along it (PAP-38). 1 = no preference.
   * Starting points [E]; data only, the torn edge (cut/torn.ts) does not read it yet.
   */
  tearRatio: number;
  /** Fringe (torn-edge fibre) width, across over along the grain (>= 1; 1 = same both ways). Data only. */
  fringeFactor: number;
  /** Bending stiffness MD / CD (>= 1; 1 = same both ways). Data only. */
  mdCdStiffness: number;
  /** Hygroexpansion CD / MD (>= 1; wet paper swells more across the fibres; 1 = isotropic). Data only. */
  hygro: number;
  /**
   * Roughness (Hurst) exponent of a torn edge, across the grain minus along it (PAP-38). 0 = same both ways (neutral, every
   * paper for now: no measured value yet). Read through roughnessExponentAt; cut/ does not consume it yet.
   */
  roughnessExp: number;
}

const G = (strength: number, longFibre: boolean, tearRatio: number, fringeFactor: number, mdCdStiffness: number, hygro: number, roughnessExp = 0): PaperGrain => ({
  strength,
  longFibre,
  tearRatio,
  fringeFactor,
  mdCdStiffness,
  hygro,
  roughnessExp,
});

export const PAPER_GRAIN: Readonly<Record<PaperTypeId, PaperGrain>> = {
  cardstock: G(0.4, false, 1.5, 1.3, 1.8, 2),
  'cardstock-ribbed': G(0.4, false, 1.5, 1.3, 1.8, 2),
  'cardstock-canvas': G(0.4, false, 1.5, 1.3, 1.8, 2),
  construction: G(0.5, true, 1.6, 1.4, 1.8, 2.2),
  felt: G(0.5, true, 1.6, 1.4, 1.8, 2.2),
  printer: G(0.5, false, 1.3, 1.2, 1.6, 2),
  'glossy-photo': G(0.15, false, 1.05, 1.05, 1.2, 1.3),
  'matte-photo': G(0.2, false, 1.1, 1.1, 1.3, 1.5),
  magazine: G(0.6, false, 1.3, 1.2, 1.7, 2),
  newspaper: G(1, true, 2.6, 2, 2.5, 3.2),
  kraft: G(0.8, true, 2, 1.7, 2.2, 2.8),
  cardboard: G(0.7, true, 1.8, 1.5, 2, 2.5),
  tissue: G(0.9, true, 1.2, 1.3, 1.4, 2.5),
  watercolor: G(0.2, true, 1.05, 1.1, 1.2, 1.4),
  'watercolor-smooth': G(0.2, true, 1.05, 1.1, 1.2, 1.4),
  'watercolor-rough': G(0.2, true, 1.05, 1.1, 1.2, 1.4),
  handmade: G(0, false, 1.15, 1.15, 1.4, 1.4),
  foil: G(0, false, 1, 1, 1, 1),
  glitter: G(0.1, false, 1.05, 1.05, 1.2, 1.3),
  vellum: G(0.3, false, 1.1, 1.1, 1.3, 1.5),
  wrapping: G(1, false, 2.8, 2, 2.5, 3.2),
  parchment: G(0.4, true, 1.4, 1.3, 1.5, 2),
  recycled: G(0.5, false, 1.5, 1.3, 1.6, 2),
  // (x of a crepe sheet is along its ridges: it tears easily along them)
  crepe: G(0.8, false, 2.2, 1.5, 3, 1.5),
  washi: G(0.6, true, 2.4, 1.8, 2, 2),
  laid: G(0.5, true, 1.5, 1.3, 1.6, 2),
  linen: G(0.4, false, 1.5, 1.3, 1.7, 2),
  greyboard: G(0.5, false, 1.5, 1.3, 1.8, 2),
};

/** Neutral: no grain, no direction preference in any field (ratios 1). */
const NO_GRAIN: PaperGrain = { strength: 0, longFibre: false, tearRatio: 1, fringeFactor: 1, mdCdStiffness: 1, hygro: 1, roughnessExp: 0 };

/** Grain data of a paper; an unknown or absent id has no grain (strength 0), so its outputs stay as they were. */
export function getPaperGrain(id: PaperTypeId | string | undefined): PaperGrain {
  return (id && Object.prototype.hasOwnProperty.call(PAPER_GRAIN, id) ? PAPER_GRAIN[id as PaperTypeId] : undefined) ?? NO_GRAIN;
}

/**
 * Torn-edge roughness exponent for an edge running at `angleToGrain` (radians; 0 = along the grain, pi/2 = across) on a paper:
 * `base` plus the paper's across-minus-along difference blended by sin^2 of the angle. Equals `base` for any paper with
 * roughnessExp 0 (all today), an unknown paper, or a non-finite angle. Pure helper; the tear code does not call it yet.
 */
export function roughnessExponentAt(paper: PaperTypeId | string | undefined, angleToGrain: number, base = 0.7): number {
  const d = getPaperGrain(paper).roughnessExp;
  if (!d || !Number.isFinite(angleToGrain)) return base;
  const s = Math.sin(angleToGrain);
  return base + d * s * s;
}

/**
 * The grain of the sheet a piece is cut from, from the sheet's seed (PieceSource.paperSeed, else .seed): along one side of the
 * sheet (a portrait or a landscape print), a few degrees off. The cut takes it (cut/index.ts), and from drawV 5 the piece is
 * shaded with it too (build/oneGrain.ts).
 */
export function seedGrainAngle(seed: number): number {
  const r = new Rng(hashSeed(seed >>> 0, 'grain'));
  return (r.chance(0.5) ? 0 : Math.PI / 2) + r.range(-0.06, 0.06);
}

/** Wraps a grain angle (a line, no direction) to (-pi/2, pi/2]. */
export function wrapGrainAngle(a: number): number {
  const H = Math.PI;
  let r = ((a % H) + H) % H; // [0, pi)
  if (r > H / 2) r -= H;
  return r;
}

/** The part of a layer grainAngleFor reads. */
export interface GrainLayerLike {
  /** Per-layer grain angle in the piece frame (radians); absent = 0. */
  grainAngle?: number;
  transform: { rotation: number; flipX?: boolean };
}

export interface GrainAngleOptions {
  /** The copy was cut with the template turned a quarter on the sheet (state/recutRules.ts ImperfectCopy.grainQuarterTurn). */
  quarterTurn?: boolean;
}

/**
 * The grain angle of a layer on the card (radians, wrapped to (-pi/2, pi/2]): the piece-frame angle (absent = 0), mirrored
 * when flipX is set (state/recutRules.ts mirroredGrainAngle: -theta), a quarter turn added for a quarter-turned copy, then
 * turned by the layer's rotation. Pure; the same answer for a given layer.
 */
export function grainAngleFor(layer: GrainLayerLike, opts: GrainAngleOptions = {}): number {
  let a = Number.isFinite(layer.grainAngle) ? (layer.grainAngle as number) : 0;
  if (layer.transform.flipX) a = -a;
  if (opts.quarterTurn) a += Math.PI / 2;
  const rot = Number.isFinite(layer.transform.rotation) ? layer.transform.rotation : 0;
  return wrapGrainAngle(a + rot);
}

/** Wet cockle ridges run along the grain: the fibres swell across their length, so the held sheet buckles across it. */
export function cockleRidgeAngle(grainAngle: number): number {
  return wrapGrainAngle(grainAngle);
}

/**
 * Sideways pull toward the grain (px or mm, the unit of `amount`) on an edge with unit tangent (tx, ty) and unit normal
 * (nx, ny): the blade or tear follows the fibres a little. (n.g)(t.g) is 0 along and across the grain, largest at 45 degrees,
 * and the same for g and -g. `amount` is already scaled by the paper's grain strength and the skill.
 */
export function grainPull(tx: number, ty: number, nx: number, ny: number, grainAngle: number, amount: number): number {
  if (!(amount > 0)) return 0;
  const gx = Math.cos(grainAngle), gy = Math.sin(grainAngle);
  return 2 * amount * (nx * gx + ny * gy) * (tx * gx + ty * gy);
}

/** The grain amplitude at full strength and Master-level hands: cut/torn.ts reads amount / this as a 0..1 grain weight. */
export const GRAIN_PULL_MAX_MM = 0.15;

/**
 * Master switch for the grain in the cut geometry. cut/index.ts applies it to TORN edges only: a tear follows the
 * fibres (ragged across them, clean along them, stepped at a slant), while a blade cuts straight through them.
 */
export const GRAIN_PULL_ENABLED = true;

/**
 * The deflection amplitude (mm) for a paper: strength x GRAIN_PULL_MAX_MM x human (0 at God-like, so a perfect hand stays
 * clean). 0 while GRAIN_PULL_ENABLED is false, for a strength-0 paper and for an unknown paper.
 */
export function grainPullMm(paper: PaperTypeId | string | undefined, human: number | undefined, enabled: boolean = GRAIN_PULL_ENABLED): number {
  if (!enabled) return 0;
  const h = Math.min(1, Math.max(0, human ?? 1));
  return getPaperGrain(paper).strength * GRAIN_PULL_MAX_MM * h;
}
