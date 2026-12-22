/**
 * Paper thickness variation and print physics (SKL-42), CPU side, pure and deterministic.
 *
 * A real sheet varies about +-4 % in caliper across the stock, so two pieces cut from the same paper are never
 * exactly equally thick. That variation (like a printer's registration error and dot pitch) is PHYSICAL, the
 * material's and the machine's, not the hand's: God-like does not remove it, it only multiplies it by
 * beyondPhysicsScale (0.75 at God-like, exactly 1 up to Master paper artist). Cheap paper varies more: look.paper.evenness
 * (model/materials.ts), 1 for the stock of a Weekend crafter and up.
 */
import { beyondHumanScale, beyondPhysicsScale } from '../model/skill';
import { hash01 } from './util';

/** Half range of the caliper variation between pieces of one paper (+-4 %). */
export const THICKNESS_JITTER = 0.04;
/** Extra variation of the least even paper, as a multiple (evenness 0.4 = Daycare: +-9 %). */
const UNEVEN_CALIPER = 2;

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
 * beyondPhysicsScale(skill), and more for a paper of low `evenness`. `skill` is a LADDER value. No seed: exactly the constant.
 */
export function thicknessFor(paper: { id: string; thicknessMm: number }, skill: number, seed?: number, baseMm: number = paper.thicknessMm, evenness = 1): number {
  return baseMm * (1 + thicknessJitter(seed, paper) * beyondPhysicsScale(skill) * (1 + UNEVEN_CALIPER * (1 - evenness)));
}

/** Typical misregistration of the printer's colour plates (mm) at Master paper artist, by kind of print. */
const REGISTRATION_MM: Record<string, number> = { offset: 0.1, photo: 0.04, newsprint: 0.25, riso: 0.2, halftone: 0.12, inkjet: 0.06 };
const REGISTRATION_DEFAULT_MM = 0.12;

/**
 * Misregistration of the printed plates (mm). The printer is physical, so only beyondPhysicsScale applies (x0.75 at
 * God-like). NOT consumed by the renderer: the plate offsets are samples of one albedo in GLSL (piece.ts mr), so the
 * renderer feeds the shader the SCALE below (printRegistrationScale -> u_regScale) instead.
 */
export function printRegistrationMm(skill: number, paperKind?: string): number {
  return (REGISTRATION_MM[paperKind ?? ''] ?? REGISTRATION_DEFAULT_MM) * beyondPhysicsScale(skill);
}

/**
 * Plate misregistration x this, by maker skill (a LADDER value), the shader's offset scale (u_regScale in piece.ts: the
 * newsprint 0.09 mm and riso 0.28 mm plate offsets are 1.0 at Weekend crafter, the default style's skill, so
 * the default look is unchanged). A cheap print kit and a rushed set-up slip more: Daycare 1.6, Kindergarten 1.3,
 * Weekend 1.0, Master 0.8, and God-like 0 (perfectly registered, beyondHumanScale). Linear between the stops.
 */
export const REGISTRATION_SCALE_STOPS: readonly (readonly [number, number])[] = [[0, 1.6], [0.25, 1.3], [0.5, 1.0], [0.75, 0.8]];
export function printRegistrationScale(skill: number): number {
  const s = Math.min(1, Math.max(0, Number.isFinite(skill) ? skill : 0.5));
  const k = REGISTRATION_SCALE_STOPS;
  let v = k[k.length - 1][1];
  for (let i = 1; i < k.length; i++) {
    if (s <= k[i][0]) {
      const [x0, y0] = k[i - 1];
      const [x1, y1] = k[i];
      v = y0 + ((y1 - y0) * (s - x0)) / (x1 - x0);
      break;
    }
  }
  return v * beyondHumanScale(s);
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
