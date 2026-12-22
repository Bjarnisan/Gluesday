/**
 * Where to look from so that the whole pop-up is in the window at every opening, whatever the card's format. The eye is
 * the 3D paper renderer's tilted one (ThreeRenderer drawTilted): a 28 degree lens aimed at a point, at a distance of
 * 0.56 of the card's diagonal over tan 14 degrees, divided by the zoom.
 */
import { point, type V3 } from './solver';

const UP = Math.tan((28 * Math.PI) / 360);
/** How much of the window the card may fill. */
const FILL = 0.92;

export interface Framing {
  target: V3;
  zoom: number;
}

/** The corners of the two pages from shut to open, mm in the world. */
export function cardCorners(W: number, D: number): V3[] {
  const out: V3[] = [];
  for (let deg = 0; deg <= 90; deg += 7.5) {
    const th = (deg * Math.PI) / 180;
    for (const x of [0, W]) out.push(point(th, x, 0, 0), point(th, x, D, 0), point(th, x, 0, D));
  }
  return out;
}

/** Where `p` comes in the window, -1..1 each way (x right, y up). */
export function seen(p: V3, f: Framing, W: number, D: number, aspect: number, yawDeg: number, tiltDeg: number): [number, number] {
  const yaw = (yawDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
  const dist = (0.56 * Math.hypot(W, D)) / UP / Math.min(1, aspect) / f.zoom;
  const back: V3 = [Math.sin(tilt) * Math.sin(yaw), -Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt)];
  const right: V3 = [Math.cos(yaw), Math.sin(yaw), 0];
  const up: V3 = [-Math.cos(tilt) * Math.sin(yaw), Math.cos(tilt) * Math.cos(yaw), Math.sin(tilt)];
  const q: V3 = [p[0] - f.target[0], p[1] - f.target[1], p[2] - f.target[2]];
  const dot = (a: V3) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
  const away = dist - dot(back);
  return [dot(right) / (away * UP * aspect), dot(up) / (away * UP)];
}

export function framing(W: number, D: number, aspect: number, yawDeg: number, tiltDeg: number): Framing {
  const points = cardCorners(W, D);
  const f: Framing = { target: [W / 2, -D * 0.4, D * 0.3], zoom: 1 };
  const yaw = (yawDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
  const up: V3 = [-Math.cos(tilt) * Math.sin(yaw), Math.cos(tilt) * Math.cos(yaw), Math.sin(tilt)];
  const right: V3 = [Math.cos(yaw), Math.sin(yaw), 0];
  // by turns: the picture in the middle, then as large as fits
  for (let i = 0; i < 12; i++) {
    const at = points.map((p) => seen(p, f, W, D, aspect, yawDeg, tiltDeg));
    const xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
    const dist = (0.56 * Math.hypot(W, D)) / UP / Math.min(1, aspect) / f.zoom;
    const mx = ((Math.max(...xs) + Math.min(...xs)) / 2) * dist * UP * aspect, my = ((Math.max(...ys) + Math.min(...ys)) / 2) * dist * UP;
    f.target = [f.target[0] + right[0] * mx + up[0] * my, f.target[1] + right[1] * mx + up[1] * my, f.target[2] + right[2] * mx + up[2] * my];
    const most = Math.max(...points.map((p) => seen(p, f, W, D, aspect, yawDeg, tiltDeg)).flat().map(Math.abs));
    f.zoom *= FILL / most;
  }
  return f;
}
