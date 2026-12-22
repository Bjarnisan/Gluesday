/**
 * Rips (DOC-140, 158, 165): where the tear runs, how it moves, and what stays on the card.
 */
import { clamp, clamp01, lerp, type Pt } from './types';
import { hashSeed, mulberry32 } from '../util/random';
import { SAWTOOTH_MM, type PaperFx } from './paperFx';

// ---- the path -----------------------------------------------------------------------------------------------------------

export interface RipPathArgs {
  /** A point the tear goes through and the way it is pulled (radians). */
  through: Pt;
  heading: number;
  /** Half the length to cover on both sides of `through`, mm. */
  reachMm: number;
  /** Grain angle on the card, radians. */
  grainAngle: number;
  paper: Pick<PaperFx, 'grain' | 'sawtooth' | 'tearFibreMm'>;
  seed: number;
  stepMm?: number;
}

/** Smallest turn from the line direction `a` to the line direction `b` (both without a sense), -pi/2..pi/2. */
const turnTo = (a: number, b: number): number => {
  let d = (b - a) % Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  if (d < -Math.PI / 2) d += Math.PI;
  return d;
};

/**
 * The tear as a line of points from one side to the other. It starts off the way it is pulled and is drawn towards the grain
 * in proportion to the grain's strength; along the grain it runs straight, across it wanders, and newsprint and wrapping
 * paper tear in 2.5 mm teeth there.
 */
export function ripPath(a: RipPathArgs): Pt[] {
  const step = a.stepMm ?? 1.25;
  const n = Math.max(4, Math.ceil(a.reachMm / step));
  const side = (sign: 1 | -1): Pt[] => {
    const rng = mulberry32(hashSeed(a.seed, 'path', sign));
    let [x, y] = a.through;
    let h = a.heading;
    let wander = 0;
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const off = turnTo(h, a.grainAngle);
      h += off * (1 - Math.exp(-(step / 22) * a.paper.grain * 1.6));
      const across = Math.abs(Math.sin(turnTo(h, a.grainAngle)));
      const rough = 0.05 + 0.16 * (a.paper.grain > 0 ? lerp(0.4, 0.5 + a.paper.grain, across) : 0.4);
      wander = wander * 0.86 + (rng() - 0.5) * rough * 2;
      const dir = h + wander + (sign < 0 ? Math.PI : 0);
      x += Math.cos(dir) * step;
      y += Math.sin(dir) * step;
      let ox = 0;
      if (a.paper.sawtooth) {
        const p = ((i + 1) * step) / SAWTOOTH_MM;
        ox = (Math.abs(((p % 1) + 1) % 1 - 0.5) * 2 - 0.5) * 0.9 * across;
      }
      const jag = (rng() - 0.5) * 0.35 * Math.min(2, a.paper.tearFibreMm) + ox;
      out.push([x - Math.sin(h) * jag, y + Math.cos(h) * jag]);
    }
    return out;
  };
  return [...side(-1).reverse(), a.through, ...side(1)];
}

/** Mean angle between a path and the grain, radians 0..pi/2, weighted by length. */
export function offGrain(path: readonly Pt[], grainAngle: number): number {
  let sum = 0, len = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0], dy = path[i][1] - path[i - 1][1];
    const l = Math.hypot(dx, dy);
    sum += Math.abs(turnTo(Math.atan2(dy, dx), grainAngle)) * l;
    len += l;
  }
  return len ? sum / len : 0;
}

/** The part of the plane left of a path as one big polygon (for clipping). `far` mm = beyond everything. */
export function sidePolygon(path: readonly Pt[], far: number, left: boolean): Pt[] {
  const a = path[0], b = path[path.length - 1];
  const h = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const s = left ? -1 : 1;
  const u: Pt = [Math.cos(h) * far, Math.sin(h) * far];
  const v: Pt = [-Math.sin(h) * far * s, Math.cos(h) * far * s];
  return [[a[0] - u[0], a[1] - u[1]], ...path.map((p): Pt => [p[0], p[1]]), [b[0] + u[0], b[1] + u[1]], [b[0] + u[0] + v[0], b[1] + u[1] + v[1]], [a[0] - u[0] + v[0], a[1] - u[1] + v[1]]];
}

