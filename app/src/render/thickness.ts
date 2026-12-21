/**
 * Paper thickness variation and print physics (SKL-42), CPU side, pure and deterministic.
 *
 * A real sheet varies about +-4 % in caliper across the stock, so two pieces cut from the same paper are never
 * exactly equally thick. That variation (like a printer's registration error and dot pitch) is PHYSICAL, the
 * material's and the machine's, not the hand's: God-like does not remove it, it only multiplies it by
 * beyondPhysicsScale (0.75 at God-like, exactly 1 up to Master paper artist).
 */
import { beyondPhysicsScale } from '../model/skill';
import { hash01 } from './util';

/** Half range of the caliper variation between pieces of one paper (+-4 %). */
export const THICKNESS_JITTER = 0.04;

/**
 * Relative thickness offset of one piece (-0.04..+0.04), fixed by seed and paper. A missing or non-finite seed
 * means no variation (0).
 */
export function thicknessJitter(seed: number | undefined, paper: { id: string }): number {
  if (seed === undefined || !Number.isFinite(seed)) return 0;
  return (hash01(seed, paper.id, 'caliper') * 2 - 1) * THICKNESS_JITTER;
}

/**
 * The thickness (mm) of one piece: the paper's constant (or `baseMm`, a user override) times 1 + jitter x
 * beyondPhysicsScale(skill). `skill` is a LADDER value. No seed: exactly the constant.
 */
export function thicknessFor(paper: { id: string; thicknessMm: number }, skill: number, seed?: number, baseMm: number = paper.thicknessMm): number {
  return baseMm * (1 + thicknessJitter(seed, paper) * beyondPhysicsScale(skill));
}

/** Typical misregistration of the printer's colour plates (mm) at Master paper artist, by kind of print. */
const REGISTRATION_MM: Record<string, number> = { offset: 0.1, photo: 0.04, newsprint: 0.25, riso: 0.2, halftone: 0.12, inkjet: 0.06 };
const REGISTRATION_DEFAULT_MM = 0.12;

/**
 * Misregistration of the printed plates (mm). The printer is physical, so only beyondPhysicsScale applies (x0.75 at
 * God-like). NOT consumed by the renderer yet: the plate offsets are hard-coded samples of one albedo in GLSL
 * (piece.ts mr), so a CPU build-time shift cannot make them; it needs a shader uniform (offset scale) to feed.
 */
export function printRegistrationMm(skill: number, paperKind?: string): number {
  return (REGISTRATION_MM[paperKind ?? ''] ?? REGISTRATION_DEFAULT_MM) * beyondPhysicsScale(skill);
}

/** Dots per mm the printer resolves at Master paper artist (600 dpi). */
export const PRINT_DOTS_PER_MM = 600 / 25.4;

/**
 * Finest dot pitch the print can resolve, as dots per mm: the physical dot size x beyondPhysicsScale, so God-like
 * resolves dots 0.75x as large (1/0.75 = 1.33x the dots per mm). Not wired to u_lpi: halftoneLpi is the user's
 * screen ruling and nothing caps it today.
 */
export function printDotsPerMm(skill: number): number {
  return PRINT_DOTS_PER_MM / beyondPhysicsScale(skill);
}
