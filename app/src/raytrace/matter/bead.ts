/**
 * A bead of white glue (photo quality). The app's height map has a flat top, right for the paint of a glue seen from above, but a
 * flat clear top mirrors the whole window at once and the bead looks painted white. Glue is a liquid while it dries: its skin is drawn
 * tight and bulges evenly, like a soap film with air behind it. That is one equation (the bend is the same everywhere, height 0 at the
 * outline), solved on the mesh. A dome has one narrow place where it mirrors the window: the bright line along a real bead.
 */
import { finish } from '../../util/steps';
import { fbm2D } from '../../geometry/noise';
import type { RtMesh } from '../scene';

export interface Bulge {
  /** Slope at the outline (tangent), by eye against photos of beads. */
  rim: number;
  /** No bulge higher than this: a puddle is flat in the middle, mm. */
  highest: number;
  /** How much of the slope of the app's own map stays: its rounded rim is a step beside a dome. */
  keep: number;
  /** What is left of the height of the app's map: white glue is half water, and the paper drinks from it. */
  thin: number;
  /** How uneven it was laid: share by which it rises and falls along the way. */
  lumps: number;
}
/**
 * White glue, dried: hardly seen but for its shine, unless there is much of it (blind viewers: "glue is hardly seen in real cards").
 * thin, 0.3, is an ESTIMATE: about half of white glue is water (makers give 40 to 55 % solids), and of the rest paper drinks some, taken as a
 * third. No photo gives the height itself. What the one good photo does show (references 11 kid-letter-k, dried on blue construction paper): no
 * step and no shadow at the outline, a soft darker patch there, and small sharp glints in the middle only. That is what this is checked against.
 */
export const DRIED: Bulge = { rim: 0.2, highest: 0.45, keep: 0.3, thin: 0.3, lumps: 0.3 };
/** Hot glue sets before it can run: the steepest and the highest. */
export const HOT: Bulge = { rim: 1, highest: 1.6, keep: 0.45, thin: 1, lumps: 0.45 };
export const WET: Bulge = { rim: 0.8, highest: 1.2, keep: 0.4, thin: 1, lumps: 0 };
/** White glue brushed out and still wet (GlueLayer.laid.film): a brush leaves it flat, it cannot stand in a dome. */
export const BRUSHED_WET: Bulge = { rim: 0.45, highest: 0.3, keep: 0.5, thin: 0.6, lumps: 0 };
const ROUNDS = 220;

/** Dried rim of glue that was brushed out: how far in it lies and how wide it is (mm), how steep its flanks are at most, and how much of the
 * slope of the app's map stays: that ends like a bead, far too steep for a film. */
const RIM = { at: 0.36, wide: 0.22, slope: 0.26, keep: 0.12 };
/**
 * Glue brushed out thin. It dries from the edge inwards and draws glue there: a low rim runs along the outline. The app's map says how far
 * the outline is only for the first quarter of a mm; here it is measured on the mesh, and is in uv.y after this.
 */
