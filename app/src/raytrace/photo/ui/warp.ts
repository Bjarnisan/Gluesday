/**
 * A picture taken from one place, leant so that the flat card in it lies where a camera in another place has it: a perspective transform of
 * the element. Exact for what is flat at the card's height, about right for what stands up from it. Pure.
 */
import type { RtCamera, V3 } from '../../scene';
import { seenAt } from '../framing';

/** Solves the 8 numbers of a perspective map from four points to four. */
export function homography(from: readonly (readonly number[])[], to: readonly (readonly number[])[]): number[] | null {
  const m: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) for (let k = 8, f = m[r][c] / m[c][c]; k >= c; k--) m[r][k] -= f * m[c][k];
  }
  return m.map((r, i) => r[8] / r[i]);
}

/** Where the plane at height `z` is met by the camera's ray through (a, b), -1..1. */
export function onPlane(c: RtCamera, a: number, b: number, z: number): V3 | null {
  const d = [0, 1, 2].map((k) => c.forward[k] + c.right[k] * a + c.down[k] * b), t = (z - c.eye[2]) / d[2];
  return t > 0 ? [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t, z] : null;
}

/** The CSS transform (of an element w x h, from its top left corner) that shows the picture of `was` as `is` would see the plane at `z`. */
export function leant(was: RtCamera, is: RtCamera, z: number, w: number, h: number): string | undefined {
  const spots = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const px = ([a, b]: readonly number[]): [number, number] => [((a + 1) / 2) * w, ((b + 1) / 2) * h];
  const to: [number, number][] = [];
  for (const [a, b] of spots) {
    const p = onPlane(was, a, b, z), s = p && seenAt(is, p);
    if (!s) return undefined;
    to.push(px(s));
  }
  if (to.every((q, i) => Math.hypot(q[0] - px(spots[i])[0], q[1] - px(spots[i])[1]) < 0.3)) return undefined;
  const H = homography(spots.map(px), to);
  if (!H) return undefined;
  const [a, b, c, d, e, f, g, i] = H;
  return `matrix3d(${[a, d, 0, g, b, e, 0, i, 0, 0, 1, 0, c, f, 0, 1].map((v) => +v.toFixed(8)).join(',')})`;
}