export function inRings(rings: readonly (readonly Pt[])[], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

/** Beyond anything on or around a card, mm. */
export const FAR_MM = 20_000;

/**
 * What lies left of the path. This is THE test of what stayed on the card: the scrap, the hole in the piece and the picture
 * that is clipped with `sidePolygon` are all this one polygon.
 */
export function leftOf(path: readonly Pt[]): (p: Pt) => boolean {
  const poly = [sidePolygon(path, FAR_MM, true)];
  // away from the wiggles the side of the straight line through both ends decides (the same answer, much sooner)
  const [ax, ay] = path[0], [bx, by] = path[path.length - 1];
  const l = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (by - ay) / l, ny = -(bx - ax) / l;
  let lo = 0, hi = 0;
  for (const [x, y] of path) {
    const d = (x - ax) * nx + (y - ay) * ny;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return (p) => {
    const d = (p[0] - ax) * nx + (p[1] - ay) * ny;
    if (d > hi + 1e-6) return true;
    if (d < lo - 1e-6) return false;
    return inRings(poly, p[0], p[1]);
  };
}
export const leftOfPath = (path: readonly Pt[], p: Pt): boolean => leftOf(path)(p);

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export function ringBounds(rings: readonly (readonly Pt[])[]): Bounds {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 };
}

/** A grid of points inside an outline: enough to weigh areas. */
export function areaSamples(rings: readonly (readonly Pt[])[], n = 32): Pt[] {
  const b = ringBounds(rings);
  const out: Pt[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = lerp(b.x0, b.x1, (i + 0.5) / n), y = lerp(b.y0, b.y1, (j + 0.5) / n);
      if (inRings(rings, x, y)) out.push([x, y]);
    }
  return out;
}

const shift = (path: readonly Pt[], dx: number, dy: number): Pt[] => path.map(([x, y]) => [x + dx, y + dy]);

/**
 * A tear across `rings` that leaves `share` of the area on its left. `from` = the corner being pulled: the left part is the
 * one farthest from it (the last to come off, so the part that stays glued). The path keeps its shape; only its place is
 * searched, so the same seed always tears alike.
 */
export function ripToShare(a: { rings: readonly (readonly Pt[])[]; from: Pt; share: number; grainAngle: number; paper: RipPathArgs['paper']; seed: number }): Pt[] {
  const b = ringBounds(a.rings);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const diag = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  const rng = mulberry32(hashSeed(a.seed, 'rip'));
  const pull = Math.atan2(cy - a.from[1], cx - a.from[0]) + (rng() - 0.5) * 0.7;
  // heading so that the far side of the pull is on the left (left = side < 0 in y-down card space)
  const base = ripPath({ through: [cx, cy], heading: pull + Math.PI / 2, reachMm: diag * 0.75 + 4, grainAngle: a.grainAngle, paper: a.paper, seed: a.seed, stepMm: Math.max(0.6, Math.min(1.25, diag / 40)) });
  const far: Pt = [cx + Math.cos(pull) * diag * 4, cy + Math.sin(pull) * diag * 4];
  const path = leftOfPath(base, far) ? base : [...base].reverse();
  const pts = areaSamples(a.rings, 24);
  if (!pts.length) return path;
  let lo = -diag, hi = diag;
  for (let k = 0; k < 11; k++) {
    const m = (lo + hi) / 2;
    const left = leftOf(shift(path, Math.cos(pull) * m, Math.sin(pull) * m));
    const got = pts.reduce((n, q) => n + (left(q) ? 1 : 0), 0) / pts.length;
    if (got > a.share) lo = m;
    else hi = m;
  }
  const m = (lo + hi) / 2;
  return shift(path, Math.cos(pull) * m, Math.sin(pull) * m);
}

/**
 * The torn edge of a small bite around `at` (a tip or corner of the outline): a ragged ring that takes at most `share` of the
 * area, so only what is near that point. It runs so that the bit is on its left, like the side of any other tear.
 */
export function biteAt(a: { rings: readonly (readonly Pt[])[]; at: Pt; share: number; paper: RipPathArgs['paper']; seed: number }): Pt[] {
  const rng = mulberry32(hashSeed(a.seed, 'bite'));
  const N = 72;
  const phase = [rng() * 7, rng() * 7];
  const fibre = Math.min(2, a.paper.tearFibreMm);
  const shape = Array.from({ length: N }, (_, i) => {
    const t = -(i / N) * 2 * Math.PI;
    return { t, wave: 1 + 0.14 * Math.sin(3 * t + phase[0]) + 0.08 * Math.sin(7 * t + phase[1]), jag: (rng() - 0.5) * 0.45 * fibre };
  });
  const ring = (r: number): Pt[] => shape.map((s): Pt => {
    const d = Math.max(0.1, r * s.wave + s.jag);
    return [a.at[0] + Math.cos(s.t) * d, a.at[1] + Math.sin(s.t) * d];
  });
  // the ring is a star around `at`: each sample falls inside from one radius on, so the share is read off those radii
  const from = areaSamples(a.rings, 48)
    .map(([x, y]) => {
      const turn = ((-Math.atan2(y - a.at[1], x - a.at[0]) / (2 * Math.PI)) % 1 + 1) % 1;
      const s = shape[Math.round(turn * N) % N];
      return (Math.hypot(x - a.at[0], y - a.at[1]) - s.jag) / s.wave;
    })
    .sort((p, q) => p - q);
  const path = ring(Math.max(1, from[Math.floor(a.share * from.length)] ?? 1));
  return [...path, path[0]];
}

export const leftShare =(rings: readonly (readonly Pt[])[], path: readonly Pt[]): number => {
  const pts = areaSamples(rings);
  return pts.length ? pts.filter(leftOf(path)).length / pts.length : 0;
};

// ---- the crack ---------------------------------------------------------------------------------------------------------

export interface CrackArgs {
  lengthMm: number;
  /** How long the tear takes, ms. */
  ms: number;
  /** 0 unhurried .. 1 brisk: bigger jumps, shorter waits. */
  tempo: number;
  seed: number;
}
/** Steps of the crack tip: at `t` ms it has reached `at` mm, and it runs there during the `run` ms before. */
export interface CrackStep {
  t: number;
  at: number;
  run: number;
}

/** The final run: this share of the length, in this many ms. */
const FINAL_SHARE: readonly [number, number] = [0.46, 0.6];
const FINAL_MS = 15;
const JUMP_MS = 7;

/**
 * Real tears creep in jumps with waits between them, then let go. Jump sizes follow s^-1.5 exp(-s / xi), with xi growing from
 * 0.5 to 10 mm as the tear commits (faster hands: larger xi, shorter waits). Everything is fixed by the seed.
 */
export function crackSteps(a: CrackArgs): CrackStep[] {
  const L = Math.max(0.1, a.lengthMm);
  const rng = mulberry32(hashSeed(a.seed, 'crack'));
  const creep = L * (1 - lerp(FINAL_SHARE[0], FINAL_SHARE[1], rng()));
  const jumps: number[] = [];
  let at = 0;
  while (at < creep && jumps.length < 60) {
    const xi = lerp(0.5, 10, at / creep) * (1 + a.tempo);
    // a draw from s^-1.5 above s0, kept with probability exp(-s / xi)
    const s0 = Math.max(0.12, L / 260);
    let s = s0;
    for (let k = 0; k < 8; k++) {
      s = s0 / Math.pow(1 - rng() * 0.999, 2);
      if (rng() < Math.exp(-(s - s0) / xi)) break;
      s = s0;
    }
    s = Math.min(s, creep - at, L * 0.12);
    at += s;
    jumps.push(at);
  }
  // no more jumps than can be seen: neighbours merge into one
  const most = Math.max(2, Math.min(9, Math.floor((a.ms - FINAL_MS) / 24)));
  const keep = jumps.length <= most ? jumps : Array.from({ length: most }, (_, i) => jumps[Math.min(jumps.length - 1, Math.round(((i + 1) * jumps.length) / most) - 1)]);
  if (keep.length) keep[keep.length - 1] = creep;
  const time = a.ms - FINAL_MS;
  const waits = keep.map(() => 0.4 + rng());
  // one wait is long enough to see: at least 52 ms (two whole frames wherever they fall), or a third of the time
  const long = Math.floor(rng() * keep.length);
  const hold = Math.min(time * 0.6, Math.max(52 + JUMP_MS + (1 - a.tempo) * 20, time * 0.3));
  const rest = waits.reduce((s, w, i) => s + (i === long ? 0 : w), 0) || 1;
  let t = 0;
  const out: CrackStep[] = [];
  keep.forEach((pos, i) => {
    t += i === long ? hold : ((time - hold) * waits[i]) / rest;
    out.push({ t: Math.min(t, time), at: pos, run: JUMP_MS });
  });
  out.push({ t: a.ms, at: L, run: FINAL_MS });
  return out;
}

/** How far the crack has run after `t` ms, mm. Never goes back. */
export function crackAt(steps: readonly CrackStep[], t: number): number {
  let from = 0;
  for (const s of steps) {
    if (t >= s.t) {
      from = s.at;
      continue;
    }
    const start = s.t - s.run;
    return t <= start ? from : lerp(from, s.at, clamp01((t - start) / s.run));
  }
  return from;
}

/** Opening of a tear at `behind` mm behind its tip: the two lips part like bent beams (about x^1.5). */
export const gapAt = (behind: number, spreadMm: number, lengthMm: number): number => (behind <= 0 ? 0 : spreadMm * Math.pow(Math.min(1, behind / lengthMm), 1.5));
