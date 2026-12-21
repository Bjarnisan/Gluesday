import type { Vec2 } from '../../model/types';
import type { Ring } from '../../geometry/polygon';

/** A wavy star with a round hole: concave, off centre, as a real cut-out is. */
export const star = (r = 30, n = 90): Ring => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * 2 * Math.PI;
  const d = r * (0.72 + 0.26 * Math.cos(5 * a) + 0.04 * Math.sin(17 * a));
  return [Math.cos(a) * d + 3, Math.sin(a) * d * 0.8 - 2] as Vec2;
});
export const round = (r: number, x = 3, y = -2): Ring => Array.from({ length: 40 }, (_, i) => [x + r * Math.cos((i / 40) * 2 * Math.PI), y + r * Math.sin((i / 40) * 2 * Math.PI)] as Vec2);

/** Distance from a point to the line of a ring. */
export function lineDist(p: Vec2, ring: Ring): number {
  let d = Infinity;
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length];
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2));
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])));
  });
  return d;
}
