/**
 * The cutting mat as a body: the one of the straight-down view (render/workSurface.ts gives its place, size, corners and thickness), with
 * its upper edge rounded and its side standing on the table. Canvas mm, y down, z up. Pure.
 */
import { MAT_BEVEL_MM, type WorkMat } from '../render/workSurface';

type Outlined = Pick<WorkMat, 'x' | 'y' | 'w' | 'h' | 'radius'>;
/** Steps round each corner, and over the rounded edge. */
const CORNER = 14, ROUND = 6;

/** The mat's outline, `inset` mm inside its edge, once round: from +x to +y (seen with y down: clockwise). */
export function matOutline(m: Outlined, inset = 0): [x: number, y: number][] {
  const r = Math.max(0.01, m.radius - inset), out: [number, number][] = [];
  const mids = [[m.x + m.w - m.radius, m.y + m.h - m.radius], [m.x + m.radius, m.y + m.h - m.radius], [m.x + m.radius, m.y + m.radius], [m.x + m.w - m.radius, m.y + m.radius]];
  mids.forEach(([x, y], q) => {
    for (let i = 0; i <= CORNER; i++) {
      const a = ((q + i / CORNER) * Math.PI) / 2;
      out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  });
  return out;
}

/** The part of a rectangle (x, y, width, height) inside a convex outline that runs the way matOutline does; empty = none of it. */
export function cutToOutline([x, y, w, h]: readonly [number, number, number, number], outline: readonly [number, number][]): [number, number][] {
  let part: [number, number][] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  for (let i = 0; i < outline.length && part.length; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % outline.length], ex = bx - ax, ey = by - ay;
    if (ex * ex + ey * ey < 1e-12) continue;
    const side = part.map(([px, py]) => ex * (py - ay) - ey * (px - ax)), next: [number, number][] = [];
    part.forEach((p, k) => {
      const n = (k + 1) % part.length, q = part[n], a = side[k], b = side[n];
      if (a >= 0) next.push(p);
      if (a >= 0 !== b >= 0) next.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
    });
    part = next;
  }
  return part;
}

/** All of the mat but its flat top: the rounded edge from `top` (the height of the flat) and the side down to `foot`. */
export function matEdge(m: Outlined, top: number, foot: number): { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], b = Math.min(MAT_BEVEL_MM, top - foot);
  const out = matOutline(m, 0).map((_, i): [number, number] => { const q = Math.floor(i / (CORNER + 1)), a = ((q + (i % (CORNER + 1)) / CORNER) * Math.PI) / 2; return [Math.cos(a), Math.sin(a)]; });
  const ring = (inset: number, z: number, lean: number): void => matOutline(m, inset).forEach(([x, y], i) => {
    pos.push(x, y, z);
    nor.push(out[i][0] * lean, out[i][1] * lean, Math.sqrt(1 - lean * lean));
  });
  for (let k = 0; k <= ROUND; k++) {
    const a = ((k / ROUND) * Math.PI) / 2;
    ring(b * (1 - Math.sin(a)), top - b * (1 - Math.cos(a)), Math.sin(a));
  }
  ring(0, foot, 1);
  const n = out.length;
  for (let k = 0; k <= ROUND; k++) for (let i = 0; i < n; i++) {
    const a = k * n + i, c = k * n + ((i + 1) % n);
    idx.push(a, a + n, c, c, a + n, c + n);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx) };
}
