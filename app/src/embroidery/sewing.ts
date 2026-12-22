/** The needle at work: what the card looks like at a moment of the pricking or the sewing. */
import type { Air, FrameState, View } from './gl';
import type { Plan, Rgb, Stitch, Thread } from './plan';

type V = [number, number, number];

const STEEL: Rgb = [0.6, 0.62, 0.66];
const L = 24;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (v: V): V => {
  const k = 1 / (Math.hypot(...v) || 1);
  return [v[0] * k, v[1] * k, v[2] * k];
};
const at = (p: V, d: V, s: number): V => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];

/** A sewing needle from its tip along `dir` to its eye. */
function needle(tip: V, dir: V): { air: Air[]; eye: V } {
  const d = unit(dir);
  const pt = (s: number, r: number) => {
    const p = at(tip, d, s);
    return { x: p[0], y: p[1], z: p[2], r };
  };
  const shaft: [number, number][] = [[0, 0.02], [0.8, 0.13], [2, 0.24], [3.5, 0.31], [6, 0.33]];
  for (let s = 8; s <= L - 4.5; s += 1.5) shaft.push([s, 0.33]);
  shaft.push([L - 3.8, 0.4], [L - 2.8, 0.46], [L - 1.2, 0.44], [L - 0.4, 0.33], [L, 0.05]);
  const slot = [L - 3.4, L - 2.8, L - 2, L - 1.5].map((s, i) => ({ ...pt(s, i === 0 || i === 3 ? 0.05 : 0.14), z: pt(s, 0).z + 0.05 }));
  return {
    air: [
      { pts: shaft.map(([s, r]) => pt(s, r)), color: STEEL, metal: true, seed: 1 },
      { pts: slot, color: [0.1, 0.1, 0.1], metal: true, seed: 2 },
    ],
    eye: at(tip, d, L - 2.4),
  };
}

/** Thread from a hole to the eye, hanging in a loose curve, with its short tail through the eye. */
function slackThread(from: V, eye: V, lift: number, s: Thread): Air {
  const mid: V = [(from[0] + eye[0]) / 2 + (eye[1] - from[1]) * 0.18, (from[1] + eye[1]) / 2 - (eye[0] - from[0]) * 0.18, Math.max(from[2], eye[2]) + lift];
  const q = (t: number): V => mix(mix(from, mid, t), mix(mid, eye, t), t);
  const pts = Array.from({ length: 30 }, (_, i) => q(i / 29));
  const n = pts.length;
  const dx = pts[n - 1][0] - pts[n - 4][0], dy = pts[n - 1][1] - pts[n - 4][1];
  const l = Math.hypot(dx, dy) || 1;
  for (let i = 1; i <= 8; i++) pts.push([eye[0] + (dx / l) * i * 0.6 - (dy / l) * i * i * 0.05, eye[1] + (dy / l) * i * 0.6 + (dx / l) * i * i * 0.05, eye[2] * (1 - i / 12)]);
  return { pts: pts.map(([x, y, z], i) => ({ x, y, z, r: s.r * Math.min(1, 0.45 + (pts.length - 1 - i) * 0.2) })), color: s.color, seed: s.seed };
}

/** Pricking: the needle stands over hole `i` and goes in; u 0..1. */
export function pricking(plan: Plan, i: number, u: number): Pick<FrameState, 'holes' | 'air' | 'stitches'> {
  const h = plan.holes[Math.min(i, plan.holes.length - 1)];
  const depth = u < 0.5 ? 3.5 - 8 * ease(u / 0.5) * 0.9 : -3.7 + 7.2 * ease((u - 0.5) / 0.5);
  const dir: V = [0.42, 0.3, 0.72];
  return { holes: i + (u >= 0.45 ? 1 : 0), stitches: 0, air: needle(at([h.x, h.y, 0], unit(dir), depth), dir).air };
}

const UP: V = [-0.25, -0.15, 0.95];
const DOWN: V = [0.35, 0.25, -0.9];

/**
 * One stitch, u 0..1: the needle comes up through the first hole, goes over, dives into the second, and the thread it
 * drags is drawn down until it lies flat.
 */
export function sewing(plan: Plan, i: number, u: number): Pick<FrameState, 'stitches' | 'partial' | 'air'> {
  const s: Stitch = plan.stitches[i];
  const a: V = [s.a[0], s.a[1], s.base], b: V = [s.b[0], s.b[1], s.base];
  const up = unit(UP), down = unit(DOWN);
  // the needle: eye first under the paper, tip leading
  const over = unit([b[0] - a[0], b[1] - a[1], 0]);
  if (u < 0.2) {
    const t = ease(u / 0.2);
    // coming up: the tip rises out of the hole, the rest is still below
    const n = needle(at(a, up, 2 + t * (L - 2)), [-up[0], -up[1], -up[2]]);
    return { stitches: i, air: n.air };
  }
  if (u < 0.62) {
    const t = ease((u - 0.2) / 0.42);
    const from = at(a, up, L);
    const to = at(b, down, -5);
    const tip = mix(from, to, t);
    tip[2] += Math.sin(Math.PI * t) * 3;
    // turning over: from pointing up to pointing down, through the direction of travel
    const d = unit(mix(mix(up, over, clamp(t * 2)), down, clamp(t * 2 - 1)));
    const n = needle(tip, [-d[0], -d[1], -d[2]]);
    const out = clamp(n.eye[2] / 3);
    return { stitches: i, air: [...n.air, slackThread(a, mix(a, n.eye, out), 2 + 3 * (1 - t), s)] };
  }
  if (u < 0.82) {
    const t = ease((u - 0.62) / 0.2);
    const n = needle(at(b, down, -5 + t * (L + 6)), [-down[0], -down[1], -down[2]]);
    const eye: V = n.eye[2] > s.base ? n.eye : b;
    return { stitches: i, air: [...n.air, slackThread(a, eye, 3 * (1 - t) + 1.5, s)] };
  }
  // pulled tight
  const k = ease((u - 0.82) / 0.18);
  const n = s.pts.length;
  const nx = -over[1], ny = over[0];
  const pts = s.pts.map((p, j): V => {
    const t = j / (n - 1), arc = Math.sin(Math.PI * t);
    return [p[0] + nx * arc * 2.2 * (1 - k), p[1] + ny * arc * 2.2 * (1 - k), p[2] + arc * 3.2 * (1 - k) ** 1.5];
  });
  return { stitches: i, partial: { ...s, pts } };
}

/** The whole card done. */
export const done = (plan: Plan, view: View, side: 'front' | 'back' = 'front'): FrameState => ({ view, side, holes: plan.holes.length, stitches: plan.stitches.length });
