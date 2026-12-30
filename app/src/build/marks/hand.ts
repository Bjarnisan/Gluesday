/**
 * EXPERIMENT: turns a sparse list of points (a mouse drag, a letter shape) into a hand-made stroke:
 * smooth path, tremor and drift by skill, and a believable pressure when the input has none.
 */
import { mulberry32 } from '../../util/random';
import type { MarkStroke } from './types';

export interface Sample {
  x: number; // mm
  y: number;
  p: number; // pressure 0..1
  s: number; // arc length mm
  tx: number; // unit tangent
  ty: number;
  /** Of a felt tip's pass: how broad it touches, times the tip (media.ts passes). */
  wide?: number;
}

export function noise1(seed: number): (t: number) => number {
  const r = mulberry32(seed >>> 0);
  const v = Array.from({ length: 256 }, () => r() * 2 - 1);
  return (t: number) => {
    const i = Math.floor(t);
    const f = t - i;
    const u = f * f * (3 - 2 * f);
    return v[i & 255] * (1 - u) + v[(i + 1) & 255] * u;
  };
}

export const STEP_MM = 0.12;
/**
 * A curve through a long run and then a short one comes in so fast that it swings far past the turn (4 mm in a scribble with lines 30 mm long: a row
 * of round tongues). In a drawn line it comes in and leaves with at most this many times the way between the two points: a small loop, as a hand makes.
 */
const OVERSHOOT = 2.5;

export function handStroke(st: MarkStroke, index: number): Sample[] {
  const seed = (st.seed ?? 1) * 7919 + index * 131 + 5;
  const skill = st.skill ?? 0.5;
  const P = st.points;
  if (!P.length) return [];
  // Catmull-Rom through the points (a doubled point makes a corner)
  const raw: { x: number; y: number; p: number | undefined; w?: number }[] = [];
  const at = (i: number) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (len < 1e-6) continue;
    const n = Math.max(2, Math.ceil(len / STEP_MM));
    const into = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) / 2, out_ = Math.hypot(p3[0] - p1[0], p3[1] - p1[1]) / 2, most = OVERSHOOT * len;
    const slow = st.drawn && Math.max(into, out_) > most ? [Math.min(1, most / into), Math.min(1, most / Math.max(1e-6, out_))] : null;
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (d: number) => slow
        ? (2 * t3 - 3 * t2 + 1) * p1[d] + (t3 - 2 * t2 + t) * slow[0] * 0.5 * (p2[d] - p0[d]) + (3 * t2 - 2 * t3) * p2[d] + (t3 - t2) * slow[1] * 0.5 * (p3[d] - p1[d])
        : 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3);
      const pr = p1[2] === undefined || p2[2] === undefined ? undefined : p1[2] + (p2[2] - p1[2]) * t;
      raw.push({ x: c(0), y: c(1), p: pr, ...(st.flow ? { w: (p1[3] ?? 1) + ((p2[3] ?? 1) - (p1[3] ?? 1)) * t } : {}) });
    }
  }
  const last = P[P.length - 1];
  raw.push({ x: last[0], y: last[1], p: last[2], ...(st.flow ? { w: last[3] ?? 1 } : {}) });
  if (raw.length < 2) raw.push({ x: last[0] + 0.05, y: last[1] + 0.02, p: last[2] });

  const arc: number[] = [0];
  for (let i = 1; i < raw.length; i++) arc.push(arc[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const L = Math.max(0.1, arc[arc.length - 1]);

  // hand: slow drift (arm), 3-4 mm wobble (wrist), fine tremor (fingers)
  const shaky = Math.pow(1 - skill, 1.5);
  const nx = [noise1(seed + 1), noise1(seed + 2), noise1(seed + 3)];
  const ny = [noise1(seed + 4), noise1(seed + 5), noise1(seed + 6)];
  const k = st.shake ?? 1;
  const amp = [0.12 + 1.1 * shaky, 0.03 + 0.5 * shaky, 0.015 + 0.12 * shaky].map((a) => a * k);
  const per = [14, 4, 1.1].map((p) => p * Math.max(0.25, Math.min(1, k)));
  const np = noise1(seed + 7);
  const out: Sample[] = [];
  for (let i = 0; i < raw.length; i++) {
    let dx = 0, dy = 0;
    for (let k = 0; k < 3; k++) {
      dx += amp[k] * nx[k](arc[i] / per[k]);
      dy += amp[k] * ny[k](arc[i] / per[k]);
    }
    let p = raw[i].p;
    if (p === undefined) {
      // no pen pressure: touch down firmly, speed up (lighter) on long runs, press harder in turns, lift off thinning
      const a = raw[Math.max(0, i - 8)], b = raw[i], c = raw[Math.min(raw.length - 1, i + 8)];
      let turn = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      const down = Math.min(1, 0.55 + arc[i] / 2.5);
      const up = Math.min(1, 0.4 + (L - arc[i]) / 4.5);
      p = (0.68 + 0.18 * Math.min(1, turn) + 0.16 * np(arc[i] / 9) * (0.5 + shaky)) * down * up;
    }
    out.push({ x: raw[i].x + dx, y: raw[i].y + dy, p: Math.max(0.05, Math.min(1, p)), s: arc[i], tx: 1, ty: 0, ...(st.flow ? { wide: raw[i].w ?? 1 } : {}) });
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 3)], b = out[Math.min(out.length - 1, i + 3)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    out[i].tx = (b.x - a.x) / l;
    out[i].ty = (b.y - a.y) / l;
  }
  return out;
}