export function brushedOut(mesh: RtMesh, top: number): RtMesh {
  const { positions: P, normals: N, indices: I } = mesh, n = P.length / 3;
  const near: Set<number>[] = Array.from({ length: n }, () => new Set()), uses = new Map<number, number>();
  for (let t = 0; t < top; t += 3)
    for (let c = 0; c < 3; c++) {
      const a = I[t + c], b = I[t + ((c + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b);
      near[a].add(b), near[b].add(a), uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  const rim: number[] = [];
  for (const [key, k] of uses) if (k < 2) rim.push(Math.floor(key / n), key % n);
  if (!rim.length) return mesh;
  // each point keeps the nearest point of the outline that a neighbour knows of
  const from = new Int32Array(n).fill(-1), d = new Float32Array(n).fill(Infinity);
  for (const i of rim) (from[i] = i), (d[i] = 0);
  for (let line = [...new Set(rim)]; line.length; ) {
    const next = new Set<number>();
    for (const i of line)
      for (const j of near[i]) {
        const r = from[i], q = Math.hypot(P[3 * j] - P[3 * r], P[3 * j + 1] - P[3 * r + 1]);
        if (q < d[j] - 1e-6) (d[j] = q), (from[j] = r), next.add(j);
      }
    line = [...next];
  }
  for (let r = 0; r < 3; r++) {
    const was = d.slice();
    for (let i = 0; i < n; i++) if (d[i] > 0 && d[i] < Infinity) { let s = 0; for (const j of near[i]) s += was[j]; d[i] = 0.5 * was[i] + (0.5 * s) / near[i].size; }
  }
  const grad = new Float32Array(2 * n), share = new Float32Array(n);
  for (let t = 0; t < top; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const x1 = P[3 * b] - P[3 * a], y1 = P[3 * b + 1] - P[3 * a + 1], x2 = P[3 * c] - P[3 * a], y2 = P[3 * c + 1] - P[3 * a + 1], det = x1 * y2 - x2 * y1;
    if (Math.abs(det) < 1e-7) continue;
    const u1 = d[b] - d[a], u2 = d[c] - d[a], w = Math.abs(det), gx = (u1 * y2 - u2 * y1) / det, gy = (u2 * x1 - u1 * x2) / det;
    for (const i of [a, b, c]) (grad[2 * i] += gx * w), (grad[2 * i + 1] += gy * w), (share[i] += w);
  }
  const normals = N.slice(), uvs = mesh.uvs!.slice();
  for (let i = 0; i < n; i++) {
    if (!share[i]) continue;
    const y = (d[i] - RIM.at) / RIM.wide, e = Math.exp(-y * y), g = (-2.33 * RIM.slope * y * e) / share[i]; // (2.33: y e^-y² is 0.43 at most)
    const z = Math.max(0.05, N[3 * i + 2]), sx = (-RIM.keep * N[3 * i]) / z + g * grad[2 * i], sy = (-RIM.keep * N[3 * i + 1]) / z + g * grad[2 * i + 1], l = 1 / Math.hypot(sx, sy, 1);
    normals.set([-sx * l, -sy * l, l], 3 * i);
    uvs[2 * i] += 1.17 * RIM.slope * RIM.wide * e;
    uvs[2 * i + 1] = d[i];
  }
  return { ...mesh, normals, uvs };
}

/** `top`: indices of the part seen from above, first in the mesh. uv = thickness mm, distance to the outline mm. */
export const domed = (...a: Parameters<typeof domedSteps>): RtMesh => finish(domedSteps(...a));
/** domed() in small parts. */
export function* domedSteps(mesh: RtMesh, top: number, { rim: slope, highest, keep, thin, lumps }: Bulge): Generator<void, RtMesh> {
  const { positions: P, normals: N, indices: I } = mesh, n = P.length / 3, uv = mesh.uvs!;
  const area = new Float32Array(n), rim = new Uint8Array(n), edges = new Map<number, { w: number; uses: number }>();
  for (let t = 0; t < top; t += 3) {
    if (t % 60000 === 59997) yield;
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
  }
  yield;
  const near: number[][] = Array.from({ length: n }, () => []), sum = new Float32Array(n);
  for (const [key, e] of edges) {
    const a = Math.floor(key / n), b = key % n;
    if (e.uses < 2) rim[a] = rim[b] = 1;
    near[a].push(b, e.w);
    near[b].push(a, e.w);
    sum[a] += e.w;
    sum[b] += e.w;
  }
  yield;
  const u = new Float32Array(n), some = Math.max(1, Math.round(200000 / Math.max(1, n)));
  for (let r = 0; r < ROUNDS; r++) {
    if (r % some === some - 1) yield;
    for (let i = 0; i < n; i++) {
      if (rim[i] || !sum[i]) continue;
      let s = area[i];
      const q = near[i];
      for (let k = 0; k < q.length; k += 2) s += q[k + 1] * u[q[k]];
      u[i] += 1.85 * (s / sum[i] - u[i]);
    }
  }
  yield;
  if (lumps) for (let i = 0; i < n; i++) u[i] *= Math.max(0.3, 1 + lumps * (1.6 * fbm2D(P[3 * i], P[3 * i + 1], 11, 7, 1) + 0.7 * fbm2D(P[3 * i], P[3 * i + 1], 12, 2.6, 1)));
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
    const lost = (1 - thin) * Math.max(0, uvs[2 * i]);
    positions[3 * i + 2] += k * u[i] - lost;
    uvs[2 * i] += k * u[i] - lost;
    const z = Math.max(0.05, N[3 * i + 2]), sx = (-keep * N[3 * i]) / z + k * grad[2 * i], sy = (-keep * N[3 * i + 1]) / z + k * grad[2 * i + 1], l = 1 / Math.hypot(sx, sy, 1);
    normals.set([-sx * l, -sy * l, l], 3 * i);
  }
  return { ...mesh, positions, normals, uvs };
}
