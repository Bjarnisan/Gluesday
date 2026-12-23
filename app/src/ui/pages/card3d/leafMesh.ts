/**
 * One panel of a folded card that is not a rectangle, as a mesh in the page's own coordinates (mm, y up): any outline, with its points
 * close together where the board turns at the fold and wide apart out on the panel. The screen (book.ts) and a photo
 * (raytrace/shape/standing.ts) both make their panels of it. Pure.
 *
 * WAY OF WORKING. The page is stretched across the fold until all distances are alike, meshed evenly there, and let go again. A straight
 * stretch along the fold stays straight, and a line that crosses it is only divided more finely.
 */
import { distanceTo } from '../../../geometry/cutAway';
import type { Ring } from '../../../geometry/polygon';
import type { FoldKind, PageId } from '../../../model/pages';
import { cleanRings, triangulateSheet } from '../../../three/scene3d/triangulate';

export interface LeafMesh {
  /** x, y of every point, page mm, y up. */
  xy: Float64Array;
  index: Uint32Array;
  /** Edges a, b round the paper, the paper on their left; none along the fold. */
  walls: Uint32Array;
}

export interface Steps {
  /** Distance between points at the fold, and it stays so for `round` mm. */
  first: number;
  round: number;
  /** It grows by so much per mm... */
  grow: number;
  /** ...up to this. */
  most: number;
}

/** Off the outline by no more than this, mm. */
const EPS = 0.03;
/** Within this of the fold a point lies on it, mm. */
const ON_FOLD = 1e-3;

/** Distance from the fold to the even measure, and back. */
export function measure({ first, round, grow, most }: Steps): { to: (s: number) => number; from: (w: number) => number } {
  const s1 = round + (most - first) / grow, w0 = (round * most) / first, w1 = w0 + (most / grow) * Math.log(most / first);
  return {
    to: (s) => (s <= round ? (s * most) / first : s >= s1 ? w1 + s - s1 : w0 + (most / grow) * Math.log(1 + ((s - round) * grow) / first)),
    from: (w) => (w <= w0 ? (w * first) / most : w >= w1 ? s1 + w - w1 : round + (first / grow) * (Math.exp(((w - w0) * grow) / most) - 1)),
  };
}

/** `rings`: the page's outline, ending straight at the fold. `fine`: where on the page the points lie this close together (the band of a tear). */
export function leafMesh(page: PageId, fold: FoldKind, W: number, H: number, rings: readonly Ring[], steps: Steps, fine?: { mm: number; at: (x: number, y: number) => boolean }): LeafMesh | null {
  const m = measure(steps);
  // page <-> (even measure across, along). Both ways keep the way round.
  const far = fold === 'side' ? (page === 'front' || page === 'inside-right' ? null : 'x') : page === 'inside-left' ? 'y' : null;
  const into = ([x, y]: readonly [number, number]): [number, number] =>
    fold === 'side' ? (far ? [-m.to(W - x), y] : [m.to(x), y]) : far ? [x, m.to(H + y)] : [x, -m.to(-y)];
  const back = (u: number, v: number): [number, number] =>
    fold === 'side' ? (far ? [W - m.from(-u), v] : [m.from(u), v]) : far ? [u, m.from(v) - H] : [u, -m.from(-v)];
  const close = rings.map((r) => r.flatMap((p, i): Ring => {
    const q = r[(i + 1) % r.length], a = into(p), b = into(q), n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / (0.5 * steps.most)));
    return Array.from({ length: n }, (_, k) => into([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]));
  }));
  const clean = cleanRings(close, EPS), away = distanceTo(clean, 2 * steps.most), tri = triangulateSheet(clean, steps.most, (x, y) => -away(x, y), 0, fine && { mm: fine.mm, at: (u, v) => fine.at(...back(u, v)) });
  if (!tri) return null;
  const xy = new Float64Array(tri.xy.length), across = new Float64Array(tri.xy.length / 2);
  for (let i = 0; i < xy.length; i += 2) {
    xy.set(back(tri.xy[i], tri.xy[i + 1]), i);
    across[i / 2] = Math.abs(fold === 'side' ? tri.xy[i] : tri.xy[i + 1]);
  }
  const walls: number[] = [], on = (i: number) => m.from(across[i]) < ON_FOLD;
  for (let k = 0; k < tri.boundary.length; k += 2) if (!(on(tri.boundary[k]) && on(tri.boundary[k + 1]))) walls.push(tri.boundary[k], tri.boundary[k + 1]);
  return { xy, index: tri.index, walls: Uint32Array.from(walls) };
}
