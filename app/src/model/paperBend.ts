/**
 * Bending, creases, curl, lifted corners and pop-up geometry (docs/research/PAPER_BENDING.md). Pure; not wired in.
 * Lengths are mm and angles radians unless a name says otherwise. Every profile gives height and slope together, so the same
 * formula serves a height map (h, dh/dx) and a mesh (position, normal). [E] = estimate, not a measurement.
 */
import type { PaperTypeId } from './types';

export interface BendData {
  /** Grammage, g/m2 [E]. */
  gsm: number;
  /** In-plane Young's modulus, geometric mean of machine and cross direction, GPa [E]. Cardstock: from a board data sheet. */
  eGPa: number;
  /** Rest tilt of EACH panel after a fold is opened flat again, degrees, unscored, a day later [E]. */
  creaseTiltDeg: number;
  /** Width of the white crack on an unscored fold across the grain, mm; 0 = no crack shows [E]. */
  crackMm: number;
}

const B = (gsm: number, eGPa: number, creaseTiltDeg: number, crackMm: number): BendData => ({ gsm, eGPa, creaseTiltDeg, crackMm });

export const PAPER_BEND: Readonly<Record<PaperTypeId, BendData>> = {
  cardstock: B(250, 4.7, 12, 0.3),
  'cardstock-ribbed': B(250, 4.7, 12, 0.3),
  'cardstock-canvas': B(250, 4.7, 12, 0.3),
  construction: B(160, 1.5, 10, 0),
  felt: B(20, 3, 2, 0),
  printer: B(80, 3.5, 7, 0.05),
  'glossy-photo': B(260, 3.5, 14, 0.5),
  'matte-photo': B(230, 3.5, 12, 0.35),
  magazine: B(70, 4, 6, 0.15),
  newspaper: B(45, 2.5, 5, 0),
  kraft: B(100, 4, 9, 0),
  cardboard: B(1100, 2.5, 20, 0.8),
  tissue: B(18, 2, 1, 0),
  watercolor: B(300, 2.5, 14, 0),
  'watercolor-smooth': B(300, 2.5, 14, 0),
  'watercolor-rough': B(300, 2.5, 14, 0),
  handmade: B(280, 2.5, 14, 0),
  foil: B(100, 4, 3, 0.2),
  glitter: B(300, 4, 18, 0.8),
  vellum: B(95, 5, 8, 0.1),
  wrapping: B(60, 4, 5, 0.2),
  parchment: B(110, 4, 9, 0),
  recycled: B(120, 2.5, 9, 0),
  crepe: B(45, 0.4, 2, 0),
  washi: B(45, 2.5, 3, 0),
  laid: B(100, 3, 8, 0),
  linen: B(250, 4, 12, 0.25),
  greyboard: B(1100, 3, 20, 1),
};

/** Flexural rigidity per unit width, N m: E t^3 / 12 (thin plate, Poisson term left out as test sheets do). */
export function bendingStiffness(eGPa: number, thicknessMm: number): number {
  const t = thicknessMm / 1000;
  return (eGPa * 1e9 * t * t * t) / 12;
}

/** Length over which a sheet's own weight starts to bend it, mm: (B / (gsm g))^(1/3). */
export function gravityLengthMm(rigidityNm: number, gsm: number): number {
  return 1000 * Math.cbrt(rigidityNm / ((gsm / 1000) * 9.81));
}

/** Tip droop of a level strip of length L held at one end, mm (small deflection, capped at 0.7 L). */
export function droopMm(lengthMm: number, rigidityNm: number, gsm: number): number {
  const L = lengthMm / 1000;
  const d = ((gsm / 1000) * 9.81 * L ** 4) / (8 * rigidityNm);
  return Math.min(0.7 * lengthMm, 1000 * d);
}

/** Tightest radius a sheet takes without keeping a set: t / (2 strain). Strain 0.004 = paper's elastic range [E]. */
export function setFreeRadiusMm(thicknessMm: number, yieldStrain = 0.004): number {
  return thicknessMm / (2 * yieldStrain);
}

/**
 * Curvature (1/mm) of a free sheet wetted on one side: equal-halves bimetal, 1.5 strain difference / thickness.
 * betaPerMc: in-plane strain per unit moisture content (cross direction about 0.10..0.16 [E]); deltaMc: fraction.
 */
export function curlCurvature(thicknessMm: number, betaPerMc: number, deltaMc: number): number {
  return (1.5 * betaPerMc * deltaMc) / thicknessMm;
}

