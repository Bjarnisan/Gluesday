/**
 * How light lies on a white sheet between lamps, with bodies in the way: worked out here for a few points, so that a room can be set up by
 * numbers (room.ts) instead of by looking. Pure.
 */
import type { RtLight, RtMesh, V3 } from '../../scene';
import { glow } from '../light';

/** Triangles that may be in the way, with a ball round each body, so that most are passed over quickly. */
export interface Blocker {
  ball: [x: number, y: number, z: number, r: number];
  tri: Float64Array;
}

export function blockers(meshes: readonly RtMesh[]): Blocker[] {
  return meshes.map(({ positions: p, indices }) => {
    const [x, y, z] = [0, 1, 2].map((k) => {
      let a = Infinity, b = -Infinity;
      for (let i = k; i < p.length; i += 3) {
        a = Math.min(a, p[i]);
        b = Math.max(b, p[i]);
      }
      return (a + b) / 2;
    });
    let r = 0;
    for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i] - x, p[i + 1] - y, p[i + 2] - z));
    const tri = new Float64Array(indices.length * 3);
    indices.forEach((k, i) => tri.set([p[3 * k], p[3 * k + 1], p[3 * k + 2]], 3 * i));
    return { ball: [x, y, z, r], tri };
  });
}

/** Is something between o and o + d? */
export function blocked(o: V3, d: V3, by: readonly Blocker[]): boolean {
  const dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  for (const { ball: [x, y, z, r], tri: t } of by) {
    const a = x - o[0], b = y - o[1], c = z - o[2], k = Math.min(1, Math.max(0, (a * d[0] + b * d[1] + c * d[2]) / dd));
    if ((a - k * d[0]) ** 2 + (b - k * d[1]) ** 2 + (c - k * d[2]) ** 2 > r * r) continue;
    for (let i = 0; i < t.length; i += 9) {
      const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2], e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const tx = o[0] - t[i], ty = o[1] - t[i + 1], tz = o[2] - t[i + 2], u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const s = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (s > 1e-6 && s < 1) return true;
    }
  }
  return false;
}

/** What a white sheet at p that faces n shows of a lamp of radiance 1 (light.ts flatOf, with bodies in the way). */
export function seenOf(l: RtLight, p: V3, by: readonly Blocker[], n: V3 = [0, 0, 1], N = 14): number {
  const area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v);
  let e = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    // (each row a little further on: bars that run with the grid are not met all at once, or never)
    const a = (((i + 0.5) / N + (j * 0.618) / N) % 1) * 2 - 1, b = (((j + 0.5) / N + (i * 0.618) / N) % 1) * 2 - 1, g = glow(l.shape ?? 0, a, b);
    if (g <= 0) continue;
    const d = [0, 1, 2].map((k) => l.center[k] + l.u[k] * a + l.v[k] * b - p[k]) as V3, r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const c = Math.max(0, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) * Math.max(0, -(d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]));
    if (c > 0 && !blocked(p, d, by)) e += (g * c) / (r2 * r2);
  }
  return (e * area) / (N * N) / Math.PI;
}

/** The share of an even sky that a sheet lying at p still sees. */
export function openSky(p: V3, by: readonly Blocker[], N = 12): number {
  let open = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const r = Math.sqrt((i + 0.5) / N), a = (2 * Math.PI * (j + 0.5 * (i % 2))) / N;
    if (!blocked(p, [3000 * r * Math.cos(a), 3000 * r * Math.sin(a), 3000 * Math.sqrt(1 - r * r)], by)) open++;
  }
  return open / (N * N);
}

/** What the camera makes of light (rgb, a white card = 1; `bright`: how much of it is taken in): the curve of wgsl.ts developed(), still counted as light. */
export function developed(light: V3, bright = 0.83): V3 {
  const roll = (y: number): number => {
    const x = 0.42 * (Math.max(y, 0) / 0.42) ** 1.2;
    return x <= 0.74 ? x : 0.74 + 0.26 * (1 - Math.exp(-(x - 0.74) / 0.26));
  };
  const c = light.map((v) => v * bright), top = Math.max(...c, 1e-6), whole = roll(top) / top;
  return c.map((v) => Math.min(1, 0.65 * v * whole + 0.35 * roll(v))).map((v) => (v * (v + 0.035)) / (v + 0.05) * (1.05 / 1.035)) as V3;
}