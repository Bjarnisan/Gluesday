/**
 * The one shape the person who takes a photo is made of: a skin drawn over a row of rings. A finger, a palm, an arm, a chest and a head are
 * each one such skin, so no joint shows a seam and no part is a bare ball or stick. Canvas mm, y down, z up. Pure.
 */
import type { RtMaterial, V3 } from '../../scene';
import { unit, type Body } from '../things/mesh';
import { add, cross, dot, mul } from '../places/shapes';

/** One ring: its middle, and its two half axes (square to the way the loft goes, and to each other). */
export interface Ring {
  c: V3;
  a: V3;
  b: V3;
}

export interface Loft {
  name: string;
  rings: Ring[];
  look: RtMaterial;
  /** How much the radius goes in and out round each ring, share (hair). */
  wild?: number;
}

export const sub = (a: V3, b: V3): V3 => add(a, b, -1);
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const mix = (a: V3, b: V3, t: number): V3 => add(a, sub(b, a), t);

/** A point of a ring at angle t; k: blown up so much. */
const on = (r: Ring, t: number, k = 1): V3 => add(add(r.c, r.a, Math.cos(t) * k), r.b, Math.sin(t) * k);

/** Rounds off the two ends: a few rings that close like the tip of a finger, `deep` times as long as the end ring is wide. */
export function closed(rings: readonly Ring[], deep = 0.9): Ring[] {
  const cap = (end: Ring, next: Ring): Ring[] => {
    const out = unit(sub(end.c, next.c)), long = Math.min(len(end.a), len(end.b)) * deep;
    return [0.45, 0.75, 0.93, 1].map((s): Ring => {
      const k = Math.max(0.03, Math.sqrt(1 - s * s));
      return { c: add(end.c, out, long * s), a: mul(end.a, k), b: mul(end.b, k) };
    });
  };
  return [...cap(rings[0], rings[1]).reverse(), ...rings, ...cap(rings[rings.length - 1], rings[rings.length - 2])];
}

/** Rings along a way through `points`, smoothed, each as wide as `wide` says at the points; `side`: about where the first half axis lies. */
export function along(points: readonly V3[], wide: readonly (readonly [number, number])[], side: V3, per = 5): Ring[] {
  const n = points.length, at = (i: number): V3 => points[Math.max(0, Math.min(n - 1, i))];
  const spline = (i: number, t: number): V3 => {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    return [0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)) as V3;
  };
  const spots: { p: V3; w: [number, number] }[] = [];
  for (let i = 0; i + 1 < n; i++) for (let s = 0; s < per; s++) {
    const t = s / per;
    spots.push({ p: spline(i, t), w: [0, 1].map((k) => wide[i][k] + (wide[i + 1][k] - wide[i][k]) * t) as [number, number] });
  }
  spots.push({ p: points[n - 1], w: [wide[n - 1][0], wide[n - 1][1]] });
  let first = side;
  return spots.map(({ p, w }, i): Ring => {
    const way = unit(sub(spots[Math.min(spots.length - 1, i + 1)].p, spots[Math.max(0, i - 1)].p));
    // the side axis carried along, so that the skin does not twist
    first = unit(add(first, way, -dot(first, way)));
    return { c: p, a: mul(first, w[0]), b: mul(cross(way, first), w[1]) };
  });
}

/** The skin as triangles. `nu`: points round a ring. */
export function skin(body: Body, loft: Loft, nu = 24): void {
  const { rings, wild } = loft, nv = rings.length - 1;
  const rough = (i: number, j: number): number => {
    if (!wild) return 1;
    const h = Math.sin((i % nu) * 127.1 + j * 311.7) * 43758.5453;
    return 1 + wild * (2 * (h - Math.floor(h)) - 1);
  };
  const point = (i: number, j: number): V3 => on(rings[j], (i / nu) * 2 * Math.PI, rough(i, j));
  body.grid(nu, nv, (u, v) => {
    const i = Math.round(u * nu), j = Math.round(v * nv), round = sub(point(i + 1, j), point(i + nu - 1, j)), up = sub(point(i, Math.min(nv, j + 1)), point(i, Math.max(0, j - 1)));
    let n = cross(round, up);
    const out = sub(point(i, j), rings[j].c);
    if (len(n) < 1e-9) n = sub(rings[j].c, rings[j ? j - 1 : j + 1].c);
    else if (dot(n, out) < 0) n = mul(n, -1);
    return { p: point(i, j), n };
  }, () => loft.look);
}
