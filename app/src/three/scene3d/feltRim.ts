/**
 * The rim of a piece of felt. Scissors squeeze it and it springs back: no sharp edge but a round shoulder, as everything in a mat of fibres is round
 * (references/39-felt). The sheet itself is made thinner towards its outline, so every 3D view has it. Round it stands a haze of loose fibres, so that it
 * ends in no line: in 3D paper addFuzz, in a photo raytrace/matter/feltHairs.ts. Pure, seeded.
 */
import type { PaperTypeId } from '../../model/types';
import { mulberry32 } from '../material/noise';
import { withFront } from './fringe';
import type { Tri2D } from './triangulate';
import type { Mesh3D } from './types';

export const isFelt = (id: PaperTypeId): boolean => id === 'felt';

/** How far in the shoulder begins, mm, and what is left of the thickness at the outline. ESTIMATES by eye: pieces of 1 mm. */
export const FELT_RIM_MM = 0.45;
const LEFT = 0.58;

/** Thickness so far from the outline (mm), as a share. */
export function feltRound(edgeMm: number): number {
  const q = 1 - Math.min(1, Math.max(0, edgeMm) / FELT_RIM_MM);
  return LEFT + (1 - LEFT) * Math.sqrt(1 - q * q);
}

/** Fibres on a mm of the outline, how far they reach on average and at most, how wide, mm: a few pixels' worth each, for the live picture has no finer ones. */
const PER_MM = 50, MEAN_MM = 0.16, MOST_MM = 1, WIDE_MM = 0.034;
const STEPS = 2;
/** One shorter than this is a single triangle, mm: nobody sees it bend. */
const SHORT_MM = 0.24;
/** The most on one piece. */
const MOST = 15000;

/** `m` with its fuzz, as part of its front: its colour, its light, no drawing of its own. */
export function* addFuzz(m: Mesh3D, tri: Tri2D, seed: number): Generator<void, Mesh3D> {
  const nb = tri.boundary.length / 2, r = mulberry32(seed), P = m.position, first = P.length / 3, n = tri.xy.length / 2;
  const pos: number[] = [], up: number[] = [], uv: number[] = [], mm: number[] = [], index: number[] = [];
  let turn = 0, round = 0;
  for (let k = 0; k < nb; k++) {
    const a = 3 * tri.boundary[2 * k], b = 3 * tri.boundary[2 * k + 1];
    turn += P[a] * P[b + 1] - P[b] * P[a + 1];
    round += Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]);
  }
  const side = turn >= 0 ? 1 : -1, perMm = Math.min(PER_MM, MOST / Math.max(round, 1e-6)), wide = WIDE_MM * (PER_MM / perMm);
  let owed = r(), done = 0;
  for (let k = 0; k < nb; k++) {
    const a = tri.boundary[2 * k], b = tri.boundary[2 * k + 1], dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], len = Math.hypot(dx, dy);
    if (!(len > 1e-6)) continue;
    const ox = (dy * side) / len, oy = (-dx * side) / len;
    for (owed += len * perMm; owed >= 1; owed--) {
      if (++done % 500 === 0) yield;
      const t = r(), mix = (v: Float32Array, size: number, c: number): number => v[size * a + c] + (v[size * b + c] - v[size * a + c]) * t;
      // (out of the shoulder, or out of the side: between its foot, the same point of the back, and its rim)
      const s = r() * 1.5 - 0.5, foot = P[3 * (n + a) + 2] + (P[3 * (n + b) + 2] - P[3 * (n + a) + 2]) * t, rim = mix(P, 3, 2), high = rim - foot;
      const inner = s < 0 ? 2 * s * 0.8 * FELT_RIM_MM : -0.03, z0 = s < 0 ? rim + high * (1 / LEFT - 1) * Math.sqrt(1 - (1 + 2 * s * 0.8) ** 2) * 0.9 : rim - 0.85 * high * s;
      const L = Math.min(MOST_MM, 0.06 - MEAN_MM * Math.log(1 - r())), steps = L < SHORT_MM ? 1 : STEPS, step = (L - inner * 0.3) / steps, w = 0.5 * wide * (0.6 + 0.8 * r());
      let x = mix(P, 3, 0) + ox * inner, y = mix(P, 3, 1) + oy * inner, z = z0, dir = Math.atan2(oy, ox) + (r() + r() - 1) * 2.2, rise = (r() - 0.35) * 0.9;
      const bend = (r() + r() - 1) * 1.6, u = mix(m.uv, 2, 0), v = mix(m.uv, 2, 1), pu = mix(m.paperMm, 2, 0), pv = mix(m.paperMm, 2, 1), base = first + pos.length / 3;
      // (one stands in the light, the next in the shade of others)
      const lx = (r() - 0.5) * 0.8 + 0.2 * ox, ly = (r() - 0.5) * 0.8 + 0.2 * oy, ll = 1 / Math.hypot(lx, ly, 1);
      for (let q = 0; q <= steps; q++) {
        // (pointed: its end is one point)
        const h = w * (1 - (0.4 * q) / steps), nx = -Math.sin(dir) * h, ny = Math.cos(dir) * h, o = base + 2 * q;
        for (const k of q < steps ? [1, -1] : [0]) {
          pos.push(x + k * nx, y + k * ny, z);
          up.push(lx * ll, ly * ll, ll);
          uv.push(u, v);
          mm.push(pu + q * step, pv + k * h);
        }
        if (q < steps) index.push(o, o + 1, o + 2);
        if (q < steps - 1) index.push(o + 1, o + 3, o + 2);
        x += Math.cos(dir) * step;
        y += Math.sin(dir) * step;
        z = Math.max(foot + 0.03, z + rise * step);
        dir += bend / steps;
        rise -= 0.25;
      }
    }
  }
  return withFront(m, pos, up, uv, mm, index);
}
