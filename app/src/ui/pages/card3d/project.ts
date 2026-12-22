/**
 * Where a point of the tilted 3D view lands on screen, CSS px in the viewport. The same eye as
 * three/render/ThreeRenderer.renderOrbit (card3d.test.ts holds the two together against three.js).
 */
import type { OrbitView } from '../../../engine/renderModes';
import type { V3 } from './book';

export const ORBIT_FOV = 28;

export interface Eye {
  target: V3;
  widthMm: number;
  heightMm: number;
  orbit: OrbitView;
  viewW: number;
  viewH: number;
}

/** Where the eye is, and its axes: forwards, right, up; `half`: tangent of half the upright field of view; `mid`: where on screen it looks at. */
export function eyeFrame(e: Eye): { pos: V3; f: V3; r: V3; u: V3; half: number; mid: [number, number] } {
  const yaw = (e.orbit.yawDeg * Math.PI) / 180, tilt = (e.orbit.tiltDeg * Math.PI) / 180;
  const aspect = e.viewW / e.viewH;
  const half = Math.tan((ORBIT_FOV * Math.PI) / 360);
  const dist = (0.56 * Math.hypot(e.widthMm, e.heightMm)) / half / Math.min(1, aspect) / e.orbit.zoom;
  const pos: V3 = [e.target[0] + dist * Math.sin(tilt) * Math.sin(yaw), e.target[1] - dist * Math.sin(tilt) * Math.cos(yaw), e.target[2] + dist * Math.cos(tilt)];
  const up: V3 = tilt > 0.02 ? [0, 0, 1] : [-Math.sin(yaw), Math.cos(yaw), 0];
  const unit = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = unit([e.target[0] - pos[0], e.target[1] - pos[1], e.target[2] - pos[2]]);
  const r = unit(cross(f, up));
  const [panX, panY] = e.orbit.pan ?? [0, 0];
  return { pos, f, r, u: cross(r, f), half, mid: [e.viewW * (0.5 + panX), e.viewH * (0.5 + panY)] };
}

export function eyeProjector(e: Eye): (p: V3) => [number, number] {
  const { pos, f, r, u, half, mid } = eyeFrame(e);
  return (p) => {
    const d: V3 = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]];
    const dot = (a: V3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    const z = dot(f) || 1e-6;
    return [mid[0] + ((dot(r) / z) * e.viewH) / (2 * half), mid[1] - ((dot(u) / z) * e.viewH) / (2 * half)];
  };
}

/** The way back: the point of the table (z = 0) that is seen at a place on screen, and where it is seen from. Null: no table there. */
export function tableUnder(e: Eye, x: number, y: number): { at: V3; from: V3 } | null {
  const { pos, f, r, u, half, mid } = eyeFrame(e);
  const a = ((x - mid[0]) * 2 * half) / e.viewH, b = ((mid[1] - y) * 2 * half) / e.viewH;
  const d = [0, 1, 2].map((i) => f[i] + a * r[i] + b * u[i]) as V3;
  if (d[2] > -1e-4) return null;
  const t = -pos[2] / d[2];
  return { at: [pos[0] + t * d[0], pos[1] + t * d[1], 0], from: pos };
}

/** Is there a triangle of `mesh` between `from` and `to`? */
export function hides(mesh: { position: ArrayLike<number>; index: ArrayLike<number> }, from: V3, to: V3): boolean {
  const { position: p, index } = mesh;
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const hx = d[1] * vz - d[2] * vy, hy = d[2] * vx - d[0] * vz, hz = d[0] * vy - d[1] * vx;
    const det = ux * hx + uy * hy + uz * hz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = from[0] - p[a], sy = from[1] - p[a + 1], sz = from[2] - p[a + 2];
    const s = (sx * hx + sy * hy + sz * hz) / det;
    if (s < 0 || s > 1) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
    const t = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (t < 0 || s + t > 1) continue;
    const at = (vx * qx + vy * qy + vz * qz) / det;
    if (at > 0 && at < 0.9999) return true;
  }
  return false;
}
