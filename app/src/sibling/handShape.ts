/**
 * The paper hand's outlines, in mm, around its grip point (0, 0); +y runs up the arm. A union of round-ended strokes, traced.
 * Only the bake scene uses this; the app draws the baked sprites (public/sibling/).
 */
import { chaikin, marchingSquares, rdp, signedArea } from '../geometry';

export type HandPose = 'open' | 'pinch' | 'point';

/** The bake card (mm) and where the grip point sits on it. */
export const HAND_CARD = { w: 90, h: 250, ax: 45, ay: 14 };

/** x0, y0, x1, y1, radius */
type Cap = [number, number, number, number, number];

const POSES: Record<HandPose, Cap[]> = {
  open: [
    [-18, 9, -10, 34, 5.2],
    [-5, 0, -3, 32, 5.4],
    [8, 2, 5, 32, 5.3],
    [21, 12, 11, 36, 4.8],
    [-27, 31, -11, 47, 6],
    [-3, 40, 3, 40, 14.5],
    [0, 46, 0, 80, 11.5],
  ],
  pinch: [
    [-4, 3, -14, 14, 5],
    [-14, 14, -13, 34, 6],
    [6, 7, 15, 21, 5.6],
    [15, 21, 6, 42, 7.2],
    [-18, 26, -11, 38, 6],
    [-20, 36, -9, 46, 6],
    [-5, 40, 1, 42, 13.5],
    [0, 46, 0, 80, 11.5],
  ],
  point: [
    [0, 0, -1, 34, 5.5],
    [10, 24, 8, 38, 6],
    [18, 31, 10, 44, 5.6],
    [-21, 33, -9, 49, 6],
    [-1, 42, 3, 42, 14],
    [0, 46, 0, 80, 11.5],
  ],
};

export function handRings(pose: HandPose): [number, number][] {
  const cell = 0.4;
  const x0 = -40, y0 = -12;
  const w = Math.ceil(80 / cell), h = Math.ceil(110 / cell);
  const f = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
      let best = -1e9;
      for (const [ax, ay, bx, by, r] of POSES[pose]) {
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.max(best, r - Math.hypot(x - ax - dx * t, y - ay - dy * t));
      }
      f[j * w + i] = best / cell;
    }
  const rings = marchingSquares(f, w, h, 0, { ox: x0 + 0.5 * cell, oy: y0 + 0.5 * cell, cell });
  const big = rings.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
  return chaikin(rdp(big, 0.25), 1) as [number, number][];
}

const ring: [number, number][] = [
  [-15.5, 71], [-8, 69], [0, 72], [8, 69.5], [15.5, 72], [17, 110], [19.5, 170], [21, 232], [-21, 232], [-20, 170], [-17.5, 110],
];
const stripe = (y: number, half: number, t: number): [number, number][] => [
  [-half, y], [0, y + 1.5], [half, y - 0.5], [half + 0.2, y + t], [0, y + t + 2], [-half - 0.2, y + t + 0.5],
];
export const SLEEVE = { ring, stripes: [stripe(79, 16, 6), stripe(100, 16.8, 6), stripe(121, 17.6, 6), stripe(142, 18.4, 6)] };
