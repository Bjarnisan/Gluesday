/**
 * How high a strip of tape lies over the paper under it. Tape is pressed on: a corner or edge that stood up is held down by it, and
 * only a little of the rise is left. Without this the strip is draped over edges standing 3 mm in the air, and its steep slopes
 * show as dark bands across it. Pure, no GL.
 */
import type { TapeLayer } from '../model/types';
import type { RenderLayer } from './contracts';
import { mat3Apply, mat3Mul, mat3Translate, type Mat3 } from './glkit';

/** What is left (mm) of a loose edge's rise under tape. */
export const HELD_LIFT_MM = 0.45;

type Box = [number, number, number, number];
const boxOf = (m: Mat3, x0: number, y0: number, x1: number, y1: number): Box => {
  const p = [mat3Apply(m, x0, y0), mat3Apply(m, x1, y0), mat3Apply(m, x0, y1), mat3Apply(m, x1, y1)];
  const x = p.map((q) => q[0]), y = p.map((q) => q[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};

/**
 * The height (mm, on the height buffer's scale) that no paper under this strip stands above: the highest sheet it crosses, lying
 * flat, plus HELD_LIFT_MM. Infinity when something solid (a button, a bow) was put down before it: tape does not press that flat.
 */
export function tapePressedTop(layers: readonly RenderLayer[], tape: RenderLayer, cardThickMm: number, pxPerMm: number): number {
  const t = tape.layer as TapeLayer;
  const hw = (t.lengthMm * pxPerMm) / 2, hh = (t.widthMm * pxPerMm) / 2;
  const s = boxOf(tape.layerMatrix, -hw, -hh, hw, hh);
  let top = cardThickMm;
  for (const rl of layers) {
    if (rl === tape) break;
    if (rl.layer.kind === 'craft') return Infinity;
    for (const p of rl.built?.pieces ?? []) {
      if (p.ink) continue;
      const b = boxOf(mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), 0, 0, p.width, p.height);
      if (b[0] > s[2] || b[2] < s[0] || b[1] > s[3] || b[3] < s[1]) continue;
      top = Math.max(top, cardThickMm + rl.baseHeightMm + rl.elevationMm + p.elevationMm + (p.look.paper.thicknessMm ?? p.paper.thicknessMm));
    }
  }
  return top + HELD_LIFT_MM;
}
