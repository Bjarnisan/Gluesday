/**
 * Paper is thin where it burnt: of the sheet a share is left at the very rim of a burnt hole, whole again a millimetre further in.
 * The same numbers as the photo (raytrace/), so all views agree; both faces come in by the same half, so the rim lies in the
 * middle of the sheet. The card's own cut edge stays whole wherever no fire was near it.
 */
import type { Ring } from '../../geometry/polygon';

/** Share of the sheet left at the very rim of what fire took (a choice: real burnt rims are a mere line). */
export const BURNT_LEFT = 0.25;
/** Whole again this far in from it, mm. */
export const BURNT_THIN_MM = 1;
/** A side further than this inside the sheet's own outline was made by fire, mm. */
export const BY_FIRE_MM = 0.05;

/** Share of the sheet left `d` mm in from the rim of what fire took. */
export function burntLeft(d: number): number {
  const s = Math.min(1, Math.max(0, d / BURNT_THIN_MM));
  return BURNT_LEFT + (1 - BURNT_LEFT) * s * s * (3 - 2 * s);
}

/**
 * `own` (mm inside a sheet's outline), exact on the outline `rings` themselves. A card with a shape reads it off a picture of its
 * outline, which at a sharp tooth of the scissors says a tenth of a mm where the truth is nothing: that bit of the edge was then taken
 * for the fire's, and showed as a black speck.
 */
export function exactlyOn(rings: readonly Ring[], own: (x: number, y: number) => number): (x: number, y: number) => number {
  const off = fireDistance(rings, () => 1, 2);
  return (x, y) => {
    const d = own(x, y), to = off(x, y);
    return to < 2 ? Math.min(d, to) : d;
  };
}

/**
 * Distance (mm, at most `most`) to the part of a sheet's outline that fire made: the edges of `rings` that lie off its own
 * outline, `own(x, y)` being mm inside that. Both in the same coordinates.
 */
export function fireDistance(rings: readonly Ring[], own: (x: number, y: number) => number, most = BURNT_THIN_MM): (x: number, y: number) => number {
  const segs: number[] = [];
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
      if (own((ax + bx) / 2, (ay + by) / 2) > BY_FIRE_MM) segs.push(ax, ay, bx, by);
    }
  if (!segs.length) return () => most;
  // segments by the cells of `most` they touch; the cells in rows over the box of them all
  const cell = most;
  let left = Infinity, low = Infinity, right = -Infinity, high = -Infinity;
  for (let k = 0; k < segs.length; k += 2) {
    left = Math.min(left, segs[k]);
    right = Math.max(right, segs[k]);
    low = Math.min(low, segs[k + 1]);
    high = Math.max(high, segs[k + 1]);
  }
  const I0 = Math.floor(left / cell), J0 = Math.floor(low / cell), wide = Math.floor(right / cell) - I0 + 1, tall = Math.floor(high / cell) - J0 + 1;
  const grid: (number[] | undefined)[] = new Array(wide * tall);
  for (let k = 0; k < segs.length; k += 4) {
    const i0 = Math.floor(Math.min(segs[k], segs[k + 2]) / cell), i1 = Math.floor(Math.max(segs[k], segs[k + 2]) / cell);
    const j0 = Math.floor(Math.min(segs[k + 1], segs[k + 3]) / cell), j1 = Math.floor(Math.max(segs[k + 1], segs[k + 3]) / cell);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const key = (j - J0) * wide + i - I0, l = grid[key];
        if (l) l.push(k);
        else grid[key] = [k];
      }
  }
  /** The least of `d2` and what the segments of a cell are away from x, y (squared). */
  const inCell = (l: readonly number[], x: number, y: number, d2: number): number => {
    for (let n = 0; n < l.length; n++) {
      const k = l[n], ax = segs[k], ay = segs[k + 1], dx = segs[k + 2] - ax, dy = segs[k + 3] - ay, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
      const ex = ax + t * dx - x, ey = ay + t * dy - y;
      d2 = Math.min(d2, ex * ex + ey * ey);
    }
    return d2;
  };
  return (x, y) => {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell), i0 = ci - I0, j0 = cj - J0;
    if (!(i0 >= -1 && j0 >= -1 && i0 <= wide && j0 <= tall)) return most;
    let d2 = most * most;
    const own = i0 >= 0 && j0 >= 0 && i0 < wide && j0 < tall ? grid[j0 * wide + i0] : undefined;
    if (own) d2 = inCell(own, x, y, d2);
    // (how far the cells beside it are at least, a hair less for the rounding: a segment's nearest place lies in a cell that lists it, so one whose
    // cells are all further away than what is found is not nearer)
    const w = Math.max(0, x - ci * cell - 1e-6), e = Math.max(0, (ci + 1) * cell - x - 1e-6), s = Math.max(0, y - cj * cell - 1e-6), n = Math.max(0, (cj + 1) * cell - y - 1e-6);
    for (let j = Math.max(0, j0 - 1); j <= j0 + 1 && j < tall; j++) {
      const v = j < j0 ? s : j > j0 ? n : 0;
      for (let i = Math.max(0, i0 - 1); i <= i0 + 1 && i < wide; i++) {
        const l = grid[j * wide + i];
        if (!l || l === own) continue;
        const u = i < i0 ? w : i > i0 ? e : 0;
        if (u * u + v * v < d2) d2 = inCell(l, x, y, d2);
      }
    }
    return Math.sqrt(d2);
  };
}
