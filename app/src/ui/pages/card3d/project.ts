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

export function eyeProjector(e: Eye): (p: V3) => [number, number] {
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
  const u = cross(r, f);
  return (p) => {
    const d: V3 = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]];
    const dot = (a: V3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    const z = dot(f) || 1e-6;
    return [e.viewW / 2 + ((dot(r) / z) * e.viewH) / (2 * half), e.viewH / 2 - ((dot(u) / z) * e.viewH) / (2 * half)];
  };
}
