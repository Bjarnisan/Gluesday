/** Where a mechanism's parts are: small 2 x 3 matrices [a, b, c, d, e, f] (x' = a x + c y + e, y' = b x + d y + f). Pure. */
import type { Layer, MoveTag, Vec2 } from '../model/types';

export type Mat = [number, number, number, number, number, number];
export type Side = NonNullable<MoveTag['side']>;

export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const inv = (m: Mat): Mat => {
  const d = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const apply = (m: Mat, p: Vec2): Vec2 => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export const scaling = (s: number): Mat => [s, 0, 0, s, 0, 0];
export const shift = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const turn = (a: number): Mat => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
/** How much longer things get (geometric mean). */
export const gain = (m: Mat): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** Layer px at scale 1 -> canvas px. */
export function layerToCard(l: Layer): Mat {
  const t = l.transform;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const sx = t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1);
  return [c * sx, s * sx, -s * t.scale, c * t.scale, t.x, t.y];
}

/** How far the string turns an arm and a leg, radians, and how far it is pulled, mm. */
export const LIMB_TURN = { arm: 1.95, leg: 0.95 };
export const STRING_MM = 11;

/** Width of the strip a door of this length (mm) is glued down by. */
export const hingeMm = (len: number): number => Math.min(5, len * 0.14);

/** The frame of a door (mm; origin in the middle of the crease, x away from it, y along it) -> layer px. */
export function frameToLocal(box: NonNullable<MoveTag['box']>, side: Side, k: number): Mat {
  const [x0, y0, x1, y1] = box;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const g = hingeMm((side === 'left' || side === 'right' ? x1 - x0 : y1 - y0) / k) * k;
  switch (side) {
    case 'left':
      return [k, 0, 0, k, x0 + g, my];
    case 'right':
      return [-k, 0, 0, k, x1 - g, my];
    case 'top':
      return [0, k, k, 0, mx, y0 + g];
    case 'bottom':
      return [0, -k, k, 0, mx, y1 - g];
  }
}
