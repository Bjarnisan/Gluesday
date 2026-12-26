/**
 * The shape of one crease or pucker (model/pinches.ts), the same for every view. Pure; mm, x to the right, y down.
 *
 * A crease looks like this because the sheet was bent past what its fibres stand: two faces that now meet at an angle, a narrow round ridge
 * between them, and along the ridge the top fibres broken in short stretches. The faces come back to flat some 10-20 mm away, one sooner than the
 * other. A pucker is paper that was pulled or poked at one spot: a low bump with a few short folds running out of it.
 *
 * A perfect hand knocks it exactly where it was drawn: straight, one ridge. A clumsy one bends it as it goes, and a very clumsy one leaves a
 * second short fold beside it.
 */
import type { Pinch } from '../model/pinches';
import { fbm2D } from '../geometry/noise';
import { hashSeed, mulberry32 } from '../util/random';

export interface PinchShape {
  /** How far the paper stands up there, mm (never below the sheet). */
  z(x: number, y: number): number;
  /** Broken fibres on the ridge, 0..1. */
  line(x: number, y: number): number;
  /** Close enough to the ridge to need fine detail. */
  near(x: number, y: number): boolean;
  /** Everything it touches: x0, y0, x1, y1. */
  box: [number, number, number, number];
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The slope of a face beside the ridge, mm per mm. */
export const creaseSlope = (much: number): number => 0.035 + 0.19 * clamp01(much);
/** How far from the ridge a face has come back to flat, mm. */
export const creaseReach = (much: number): number => 9 + 9 * clamp01(much);
/** Half the width of the round of the ridge, mm. */
const ROUND_MM = 0.25;

interface Fold {
  ax: number; ay: number; ux: number; uy: number; len: number;
  /** Where it runs beside the straight line from end to end, mm. */
  off(u: number): number;
  slope: number;
  /** Reach of the two faces. */
  left: number; right: number;
  seed: number;
  much: number;
  mess: number;
  /** A second, lesser one. */
  faint: number;
}

function folds(p: Pinch, ax: number, ay: number, bx: number, by: number): Fold[] {
  const len = Math.hypot(bx - ax, by - ay);
  if (!(len > 0.5)) return [];
  const mess = 1 - clamp01(p.skill), seed = hashSeed(p.n, 'crease'), r = mulberry32(seed);
  const amp = mess ** 1.3 * Math.min(2.6, 0.4 + 0.02 * len), fine = 0.3 * mess ** 1.5;
  const phase = 40 * r();
  const main: Fold = {
    ax, ay, ux: (bx - ax) / len, uy: (by - ay) / len, len,
    off: mess > 0 ? (u) => amp * 3.5 * fbm2D(u / 26 + phase, 0.5, seed, 1, 1) + fine * 2 * fbm2D(u / 5 + phase, 7.5, seed ^ 5, 1, 1) : () => 0,
    slope: creaseSlope(p.much),
    // (no sheet gives the same to both sides)
    left: creaseReach(p.much) * (0.8 + 0.15 * r()), right: creaseReach(p.much) * (1.1 + 0.25 * r()),
    seed, much: clamp01(p.much), mess, faint: 1,
  };
  if (mess < 0.7) return [main];
  // (a very clumsy hand: a second short fold that leaves the first at a slant)
  const t = 0.25 + 0.4 * r(), turn = (r() < 0.5 ? -1 : 1) * (0.3 + 0.35 * r()), l2 = len * (0.2 + 0.2 * r());
  const sx = ax + main.ux * len * t, sy = ay + main.uy * len * t, c = Math.cos(turn), s = Math.sin(turn);
  return [main, { ...main, ax: sx, ay: sy, ux: main.ux * c - main.uy * s, uy: main.ux * s + main.uy * c, len: l2, off: (u) => amp * fbm2D(u / 9, 3.5, seed ^ 9, 1, 1), slope: 0.55 * main.slope, left: 0.6 * main.left, right: 0.6 * main.right, seed: seed ^ 0x77, faint: 0.7 }];
}

/** Where a spot lies against a fold: along it, and how far to the side of its ridge. */
const place = (f: Fold, x: number, y: number): [number, number] => {
  const dx = x - f.ax, dy = y - f.ay, u = dx * f.ux + dy * f.uy;
  return [u, dy * f.ux - dx * f.uy - f.off(u)];
};

function foldZ(f: Fold, x: number, y: number): number {
  const [u, v] = place(f, x, y);
  // (the bend goes on a little past the drawn ends, and dies there)
  if (u < -7 || u > f.len + 7) return 0;
  const reach = v < 0 ? f.left : f.right, d = Math.sqrt(v * v + ROUND_MM * ROUND_MM) - ROUND_MM;
  if (d >= reach) return 0;
  const high = (f.slope * 0.5 * (f.left + f.right)) / 2;
  const taper = smooth(-7, Math.min(9, 0.45 * f.len), Math.min(u, f.len - u));
  return high * taper * (1 - d / reach) ** 2;
}

function foldLine(f: Fold, x: number, y: number): number {
  const [u, v] = place(f, x, y);
  if (u < 0 || u > f.len || v < -1.2 || v > 1.2) return 0;
  // where the fibres gave way: stretches of a few mm, fewer of them after a light knock; its width comes and goes
  const open = smooth(-0.12, 0.12, fbm2D(u / 3.4, 1.5, f.seed ^ 0x2b, 1, 2) + 0.24 * f.much - 0.1);
  if (!open) return 0;
  const half = (0.09 + 0.14 * f.much) * (0.6 + 0.9 * clamp01(0.5 + 1.5 * fbm2D(u / 1.3, 4.5, f.seed ^ 0x3d, 1, 1))) * f.faint;
  const wander = (0.025 + 0.12 * f.mess) * 2 * fbm2D(u / 2.2, 9.5, f.seed ^ 0x4f, 1, 1);
  // (a fibre more or less: the edge of the line is ragged)
  const tooth = 0.07 * fbm2D(x / 0.35, y / 0.35, f.seed ^ 0x61, 1, 1);
  const ends = smooth(0, Math.min(7, 0.3 * f.len), Math.min(u, f.len - u));
  const deep = 0.45 + 0.55 * clamp01(0.5 + 1.6 * fbm2D(u / 2.1, 6.5, f.seed ^ 0x67, 1, 1));
  return clamp01((half + tooth - Math.abs(v - wander)) / 0.16 + 0.5) * open * deep * ends;
}

function creaseShape(p: Pinch, ax: number, ay: number, bx: number, by: number): PinchShape | null {
  const all = folds(p, ax, ay, bx, by);
  if (!all.length) return null;
  const far = Math.max(...all.map((f) => Math.max(f.left, f.right))) + 8;
  return {
    z: (x, y) => all.reduce((z, f) => Math.max(z, foldZ(f, x, y)), 0),
    line: (x, y) => all.reduce((n, f) => Math.max(n, foldLine(f, x, y) * f.faint), 0),
    near: (x, y) => all.some((f) => { const [u, v] = place(f, x, y); return u > -5 && u < f.len + 5 && Math.abs(v) < 1.6; }),
    box: [Math.min(ax, bx) - far, Math.min(ay, by) - far, Math.max(ax, bx) + far, Math.max(ay, by) + far],
  };
}

function puckerShape(p: Pinch, cx: number, cy: number): PinchShape {
  const much = clamp01(p.much), mess = 1 - clamp01(p.skill), seed = hashSeed(p.n, 'pucker'), r = mulberry32(seed);
  const R = 3.2 + 3.6 * much, high = 0.25 + 0.85 * much;
  const lean = Math.PI * r(), c = Math.cos(lean), s = Math.sin(lean), squash = 0.62 + 0.25 * r();
  const n = 2 + Math.floor(1.5 * r() + mess), turn = 6.283 * r();
  const rays = Array.from({ length: n }, (_, i) => {
    const a = turn + (6.283 * i) / n + (0.5 + 0.9 * mess) * (r() - 0.5);
    return { c: Math.cos(a), s: Math.sin(a), long: R * (1.7 + 1.1 * r()), high: high * (0.1 + 0.14 * r()), bend: (r() - 0.5) * (0.1 + 0.2 * mess), k: i };
  });
  const rayAt = (k: (typeof rays)[number], x: number, y: number): [number, number] => {
    const t = (x - cx) * k.c + (y - cy) * k.s;
    return [t, (y - cy) * k.c - (x - cx) * k.s - (k.bend * t * t) / k.long - 0.35 * mess * fbm2D(t / 2.2, k.k + 0.5, seed ^ 0x19, 1, 1)];
  };
  const far = 3.2 * R;
  return {
    z(x, y) {
      const dx = x - cx, dy = y - cy;
      if (Math.abs(dx) > far || Math.abs(dy) > far) return 0;
      const lump = 1 + 0.3 * mess * fbm2D(x / 2.6, y / 2.6, seed ^ 0x33, 1, 2);
      const q = (((dx * c + dy * s) / R) ** 2 + ((dy * c - dx * s) / (R * squash)) ** 2) * lump * lump;
      const core = high * Math.exp(-1.4 * q);
      let ridge = 0;
      for (const k of rays) {
        const [t, v] = rayAt(k, x, y);
        if (t <= 0 || t >= k.long) continue;
        const d = Math.sqrt(v * v + ROUND_MM * ROUND_MM) - ROUND_MM, wide = 0.7 + 1.6 * (t / k.long);
        ridge = Math.max(ridge, k.high * Math.exp(-((d / wide) ** 2)) * smooth(0, 0.3 * k.long, t) * (1 - t / k.long));
      }
      return core + ridge * (1 - core / high);
    },
    line(x, y) {
      let most = 0;
      for (const k of rays) {
        const [t, v] = rayAt(k, x, y);
        if (t < 0.25 * R || t > 0.7 * k.long || Math.abs(v) > 0.6) continue;
        const open = smooth(-0.05, 0.15, fbm2D(t / 1.6, k.k + 3.5, seed ^ 0x55, 1, 2) + 0.2 * much - 0.24);
        most = Math.max(most, open * clamp01((0.05 + 0.08 * much - Math.abs(v)) / 0.12 + 0.5) * (1 - t / (0.7 * k.long)));
      }
      return 0.5 * most;
    },
    near: (x, y) => Math.hypot(x - cx, y - cy) < 2 * R,
    box: [cx - far, cy - far, cx + far, cy + far],
  };
}

/** All of a sheet's, in the frame `to` gives: it takes the sheet's own coordinates (model/pinches.ts) to mm with y down. Null: none. */
export function pinchShape(list: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number]): PinchShape | null {
  const all: PinchShape[] = [];
  for (const p of list ?? []) {
    const [ax, ay] = to(p.x, p.y);
    if (p.kind === 'pucker') all.push(puckerShape(p, ax, ay));
    else {
      const [bx, by] = to(p.x2!, p.y2!), one = creaseShape(p, ax, ay, bx, by);
      if (one) all.push(one);
    }
  }
  if (!all.length) return null;
  const inside = (s: PinchShape, x: number, y: number): boolean => x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3];
  const most = (f: (s: PinchShape) => (x: number, y: number) => number) => (x: number, y: number): number => all.reduce((n, s) => (inside(s, x, y) ? Math.max(n, f(s)(x, y)) : n), 0);
  return {
    z: most((s) => s.z),
    line: most((s) => s.line),
    near: (x, y) => all.some((s) => inside(s, x, y) && s.near(x, y)),
    box: all.reduce<[number, number, number, number]>((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])], [Infinity, Infinity, -Infinity, -Infinity]),
  };
}

/**
 * Broken fibres on a paper of this colour (sRGB 0..255): paler than the paper, of its own hue, on colour and print. On near white there is
 * nothing paler to show, and what one sees is the grain of the break, a trace darker. Never a white line.
 */
export function fibreColour(r: number, g: number, b: number): [number, number, number] {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const white = smooth(190, 232, lum), up = (v: number): number => v + (232 - v) * 0.3 + 6;
  const mix = (v: number): number => Math.min(255, up(v) * (1 - white) + v * 0.93 * white);
  return [mix(r), mix(g), mix(b)];
}
