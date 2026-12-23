/**
 * Crumpling (DOC-165, 167..169): one crease network per seed, used for the crumple that is shown, for the ball, and for the
 * damage on a piece that is put back. This is the only place it is defined.
 *
 * The network is made by splitting: a facet (large ones more often) is cut by a straight crease, again and again. That gives
 * facets like real flattened paper: about four corners, a third of them triangles, and a wide spread of sizes. Crumpling a
 * second time just goes on splitting, so old creases stay where they were.
 */
import { hashSeed, mulberry32 } from '../util/random';
import { clamp, clamp01, lerp, smooth, type Pt } from './types';
import { paperFx } from './paperFx';
import type { PaperTypeId } from '../model/types';

// ---- ball size ------------------------------------------------------------------------------------------------------------

/** Diameter of the ball a sheet makes, mm (L = the square root of its area): softer than a cube law because it traps air. */
export const ballDiameterMm = (lengthMm: number, tightness = 1): number => (lengthMm >= 66 ? 36 * Math.pow(lengthMm / 212, 0.8) : (14 * lengthMm) / 66) * tightness;

/** 0.75 tight .. 1.25 loose; an unhurried hand may leave it as open as 2. */
export function tightnessOf(seed: number, tempo: number): number {
  const rng = mulberry32(hashSeed(seed, 'tightness'));
  const base = 0.75 + 0.5 * rng();
  return tempo < 0.35 && rng() < 0.4 ? lerp(base, 2, rng()) : base;
}

/** Below this a piece is a soft wad rather than a ball. */
export const WAD_MM = 25;

// ---- crease network --------------------------------------------------------------------------------------------------------

export interface Facet {
  /** Points of the outline into `points`, in order. `corner[i]` false = a neighbour's crease ends there on a straight side. */
  ring: number[];
  corner: boolean[];
}
export interface CreaseNetwork {
  points: Pt[];
  facets: Facet[];
  /** Creases as pairs of points into `points`, oldest first. */
  creases: { a: Pt; b: Pt }[];
  /** Total crease length per area, 1/mm. */
  density: number;
}

/** How much crease there is after the 1st, 2nd ... crumple, relative to the first. */
export const RECRUMPLE = [1, 1.83, 2.53, 3.1, 3.69] as const;
export const recrumpleFactor = (count: number): number => RECRUMPLE[clamp(Math.round(count), 1, RECRUMPLE.length) - 1];
/** Share of creases with a small kink. */
const KINK = 0.06;

const area = (pts: readonly Pt[], ring: readonly number[]): number => {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += pts[ring[j]][0] * pts[ring[i]][1] - pts[ring[i]][0] * pts[ring[j]][1];
  return s / 2;
};

export interface NetworkArgs {
  wMm: number;
  hMm: number;
  /** Crease length per area to reach, 1/mm. */
  density: number;
  /** Creases lean towards the grain by its strength (0..1). */
  grainAngle?: number;
  grain?: number;
  seed: number;
  maxFacets?: number;
}

/** A box of wMm x hMm centred on 0, 0, divided by creases. The same seed gives the same creases, a higher density just more. */
export function creaseNetwork(a: NetworkArgs): CreaseNetwork {
  const rng = mulberry32(hashSeed(a.seed, 'creases'));
  const w = Math.max(1, a.wMm) / 2, h = Math.max(1, a.hMm) / 2;
  const points: Pt[] = [[-w, -h], [w, -h], [w, h], [-w, h]];
  const facets: Facet[] = [{ ring: [0, 1, 2, 3], corner: [true, true, true, true] }];
  const creases: CreaseNetwork['creases'] = [];
  const total = 4 * w * h;
  const most = a.maxFacets ?? 400;
  let length = 0;
  for (let guard = 0; guard < most * 6 && length / total < a.density && facets.length < most; guard++) {
    // a random line meets a facet about as often as it is wide: choose by the square root of the area
    const weight = facets.map((f) => Math.sqrt(Math.abs(area(points, f.ring))));
    let u = rng() * weight.reduce((s, x) => s + x, 0);
    let k = 0;
    while (k < facets.length - 1 && u >= weight[k]) u -= weight[k++];
    let dir = rng() * Math.PI;
    if ((a.grain ?? 0) > 0) {
      // pull the direction towards the grain
      let d = ((a.grainAngle ?? 0) - dir) % Math.PI;
      if (d > Math.PI / 2) d -= Math.PI;
      if (d < -Math.PI / 2) d += Math.PI;
      dir += d * 0.45 * (a.grain ?? 0) * rng();
    }
    const uOff = rng(), uKink = rng(), uSide = rng();
    const cut = splitFacet(points, facets[k], dir, uOff, uKink < KINK ? (uSide - 0.5) * 0.36 : 0);
    if (!cut) continue;
    // the new end points also lie on the neighbours' sides
    for (const e of cut.ends)
      facets.forEach((f, j) => {
        if (j === k) return;
        for (let i = 0; i < f.ring.length; i++) {
          const p = f.ring[i], q = f.ring[(i + 1) % f.ring.length];
          if ((p === e.a && q === e.b) || (p === e.b && q === e.a)) {
            f.ring.splice(i + 1, 0, e.at);
            f.corner.splice(i + 1, 0, false);
            break;
          }
        }
      });
    facets.splice(k, 1, ...cut.parts);
    for (let i = 1; i < cut.line.length; i++) {
      const p = points[cut.line[i - 1]], q = points[cut.line[i]];
      creases.push({ a: p, b: q });
      length += Math.hypot(p[0] - q[0], p[1] - q[1]);
    }
  }
  return { points, facets, creases, density: length / total };
}

