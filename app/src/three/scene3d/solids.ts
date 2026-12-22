/** Blocks between sheets (foam pads): upright prisms over an outline, closed and facing outwards. */
import { cleanRings, triangulateSheet } from './triangulate';
import type { Ring } from '../../geometry/polygon';
import type { Solid3D } from './types';

/** One block: its outline (y up, any winding, no holes), floor and top height, mm. */
export interface Block {
  ring: Ring;
  z0: number;
  z1: number;
}

export function prisms(blocks: readonly Block[]): Solid3D['mesh'] | null {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (const { ring, z0, z1 } of blocks) {
    const tri = triangulateSheet(cleanRings([ring], 0.04, 0.5), 3, () => -1);
    if (!tri) continue;
    const n = tri.xy.length / 2;
    const top = position.length / 3, low = top + n;
    for (const [z, nz] of [[z1, 1], [z0, -1]])
      for (let i = 0; i < n; i++) {
        position.push(tri.xy[2 * i], tri.xy[2 * i + 1], z);
        normal.push(0, 0, nz);
      }
    for (let t = 0; t < tri.index.length; t += 3) {
      const [a, b, c] = [tri.index[t], tri.index[t + 1], tri.index[t + 2]];
      index.push(top + a, top + b, top + c, low + a, low + c, low + b);
    }
    for (let k = 0; k < tri.boundary.length; k += 2) {
      const a = tri.boundary[k], b = tri.boundary[k + 1];
      const [ax, ay, bx, by] = [tri.xy[2 * a], tri.xy[2 * a + 1], tri.xy[2 * b], tri.xy[2 * b + 1]];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const q = position.length / 3;
      position.push(ax, ay, z1, ax, ay, z0, bx, by, z0, bx, by, z1);
      for (let i = 0; i < 4; i++) normal.push((by - ay) / l, (ax - bx) / l, 0);
      index.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
  }
  return index.length ? { position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index) } : null;
}
