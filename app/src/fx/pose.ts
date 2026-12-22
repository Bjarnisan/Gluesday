/**
 * Closed-form bending of a sheet (DOC-166, 170, 171): a sheet that bends one way only is a list of angles along its length.
 * `profile` functions give the angle of each narrow strip; `poseFromAngles` adds the strips up into a side view (x along the
 * sheet, z up from the card). No simulation: any moment can be computed on its own, forwards or backwards.
 */
import { clamp, clamp01, lerp, smooth } from './types';

export interface Strip {
  /** Where the strip starts and ends along the flat sheet, mm. */
  s0: number;
  s1: number;
  /** Where its two ends are now: along the card (x) and above it (z), mm. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Angle to the card, radians: 0 face up, beyond pi/2 the back shows. */
  angle: number;
}

/**
 * Strips from one angle each, with the sheet held at `anchor` (mm along it): that point keeps x = anchor, z = 0 and both
 * sides are built outwards from it. `angles[i]` belongs to the strip from i L/n to (i+1) L/n.
 * Towards the start of the sheet a positive angle lifts it too.
 */
export function poseFromAngles(angles: readonly number[], lengthMm: number, anchorMm: number): Strip[] {
  const n = angles.length;
  const ds = lengthMm / n;
  const out: Strip[] = new Array(n);
  const k = clamp(Math.round(anchorMm / ds), 0, n);
  let x = anchorMm, z = 0;
  for (let i = k - 1; i >= 0; i--) {
    const x1 = x, z1 = z;
    x -= Math.cos(angles[i]) * ds;
    z += Math.sin(angles[i]) * ds;
    out[i] = { s0: i * ds, s1: (i + 1) * ds, x0: x, x1, z0: z, z1, angle: angles[i] };
  }
  x = anchorMm;
  z = 0;
  for (let i = k; i < n; i++) {
    const x0 = x, z0 = z;
    x += Math.cos(angles[i]) * ds;
    z += Math.sin(angles[i]) * ds;
    out[i] = { s0: i * ds, s1: (i + 1) * ds, x0, x1: x, z0, z1: z, angle: angles[i] };
  }
  return out;
}

/** Peeling: behind the front the sheet follows a curl of radius `r` until it leaves the card at `maxAngle`. */
export function peelAngles(n: number, lengthMm: number, frontMm: number, r: number, maxAngle: number): number[] {
  const ds = lengthMm / n;
  return Array.from({ length: n }, (_, i) => {
    const behind = frontMm - (i + 0.5) * ds;
    return behind <= 0 ? 0 : Math.min(maxAngle, behind / Math.max(0.5, r));
  });
}

/** An even bend, held at the start, `total` radians from end to end. */
export const bendAngles = (n: number, total: number): number[] => Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * total);

/** Hanging from its held start edge so that the free end is `share` x length below it (DOC-171). */
export function droopAngles(n: number, share: number): number[] {
  // angle grows with the distance from the hand; for z = a s^2/2L the end is a/2 x L down
  const a = clamp(share, 0, 0.95) * 2;
  return Array.from({ length: n }, (_, i) => -Math.min(1.35, a * ((i + 0.5) / n)));
}

export const addAngles = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v + (b[i] ?? 0));

/** How far the free end is from the held end's height, as a share of the length (what the droop rows measure). */
export const endDrop = (p: readonly Strip[], lengthMm: number): number => (p[0].z0 - p[p.length - 1].z1) / lengthMm;

// ---- folds ---------------------------------------------------------------------------------------------------------------

export const FOLD_MIN_DEG = 36;
export const FOLD_MAX_DEG = 45;
/** A released fold opens within a frame or two and then holds. */
export const FOLD_SPRING_MS = 28;

/** The angle a released fold rests at, degrees: a careful hand presses harder, but nobody presses it flat. */
export const foldRestDeg = (skill: number, u = 0.5): number => clamp(lerp(FOLD_MAX_DEG, FOLD_MIN_DEG, clamp01(skill)) + (clamp01(u) - 0.5) * 2, FOLD_MIN_DEG, FOLD_MAX_DEG);

/** Opening of a fold `t` ms after it is let go (0 = pressed shut), degrees. */
export const foldAngleDeg = (t: number, restDeg: number): number => (t <= 0 ? 0 : t >= FOLD_SPRING_MS ? restDeg : restDeg * smooth(t / FOLD_SPRING_MS));
