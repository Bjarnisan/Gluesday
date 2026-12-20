/**
 * The slip of a sticker when it is laid (owner answer sticker-laying-slip, 19 Dec 2026; docs/STICKERS_DESIGN.md S-Q4, S-Q18).
 *
 * While a sticker is tried in place (dry fit) it moves exactly. When it is laid, a hand slips: the sticker ends up a little
 * turned and a little off. How much depends on the skill level (the owner's note: "it depends on skill level"): Daycare
 * slips the most, God-like not at all. The table is the design's lay skill table (angle SD and position SD per level, one
 * value at each of the five stops, linear between them), capped at 8 degrees and 4 mm, and each value is also capped at
 * 2.5 SD (a slip never reaches the cap at a level whose SD is far below it).
 *
 * The slip is a pure function of the sticker's id and the skill: laying the same sticker at the same skill slips the same
 * way every time (redo and reopening agree), and it needs no stored seed. Undo is the store's own: the laid transform is
 * one `updateLayer` step, so undo puts the exact previous transform back (the test checks it).
 *
 * Arithmetic only (no sin, cos, log, exp): the same bytes on every engine. Pure and DOM-free.
 */
import type { Transform } from '../model/types';

/** Angle SD in degrees at the five ladder stops (Daycare .. God-like). */
export const SLIP_ANGLE_SD_DEG = [8, 5.66, 2, 0.7, 0] as const;
/** Position SD in mm at the five ladder stops. */
export const SLIP_POSITION_SD_MM = [3, 2.12, 0.8, 0.4, 0] as const;
/** The most a laid sticker may turn (degrees) and move along either axis (mm), at any level. */
export const SLIP_CAP_DEG = 8;
export const SLIP_CAP_MM = 4;
/** A value is capped at this many SD, or at the cap above, whichever is less. */
export const SLIP_SD_LIMIT = 2.5;

export interface LaySlip {
  /** Turn, degrees (positive = clockwise on the screen, like Transform.rotation). */
  angleDeg: number;
  /** Move, mm (x to the right, y down the card). */
  dxMm: number;
  dyMm: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Piecewise-linear value of a five-stop table at a ladder value 0..1. */
function atLevel(table: readonly number[], skill: number): number {
  const x = clamp01(Number.isFinite(skill) ? skill : 0.5) * 4;
  const i = Math.min(3, Math.floor(x));
  return table[i] + (table[i + 1] - table[i]) * (x - i);
}

/** The angle SD (degrees) and the position SD (mm) of a ladder value. */
export function slipSd(skill: number): { angleDeg: number; positionMm: number } {
  return { angleDeg: atLevel(SLIP_ANGLE_SD_DEG, skill), positionMm: atLevel(SLIP_POSITION_SD_MM, skill) };
}

/** The most the slip can reach at a ladder value: min(cap, 2.5 SD) for the angle and for the position. */
export function slipLimits(skill: number): { angleDeg: number; positionMm: number } {
  const sd = slipSd(skill);
  return { angleDeg: Math.min(SLIP_CAP_DEG, SLIP_SD_LIMIT * sd.angleDeg), positionMm: Math.min(SLIP_CAP_MM, SLIP_SD_LIMIT * sd.positionMm) };
}

/** FNV-1a of a string (32 bit). */
function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** A stream of uniform numbers in [0, 1) from a 32-bit seed (splitmix-like, integer maths only). */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return z / 4294967296;
  };
}

/** A bell-shaped number with mean 0 and SD 1 (four uniforms added: the sum has variance 1/3). */
function bell(u: () => number): number {
  return (u() + u() + u() + u() - 2) * Math.sqrt(3);
}

/**
 * Soft cap: exact up to half the limit, then bending smoothly towards the limit (never past it), so a level whose SD is
 * near its cap does not pile a third of its stickers up at exactly the cap. Odd, continuous and smooth where it bends.
 */
function cap(v: number, limit: number): number {
  const a = Math.abs(v);
  const k = limit / 2;
  if (a <= k) return v;
  const r = k + (limit - k) * (1 - 1 / (1 + (a - k) / (limit - k)));
  return v < 0 ? -r : r;
}
const noNegZero = (v: number): number => (v === 0 ? 0 : v);

/**
 * The slip of the sticker `id` laid at ladder value `skill` (0 Daycare .. 1 God-like). God-like gets exactly 0, 0, 0.
 * The same id and skill always give the same slip.
 */
export function laySlip(id: string, skill: number): LaySlip {
  const sd = slipSd(skill);
  const lim = slipLimits(skill);
  const u = stream(hashId(`sticker-lay|${id}`));
  const a = bell(u);
  const x = bell(u);
  const y = bell(u);
  return {
    angleDeg: noNegZero(cap(a * sd.angleDeg, lim.angleDeg)),
    dxMm: noNegZero(cap(x * sd.positionMm, lim.positionMm)),
    dyMm: noNegZero(cap(y * sd.positionMm, lim.positionMm)),
  };
}

/**
 * The transform a sticker has once it is laid: the one it was held at plus its slip. `dpi` turns the millimetres into
 * canvas pixels. Everything else (scale, flip, aspect) stays as it was; the result is a new object.
 */
export function laidTransform(held: Transform, id: string, skill: number, dpi: number): Transform {
  const s = laySlip(id, skill);
  const pxPerMm = dpi / 25.4;
  return { ...held, x: held.x + s.dxMm * pxPerMm, y: held.y + s.dyMm * pxPerMm, rotation: held.rotation + (s.angleDeg * Math.PI) / 180 };
}
