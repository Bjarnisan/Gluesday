/**
 * The outline of a sheet with folds (sheet/folds.ts): where the paper is crumpled it has taken up a little of its length, so its edge goes in and out by
 * less than a millimetre, following the same place of the large sheet. Standard moves the drawn edge (render/shaders/folds.ts foldRag, the same sums),
 * 3D paper and Ray traced move the outline of the mesh. A wrinkled card's corners also lift a little.
 */
import type { Ring } from '../geometry/polygon';
import { smoothedPicture } from '../raytrace/smoothed';
import { FOLD_SLOPE, RAG_FROM, RAG_MM, type SheetFolds } from './folds';

// (32 across the large sheet: a cell is some 9 mm, so the edge bends over 10 to 30 mm, with soft kinks and no chips)
const N = 32;
let small: { of: Uint8Array; data: Float32Array } | null = null;
/** The slopes at a thirty-second of the picture's size (its mip level 5). */
function slopes(): Float32Array {
  const px = smoothedPicture();
  if (small?.of === px) return small.data;
  const side = Math.round(Math.sqrt(px.length / 4)), k = side / N, data = new Float32Array(2 * N * N);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = 4 * (y * side + x), o = 2 * (Math.floor(y / k) * N + Math.floor(x / k));
      data[o] += ((px[i] - 128) * 4) / 127 / (k * k);
      data[o + 1] += ((px[i + 1] - 128) * 4) / 127 / (k * k);
    }
  small = { of: px, data };
  return data;
}

/** How far the edge has come in at a spot, mm (never out). local: from the middle of the sheet, y down. */
export function ragAt({ at: [px, py, turn, k], slope }: SheetFolds, x: number, y: number): number {
  let [a, b] = turn & 1 ? [y, x] : [x, y];
  if (turn & 2) a = -a;
  if (turn & 4) b = -b;
  const fold = (v: number): [number, number] => {
    const f = v - Math.floor(v), odd = (Math.floor(v) & 1) !== 0;
    return [odd ? 1 - f : f, odd ? -1 : 1];
  };
  const [u, mu] = fold(a * k + px), [v, mv] = fold(b * k + py), d = slopes();
  const X = Math.min(N - 1, Math.max(0, u * N - 0.5)), Y = Math.min(N - 1, Math.max(0, v * N - 0.5));
  const i = Math.min(N - 2, Math.floor(X)), j = Math.min(N - 2, Math.floor(Y)), fx = X - i, fy = Y - j;
  const get = (c: number): number => {
    const o = 2 * (j * N + i) + c;
    return (d[o] * (1 - fx) + d[o + 2] * fx) * (1 - fy) + (d[o + 2 * N] * (1 - fx) + d[o + 2 * N + 2] * fx) * fy;
  };
  return ragMm(slope) * Math.min(1, Math.max(0, 0.5 + 0.9 * (mu * get(0) + mv * get(1))));
}
export const ragMm = (slope: number): number => RAG_MM * Math.max(0, slope - RAG_FROM);

/** A ring of sheet mm (u right, v up) with its edge drawn in where the folds are: points every 1.5 mm. */
export function ragged(ring: Ring, folds: SheetFolds): Ring {
  const n = ring.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1];
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 1.5));
    for (let s = 0; s < m; s++) pts.push([ax + ((bx - ax) * s) / m, ay + ((by - ay) * s) / m]);
  }
  const [cu, cv] = folds.centre, m = pts.length, way = area > 0 ? 1 : -1;
  return pts.map(([x, y], i) => {
    const [px, py] = pts[(i + m - 1) % m], [qx, qy] = pts[(i + 1) % m], l = Math.hypot(qx - px, qy - py) || 1;
    const d = ragAt(folds, x - cu, cv - y) * way;
    // (to the left of a ring that runs counter-clockwise is its inside)
    return [x - ((qy - py) / l) * d, y + ((qx - px) / l) * d] as [number, number];
  }) as Ring;
}

/** How high a corner of a wrinkled card stands off the table, mm at most, and from how far in it rises. */
const LIFT_MM = 3, LIFT_FROM_MM = 35;
/** The height a wrinkled card's corners add, in card mm (0..w, -h..0). Two corners or so lie flat: never all four alike. */
export function cornerLift(folds: SheetFolds, w: number, h: number): (x: number, y: number) => number {
  const seed = folds.at[0] * 91.7 + folds.at[1] * 57.3;
  const high = [0, 1, 2, 3].map((i) => {
    const r = Math.sin(seed + 12.9898 * (i + 1)) * 43758.5453;
    return ragMm(folds.slope) / ragMm(FOLD_SLOPE) * LIFT_MM * Math.max(0, r - Math.floor(r) - 0.35) / 0.65;
  });
  return (x, y) =>
    high.reduce((z, up, i) => {
      const d = Math.hypot(x - (i & 1 ? w : 0), y - (i & 2 ? -h : 0));
      return d < LIFT_FROM_MM ? z + up * (1 - d / LIFT_FROM_MM) ** 2 : z;
    }, 0);
}
