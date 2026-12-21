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
}

const G = (strength: number, longFibre = false): PaperGrain => ({ strength, longFibre });

export const PAPER_GRAIN: Readonly<Record<PaperTypeId, PaperGrain>> = {
  cardstock: G(0.4),
  construction: G(0.5, true),
  printer: G(0.5),
  'glossy-photo': G(0.15),
  'matte-photo': G(0.2),
  magazine: G(0.6),
  newspaper: G(1, true),
  kraft: G(0.8, true),
  cardboard: G(0.7, true),
  tissue: G(0.9, true),
  watercolor: G(0.2, true),
  foil: G(0),
  glitter: G(0.1),
  vellum: G(0.3),
  wrapping: G(1),
  parchment: G(0.4, true),
};

const NO_GRAIN: PaperGrain = { strength: 0, longFibre: false };

/** Grain data of a paper; an unknown or absent id has no grain (strength 0), so its outputs stay as they were. */
export function getPaperGrain(id: PaperTypeId | string | undefined): PaperGrain {
  return (id && Object.prototype.hasOwnProperty.call(PAPER_GRAIN, id) ? PAPER_GRAIN[id as PaperTypeId] : undefined) ?? NO_GRAIN;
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

/** Wet cockle ridges run across the grain (the fibres swell across their length): the grain angle turned a quarter. */
export function cockleRidgeAngle(grainAngle: number): number {
  return wrapGrainAngle(grainAngle + Math.PI / 2);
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

/** Largest sideways deflection toward the grain at full strength and Master-level hands (mm). */
export const GRAIN_PULL_MAX_MM = 0.15;

/**
 * Master switch for the cut deflection. Off: every cut stays byte-identical to the pinned goldens. Turning it on moves
 * every grained paper's scissors, knife and tear edges (a deliberate golden refresh).
 */
export const GRAIN_PULL_ENABLED = false;

/**
 * The deflection amplitude (mm) for a paper: strength x GRAIN_PULL_MAX_MM x human (0 at God-like, so a perfect hand stays
 * clean). 0 while GRAIN_PULL_ENABLED is false, for a strength-0 paper and for an unknown paper.
 */
export function grainPullMm(paper: PaperTypeId | string | undefined, human: number | undefined, enabled: boolean = GRAIN_PULL_ENABLED): number {
  if (!enabled) return 0;
  const h = Math.min(1, Math.max(0, human ?? 1));
  return getPaperGrain(paper).strength * GRAIN_PULL_MAX_MM * h;
}