export interface Profile {
  /** Height above the glued part, mm. */
  h: number;
  /** dh/dx in plan view (x = the plan coordinate asked for). Normal = (-slope, 0, 1) normalised, x along the bend. */
  slope: number;
  /** Arc length along the paper to this point: sample the print here, not at x. */
  s: number;
}

const FLAT: Profile = { h: 0, slope: 0, s: 0 };
/** Steepest tangent a height map is allowed to carry. */
export const MAX_TANGENT = (85 * Math.PI) / 180;

/** A bent strip in the mesh: at arc length s from the hinge, leaving it at angle psi with constant curvature k. */
export function arcPoint(s: number, psi: number, k: number): { x: number; z: number; angle: number } {
  const angle = psi + k * s;
  if (Math.abs(k) < 1e-6) return { x: s * Math.cos(psi), z: s * Math.sin(psi), angle };
  return { x: (Math.sin(angle) - Math.sin(psi)) / k, z: (Math.cos(psi) - Math.cos(angle)) / k, angle };
}

/**
 * The same strip as a height field: height and slope at PLAN distance x from the hinge (wing, petal, curl, lifted corner).
 * A stiff lifted corner is k = 0 (a plane at psi), thin paper psi = 0 with k > 0 (a roll). Past vertical it clamps.
 */
export function bentProfile(x: number, psi: number, k: number): Profile {
  if (!(x > 0)) return FLAT;
  if (Math.abs(k) < 1e-6) return { h: x * Math.tan(psi), slope: Math.tan(psi), s: x / Math.cos(psi) };
  const lim = Math.sin(k > 0 ? MAX_TANGENT : -MAX_TANGENT);
  const raw = Math.sin(psi) + k * x;
  const sn = k > 0 ? Math.min(raw, lim) : Math.max(raw, lim);
  const angle = Math.asin(sn);
  const xc = (sn - Math.sin(psi)) / k;
  const slope = Math.tan(angle);
  const h = (Math.cos(psi) - Math.cos(angle)) / k + (x - xc) * slope;
  return { h, slope, s: (angle - psi) / k + (x - xc) / Math.cos(angle) };
}

/**
 * A crease opened flat again, at signed distance d from the fold line. Both panels rise at `tilt` away from a valley
 * (negative tilt = mountain), rounded over radius r. A scored crease adds a pressed channel of depth `score` (mm).
 */
export function creaseProfile(d: number, tilt: number, r: number, score = 0, scoreSigma = 0.25): { h: number; slope: number } {
  const root = Math.sqrt(d * d + r * r);
  const t = Math.tan(tilt);
  const g = score * Math.exp(-(d * d) / (2 * scoreSigma * scoreSigma));
  return { h: t * (root - r) - g, slope: t * (root > 0 ? d / root : 0) + (g * d) / (scoreSigma * scoreSigma) };
}

/** Rest tilt of one panel after `days` (opening creeps back toward the fold as the log of time) [E: 8 % less per decade]. */
export function creaseTiltAfter(tiltDayOne: number, days: number): number {
  return tiltDayOne * Math.max(0.5, 1 - 0.08 * Math.log10(Math.max(days, 0.001)));
}

/**
 * Symmetric V-fold on a card opened to `theta` (PI = lies flat). alpha: angle of each glue line to the gutter on the card;
 * beta: angle between the piece's centre fold and its glue line, on the piece (beta >= alpha). Returns the angle between the
 * centre fold and the gutter. At theta = 0 this is alpha + beta (folded flat inside the card).
 */
export function vFoldElevation(theta: number, alpha: number, beta: number): number {
  const a = Math.cos(alpha);
  const b = Math.sin(alpha) * Math.cos(theta / 2);
  const R = Math.hypot(a, b);
  return Math.atan2(b, a) + Math.acos(Math.max(-1, Math.min(1, Math.cos(beta) / R)));
}

/**
 * Parallel-fold (box) pop-up: the outer corner sits at a u1 + b u2, u1 and u2 the two card halves (a parallelogram linkage).
 * Returned in the cross-section: x across the gutter, z up.
 */
export function parallelFoldCorner(theta: number, a: number, b: number): { x: number; z: number } {
  return { x: (a - b) * Math.sin(theta / 2), z: (a + b) * Math.cos(theta / 2) };
}

/** Accordion pleats of panel length p at slope `angle`: plan pitch and height of one panel. */
export function accordion(p: number, angle: number): { pitch: number; height: number } {
  return { pitch: p * Math.cos(angle), height: p * Math.sin(angle) };
}
