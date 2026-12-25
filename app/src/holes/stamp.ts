/**
 * The small picture of one poked hole: how open the paper is, and what the push did to the paper round it. Pure.
 *
 * A pointed tool pushes the paper apart: the front slopes down into the hole, the back stands up in a torn collar (`b` of the hole). A punch cuts:
 * a sharp line and a small burr. Lit from the upper left, as burnt rims are (burn/look.ts LIGHT).
 */
import { LIGHT } from '../burn/look';
import { sdfFromCoverage } from '../geometry/edt';
import { rasterizeCoverage } from '../geometry/raster';
import { fbm2D } from '../geometry/noise';
import type { Poke } from '../model/pokes';
import { turnBetween, type HoleShape } from './shape';

export interface StampPaper {
  /** The middle of the sheet, 0..1 in the picture's own (sRGB) values: what a torn rim shows. */
  core: readonly [number, number, number];
  thickMm: number;
}

export interface HoleStamp {
  w: number;
  h: number;
  /** 0 = paper .. 1 = open. */
  open: Float32Array;
  /** px to the rim, + inside the hole. */
  sdf: Float32Array;
  /** The paper's colour becomes colour x (1 - core) x lit + the core's colour x core x lit. */
  lit: Float32Array;
  core: Float32Array;
  /** 0..1: how much of the light the paper keeps from what lies under the hole. */
  shade: Float32Array;
}

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
/** The light falls this steeply: so many mm down for one sideways. */
const STEEP = 1.1;
/** What lies behind is this far under the sheet's lower face, mm. */
const GAP_MM = 0.3;

/** Farthest from the middle that a hole changes the paper, mm. */
export const reachMm = (s: HoleShape): number => s.far + Math.min(1.6, 0.45 + 0.75 * s.r);

