import { distanceTo, type Distance } from '../../geometry/cutAway';
import type { Ring } from '../../geometry/polygon';
import { fireDistance } from './burntRim';

/** Beyond this no spot is asked how near the fire was, mm. */
export const FIRE_MM = 8;

/**
 * `rings`: all it goes by, where that is all: a worker makes the same one of them (raytrace/shape/sheetWork.ts).
 * `soon`: makes now and in small parts what it works out the first time it is asked, 20 ms of it for a large piece.
 */
export type EdgeFire = ((x: number, y: number) => number) & { rings?: readonly Ring[]; soon?: () => Generator<void, void> };

/**
 * How far a spot is from the edge of a sheet that was cut with fire (sheet mm, y up): the same question as for a hole, only that the fire was outside.
 * `past`: takes a point on the card's fold beyond it (null: it is not on the fold). There is no edge there.
 */
export function edgeFire(rings: readonly Ring[], past?: (x: number, y: number) => [number, number] | null): EdgeFire {
  let away: Distance | null = null, near: ((x: number, y: number) => number) | null = null;
  const open = (): Ring[] => rings.map((r) => r.flatMap(([x, y], i): Ring => {
    const [p, q] = r[(i + 1) % r.length], a = past?.(x, y), b = past?.(p, q);
    return a && b ? [[x, y], a, b] : [[x, y]];
  }));
  // (the map rounds a square corner off by a quarter of a mm: close to the edge the outline itself is asked)
  const fire: EdgeFire = (x, y) => {
    const d = -(away ??= distanceTo(open(), FIRE_MM))(x, y);
    return Math.abs(d) > 0.6 ? d : Math.sign(d) * (near ??= fireDistance(open(), () => 1))(x, y);
  };
  fire.soon = () => (away ??= distanceTo(open(), FIRE_MM)).soon();
  if (!past) fire.rings = rings;
  return fire;
}