/** Cuts a facet along a line at `u` of its width; null when that would leave a sliver. Adds the new points to `points`. */
function splitFacet(points: Pt[], f: Facet, dir: number, u: number, kink: number): { parts: [Facet, Facet]; ends: { at: number; a: number; b: number }[]; line: number[] } | null {
  const nx = -Math.sin(dir), ny = Math.cos(dir);
  const d = f.ring.map((i) => points[i][0] * nx + points[i][1] * ny);
  const lo = Math.min(...d), hi = Math.max(...d);
  const c = lo + (hi - lo) * (0.04 + 0.92 * u);
  const hits: { i: number; p: Pt }[] = [];
  for (let i = 0; i < f.ring.length; i++) {
    const j = (i + 1) % f.ring.length;
    if (d[i] > c === d[j] > c) continue;
    const t = (c - d[i]) / (d[j] - d[i]);
    const a = points[f.ring[i]], b = points[f.ring[j]];
    if (t < 1e-3 || t > 1 - 1e-3) return null;
    hits.push({ i, p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)] });
  }
  if (hits.length !== 2) return null;
  const [h0, h1] = hits;
  const i0 = points.push(h0.p) - 1;
  const i1 = points.push(h1.p) - 1;
  const line = [i0, i1];
  if (kink) {
    const l = Math.hypot(h1.p[0] - h0.p[0], h1.p[1] - h0.p[1]);
    line.splice(1, 0, points.push([(h0.p[0] + h1.p[0]) / 2 + nx * l * kink, (h0.p[1] + h1.p[1]) / 2 + ny * l * kink]) - 1);
  }
  const mid = line.slice(1, -1);
  const n = f.ring.length;
  const walk = (from: number, to: number): { r: number[]; c: boolean[] } => {
    const r: number[] = [], c2: boolean[] = [];
    for (let i = (from + 1) % n; ; i = (i + 1) % n) {
      r.push(f.ring[i]);
      c2.push(f.corner[i]);
      if (i === to) break;
    }
    return { r, c: c2 };
  };
  const A = walk(h0.i, h1.i), B = walk(h1.i, h0.i);
  const parts: [Facet, Facet] = [
    { ring: [i0, ...A.r, i1, ...[...mid].reverse()], corner: [true, ...A.c, true, ...mid.map(() => true)] },
    { ring: [i1, ...B.r, i0, ...mid], corner: [true, ...B.c, true, ...mid.map(() => true)] },
  ];
  if (kink && parts.some((p) => area(points, p.ring) * area(points, f.ring) <= 0)) return null;
  return { parts, ends: [{ at: i0, a: f.ring[h0.i], b: f.ring[(h0.i + 1) % n] }, { at: i1, a: f.ring[h1.i], b: f.ring[(h1.i + 1) % n] }], line };
}

/** What the facet gate measures: share of triangles, mean corners per facet, spread of ln(area). */
export function facetStats(n: CreaseNetwork): { triangles: number; corners: number; sigmaLnArea: number } {
  const c = n.facets.map((f) => f.corner.filter(Boolean).length);
  const ln = n.facets.map((f) => Math.log(Math.max(1e-6, Math.abs(area(n.points, f.ring)))));
  const mean = ln.reduce((s, v) => s + v, 0) / ln.length;
  return { triangles: c.filter((v) => v === 3).length / c.length, corners: c.reduce((s, v) => s + v, 0) / c.length, sigmaLnArea: Math.sqrt(ln.reduce((s, v) => s + (v - mean) ** 2, 0) / ln.length) };
}

// ---- damage ---------------------------------------------------------------------------------------------------------------

export interface CrumpleDamage {
  creases: CreaseNetwork['creases'];
  density: number;
  /** Size of the flattened piece next to the original (0.95-0.98). */
  size: number;
}
/**
 * A piece crumpled into a ball and flattened out again shows this much more crease than the first crumple's network: the
 * density the facets are judged at (DOC-168: a third triangles, a wide spread of sizes).
 */
export const FLATTENED = 1.6;
/** The first crumple's crease length per area, 1/mm, for a paper. */
export const firstDensity = (paper: PaperTypeId): number => 1.7 / paperFx(paper).creaseMm;