/** `px`: the picture's px for one mm on the card, as a 2 x 2 matrix; (cx, cy): the hole's middle in it. */
export function holeStamp(q: Poke, s: HoleShape, paper: StampPaper, w: number, h: number, cx: number, cy: number, px: readonly [number, number, number, number]): HoleStamp {
  const n = w * h;
  const open = rasterizeCoverage([s.ring.map(([x, y]) => [cx + px[0] * x + px[1] * y, cy + px[2] * x + px[3] * y])], w, h);
  const sdf = sdfFromCoverage(open, w, h, 1);
  const det = px[0] * px[3] - px[1] * px[2], k = Math.sqrt(Math.abs(det));
  const inv = [px[3] / det, -px[1] / det, -px[2] / det, px[0] / det];
  const pointed = q.t !== 'punch', back = q.b === 1, r = s.r;
  // how far the paper is bent (mm, up = towards the eye), and over what width
  const sure = 0.6 + 0.4 * s.rough;
  const depth = !pointed ? (back ? 0.05 : -0.05) : back ? Math.min(0.8 * r, 0.14 + 0.38 * r) * sure : -Math.min(0.85 * r, 0.14 + 0.36 * r) * sure;
  const wide = !pointed ? 0.09 : back ? 0.1 + 0.2 * r : 0.12 + 0.27 * r;
  const seed = q.n % 9973;
  const high = new Float32Array(n), lit = new Float32Array(n), core = new Float32Array(n), shade = new Float32Array(n);
  const mmX = new Float32Array(n), mmY = new Float32Array(n);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = j * w + i, dx = i + 0.5 - cx, dy = j + 0.5 - cy;
      const x = (mmX[o] = inv[0] * dx + inv[1] * dy), y = (mmY[o] = inv[2] * dx + inv[3] * dy);
      const d = Math.max(0, -sdf[o]) / k;
      let by = 1;
      if (pointed) {
        const a = Math.atan2(y, x);
        by += s.lean.by * Math.cos(a - s.lean.a) + 0.5 * s.rough * fbm2D(2 * Math.cos(a) + 40, 2 * Math.sin(a), seed, 1.3, 2);
        // beside a tear the petals have nothing to hold them: they lie flatter in front, and gape at the back
        for (const t of s.tears) by *= 1 - (back ? 0.75 : 0.35) * Math.min(1, t.len / (0.4 * r)) * Math.exp(-((turnBetween(a, t.a) / 0.28) ** 2));
        // (a torn collar is of uneven height)
        if (back) by *= 1 + 0.6 * s.rough * fbm2D(x, y, seed + 5, 0.35, 2);
      }
      high[o] = depth * Math.max(0.1, by) * Math.exp(-d / wide);
    }
  const len = Math.hypot(LIGHT[0], LIGHT[1]), lx = LIGHT[0] / len, ly = LIGHT[1] / len;
  // one mm towards the light, in px
  const sx = px[0] * lx + px[1] * ly, sy = px[2] * lx + px[3] * ly;
  const seeAt = (a: Float32Array, x: number, y: number): number => a[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)];
  const deep = paper.thickMm + GAP_MM + (pointed && !back ? 0.5 * -depth : 0), throwMm = deep / STEEP;
  const small = clamp(r / 2.4), rimMm = pointed ? (back ? 0.16 + 0.2 * s.rough : 0.07 + 0.12 * s.rough) + 0.12 * paper.thickMm : 0.05 + 0.06 * s.rough;
  const rimMost = pointed ? 0.85 : 0.45;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = j * w + i, d = Math.max(0, -sdf[o]) / k;
      const x = mmX[o], y = mmY[o];
      // the slope, mm per mm on the card
      const gx = (high[j * w + Math.min(w - 1, i + 1)] - high[j * w + Math.max(0, i - 1)]) / 2, gy = (high[Math.min(h - 1, j + 1) * w + i] - high[Math.max(0, j - 1) * w + i]) / 2;
      const hx = gx * px[0] + gy * px[2], hy = gx * px[1] + gy * px[3];
      const direct = Math.max(0, 1 - (hx * lx + hy * ly) / STEEP) / Math.hypot(1, hx, hy);
      let v = 0.42 + 0.58 * Math.min(1.45, direct);
      if (back && pointed) {
        // the collar throws a shadow
        let over = 0;
        for (let t = 1; t <= 8; t++) over = Math.max(over, seeAt(high, i + sx * 0.14 * t, j + sy * 0.14 * t) - high[o] - 0.14 * t * STEEP);
        v *= 1 - 0.5 * clamp(over / 0.08);
      }
      if (!back) v *= 1 - (pointed ? 0.3 : 0.12) * Math.exp(-d / (pointed ? 0.14 : 0.06));
      const fib = fbm2D(x, y, seed + 11, 0.12, 2), wideHere = 0.75 + 1.1 * fbm2D(x, y, seed + 17, 0.5 + 0.5 * r, 1);
      const rim = clamp((rimMm * (1 + 0.7 * s.rough * fib) * (1 + (wideHere - 1) * s.rough) - d) / Math.max(0.05, 0.6 / k) + 0.5) * rimMost;
      core[o] = d > 3 * rimMm ? 0 : rim;
      if (s.flap && Math.hypot(x, y) < r && open[o] < 1) v *= 1 - 0.42 * clamp((r - Math.hypot(x, y)) / (0.6 * r)) - 0.1;
      if (q.t === 'pencil' && !back) v *= 1 - (0.2 + 0.18 * fib) * Math.exp(-d / 0.3) * (0.5 + 0.5 * s.rough);
      lit[o] = v;
      if (open[o] > 0) {
        let hid = 0;
        for (let t = 1; t <= 6; t++) hid += 1 - seeAt(open, i + (sx * throwMm * t) / 6, j + (sy * throwMm * t) / 6);
        const edge = Math.max(0, sdf[o]) / k;
        shade[o] = clamp(0.72 * (hid / 6) + (1 - small) * 0.3 + 0.35 * Math.exp(-edge / 0.16));
      }
    }
  return { w, h, open, sdf, lit, core, shade };
}
