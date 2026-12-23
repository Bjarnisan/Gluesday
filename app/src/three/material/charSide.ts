import { CHAR_RGB } from '../../burn/look';

/**
 * The side of paper fire made: char (linear; the same as the marks beside it, burn/look.ts, or it would be a band of its own round the hole), from `from` mm inside
 * the sheet's own outline, all of it from `full` (a side on its own cut edge is 0 there: three/scene3d/build.ts sidesFrom).
 */
const colour = CHAR_RGB.map((v) => ((v + 0.055) / 1.055) ** 2.4) as [number, number, number];
// (from: past the bevel of a cut edge, up to 0.12 mm)
export const CHAR_SIDE = { colour, from: 0.15, full: 0.25, luma: 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2] };

/**
 * The paper of a burnt sheet is char this close to the fire's outline, on both faces, under its marks: the marks float a hair over
 * the paper, and seen aslant past their edge it would show white (the photo, raytrace, uses the same number).
 */
export const CHAR_FACE_MM = 0.3;

/** How much of a side `edgeMm` inside the sheet's own outline is char, 0..1 (the shader's smoothstep). */
export function charredSide(edgeMm: number): number {
  const t = Math.min(1, Math.max(0, (edgeMm - CHAR_SIDE.from) / (CHAR_SIDE.full - CHAR_SIDE.from)));
  return t * t * (3 - 2 * t);
}