/** The scars of a piece that was crumpled `count` times. `seed` = Outcome.seed of its first crumple. */
export function crumpleDamage(seed: number, paper: PaperTypeId, wMm: number, hMm: number, count = 1, grainAngle = 0): CrumpleDamage {
  const n = creaseNetwork({ wMm, hMm, density: firstDensity(paper) * recrumpleFactor(count), grainAngle, grain: paperFx(paper).grain, seed, maxFacets: 4000 });
  const u = mulberry32(hashSeed(seed, 'shrink'))();
  return { creases: n.creases, density: n.density, size: clamp(0.98 - 0.01 * u - 0.005 * (count - 1), 0.95, 0.98) };
}

// ---- the motion ------------------------------------------------------------------------------------------------------------

export interface CrumpleMesh {
  /** Flat place of each point (piece mm, centred), its place in the finished ball, and when it is pulled in (0..1). */
  flat: Pt[];
  ball: [number, number, number][];
  delay: number[];
  triangles: [number, number, number][];
  /** Edges that are creases (not the hidden lines inside a facet). */
  ballMm: number;
}

export function crumpleMesh(a: { wMm: number; hMm: number; areaMm2: number; paper: PaperTypeId; grainAngle: number; seed: number; tempo: number }): CrumpleMesh {
  const p = paperFx(a.paper);
  const rng = mulberry32(hashSeed(a.seed, 'ball'));
  // enough facets to read as paper, few enough to draw: the finest creases are for the damage, not for a 0.3 s motion
  const facetsWanted = clamp(Math.round((a.wMm * a.hMm) / (p.creaseMm * p.creaseMm * 2)), 9, 34);
  const net = creaseNetwork({ wMm: a.wMm, hMm: a.hMm, density: firstDensity(a.paper), grainAngle: a.grainAngle, grain: p.grain, seed: a.seed, maxFacets: facetsWanted });
  const flat = net.points.slice();
  const triangles: CrumpleMesh['triangles'] = [];
  for (const f of net.facets) {
    const c: Pt = [0, 0];
    for (const i of f.ring) {
      c[0] += net.points[i][0] / f.ring.length;
      c[1] += net.points[i][1] / f.ring.length;
    }
    if (f.ring.length === 3) {
      triangles.push([f.ring[0], f.ring[1], f.ring[2]]);
      continue;
    }
    const k = flat.push(c) - 1;
    for (let i = 0; i < f.ring.length; i++) triangles.push([k, f.ring[i], f.ring[(i + 1) % f.ring.length]]);
  }
  const ballMm = ballDiameterMm(Math.sqrt(Math.max(1, a.areaMm2)), tightnessOf(a.seed, a.tempo));
  const reach = Math.hypot(a.wMm, a.hMm) / 2;
  const ball = flat.map(([x, y]): [number, number, number] => {
    // corners are tucked in deepest: a point's place in the ball keeps its rough direction, not its distance
    const phi = Math.atan2(y, x) + (rng() - 0.5) * 2.4;
    const z = rng() * 2 - 1;
    const r = Math.sqrt(1 - z * z) * (0.55 + 0.45 * Math.sqrt(rng()));
    return [Math.cos(phi) * r, Math.sin(phi) * r, z];
  });
  let most = 1e-6;
  for (const q of ball) most = Math.max(most, Math.hypot(q[0], q[1]));
  for (const q of ball) for (let i = 0; i < 3; i++) q[i] = (q[i] / most) * (ballMm / 2);
  const delay = flat.map(([x, y]) => clamp01(0.25 + 0.75 * (1 - Math.hypot(x, y) / reach)) * 0.35 * (0.6 + 0.8 * rng()));
  return { flat, ball, delay, triangles, ballMm };
}

/** The points of the sheet when it is `k` (0 flat .. 1 ball) crumpled: x, y, z in mm. At 1 it stays: a ball does not spring back. */
export function crumpleAt(m: CrumpleMesh, k: number): [number, number, number][] {
  if (k <= 0) return m.flat.map(([x, y]) => [x, y, 0]);
  if (k >= 1) return m.ball.map((q) => [q[0], q[1], q[2]]);
  return m.flat.map(([x, y], i) => {
    const w = smooth((k - m.delay[i]) / (1 - m.delay[i]));
    const b = m.ball[i];
    // on the way in the sheet buckles upwards, most in the middle of the squeeze
    const buckle = Math.sin(Math.PI * w) * m.ballMm * (i % 2 ? 0.5 : 0.12);
    return [lerp(x, b[0], w), lerp(y, b[1], w), lerp(0, b[2], w) + buckle];
  });
}

/** Widest extent of a crumpled sheet seen from above, mm. */
export function extentMm(p: readonly (readonly [number, number, number])[]): number {
  let r = 0;
  for (const q of p) r = Math.max(r, Math.hypot(q[0], q[1]));
  return 2 * r;
}
