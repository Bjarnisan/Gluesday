/**
 * A bead of white glue (photo quality). The app's height map has a flat top, right for the paint of a glue seen from above, but a
 * flat clear top mirrors the whole window at once and the bead looks painted white. Glue is a liquid while it dries: its skin is drawn
 * tight and bulges evenly, like a soap film with air behind it. That is one equation (the bend is the same everywhere, height 0 at the
 * outline), solved on the mesh. A dome has one narrow place where it mirrors the window: the bright line along a real bead.
 */
import type { RtMesh } from '../scene';

export interface Bulge {
  /** Slope at the outline (tangent), by eye against photos of beads. */
  rim: number;
  /** No bulge higher than this: a puddle is flat in the middle, mm. */
  highest: number;
  /** How much of the slope of the app's own map stays: its rounded rim is a step beside a dome. */
  keep: number;
}
export const DRIED: Bulge = { rim: 0.75, highest: 0.9, keep: 0.7 };
export const WET: Bulge = { rim: 0.8, highest: 1.2, keep: 0.4 };
const ROUNDS = 220;

/** `top`: indices of the part seen from above, first in the mesh. uv = thickness mm, distance to the outline mm. */
export function domed(mesh: RtMesh, top: number, { rim: slope, highest, keep }: Bulge): RtMesh {
  const { positions: P, normals: N, indices: I } = mesh, n = P.length / 3, uv = mesh.uvs!;
  const area = new Float32Array(n), rim = new Uint8Array(n), edges = new Map<number, { w: number; uses: number }>();
  for (let t = 0; t < top; t += 3)
    for (let c = 0; c < 3; c++) {
      const a = I[t + c], b = I[t + ((c + 1) % 3)], o = I[t + ((c + 2) % 3)];
      const ax = P[3 * a] - P[3 * o], ay = P[3 * a + 1] - P[3 * o + 1], bx = P[3 * b] - P[3 * o], by = P[3 * b + 1] - P[3 * o + 1];
      const twice = Math.max(1e-7, Math.abs(ax * by - ay * bx));
      area[o] += twice / 6;
      const key = Math.min(a, b) * n + Math.max(a, b), e = edges.get(key);
      const w = Math.min(4, Math.max(0.02, (ax * bx + ay * by) / twice)) / 2; // (half the cotangent of the angle across)
      if (e) (e.w += w), e.uses++;
      else edges.set(key, { w, uses: 1 });
    }
  const near: number[][] = Array.from({ length: n }, () => []), sum = new Float32Array(n);
  for (const [key, e] of edges) {
    const a = Math.floor(key / n), b = key % n;
    if (e.uses < 2) rim[a] = rim[b] = 1;
    near[a].push(b, e.w);
    near[b].push(a, e.w);
    sum[a] += e.w;
    sum[b] += e.w;
  }
  const u = new Float32Array(n);
  for (let r = 0; r < ROUNDS; r++)
    for (let i = 0; i < n; i++) {
      if (rim[i] || !sum[i]) continue;
      let s = area[i];
      const q = near[i];
      for (let k = 0; k < q.length; k += 2) s += q[k + 1] * u[q[k]];
      u[i] += 1.85 * (s / sum[i] - u[i]);
    }
  const grad = new Float32Array(2 * n), share = new Float32Array(n);
  for (let t = 0; t < top; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const x1 = P[3 * b] - P[3 * a], y1 = P[3 * b + 1] - P[3 * a + 1], x2 = P[3 * c] - P[3 * a], y2 = P[3 * c + 1] - P[3 * a + 1], det = x1 * y2 - x2 * y1;
    if (Math.abs(det) < 1e-7) continue;
    const u1 = u[b] - u[a], u2 = u[c] - u[a], w = Math.abs(det), gx = (u1 * y2 - u2 * y1) / det, gy = (u2 * x1 - u1 * x2) / det;
    for (const i of [a, b, c]) (grad[2 * i] += gx * w), (grad[2 * i + 1] += gy * w), (share[i] += w);
  }
  const steep: number[] = [];
  let high = 0;
  for (let i = 0; i < n; i++) {
    if (!share[i]) continue;
    grad[2 * i] /= share[i];
    grad[2 * i + 1] /= share[i];
    high = Math.max(high, u[i]);
    if (rim[i]) steep.push(Math.hypot(grad[2 * i], grad[2 * i + 1]));
  }
  steep.sort((a, b) => a - b);
  if (!steep.length || !high) return mesh;
  const k = Math.min(slope / Math.max(1e-6, steep[Math.floor(0.8 * steep.length)]), highest / high);
  const positions = P.slice(), normals = N.slice(), uvs = uv.slice();
  for (let i = 0; i < n; i++) {
    if (!share[i]) continue;
    positions[3 * i + 2] += k * u[i];
    uvs[2 * i] += k * u[i];
    const z = Math.max(0.05, N[3 * i + 2]), sx = (-keep * N[3 * i]) / z + k * grad[2 * i], sy = (-keep * N[3 * i + 1]) / z + k * grad[2 * i + 1], l = 1 / Math.hypot(sx, sy, 1);
    normals.set([-sx * l, -sy * l, l], 3 * i);
  }
  return { ...mesh, positions, normals, uvs };
}
