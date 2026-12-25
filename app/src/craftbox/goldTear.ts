/**
 * The line of a tear right across a card (docs/GOLD_AND_POST.md 1): it is made once, when the card is mended, and kept in the
 * card point by point. Pure; canvas px.
 */
import type { Vec2 } from '../model/types';
import { hashSeed } from '../util/random';

const rnd = (seed: number, k: number | string): number => hashSeed(seed, 'tear', k) / 4294967296;

/** Value noise in [-1, 1] along a line, `s` in units of its period. */
export function wave(seed: number, key: string, s: number): number {
  const i = Math.floor(s), f = s - i, u = f * f * (3 - 2 * f);
  const at = (j: number) => rnd(seed, `${key}${j}`) * 2 - 1;
  return at(i) * (1 - u) + at(i + 1) * u;
}

/** Points every `step` along the line. */
export function resample(line: readonly Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], l = Math.hypot(bx - ax, by - ay);
    let at = 0;
    while (l - at >= left) {
      at += left;
      left = step;
      out.push([ax + ((bx - ax) * at) / l, ay + ((by - ay) * at) / l]);
    }
    left -= l - at;
  }
  const last = line[line.length - 1], end = out[out.length - 1];
  if (Math.hypot(last[0] - end[0], last[1] - end[1]) > step * 0.3) out.push(last);
  return out;
}

/** Moved sideways by `off(s mm)`. */
export function sideways(line: readonly Vec2[], pxPerMm: number, off: (mm: number, i: number) => number): Vec2[] {
  let s = 0;
  return line.map(([x, y], i) => {
    if (i) s += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]) / pxPerMm;
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, d = off(s, i) * pxPerMm;
    return [x - (dy / l) * d, y + (dx / l) * d];
  });
}

/** The fine wander every tear has: fibres let go a little to one side or the other. */
const jag = (seed: number) => (s: number): number => 0.75 * wave(seed, 'mid', s / 6) + 0.3 * wave(seed, 'fine', s / 1.7) + 0.1 * wave(seed, 'tiny', s / 0.6);

const round = (l: Vec2[]): Vec2[] => l.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);

/** A tear from edge to edge of a w x h card through `at`: across the shorter way, a little askew. */
export function tearThrough(w: number, h: number, pxPerMm: number, at: Vec2, seed: number): Vec2[] {
  const down = w >= h * 0.9;
  const a = (down ? Math.PI / 2 : 0) + (rnd(seed, 'angle') - 0.5) * 0.7;
  const ux = Math.cos(a), uy = Math.sin(a);
  const x = Math.min(w * 0.92, Math.max(w * 0.08, at[0])), y = Math.min(h * 0.92, Math.max(h * 0.08, at[1]));
  // how far to the card's edge, both ways
  const reach = (sx: number, sy: number) => Math.min(sx > 0 ? (w - x) / sx : sx < 0 ? -x / sx : Infinity, sy > 0 ? (h - y) / sy : sy < 0 ? -y / sy : Infinity);
  const fwd = reach(ux, uy) + 4 * pxPerMm, back = reach(-ux, -uy) + 4 * pxPerMm;
  const straight = resample([[x - ux * back, y - uy * back], [x + ux * fwd, y + uy * fwd]], 0.5 * pxPerMm);
  const wander = (s: number) => 4 * wave(seed, 'slow', s / 34) + 1.4 * wave(seed, 'bend', s / 13) + jag(seed)(s);
  const mid = wander(back / pxPerMm);
  // (the slow wander is nothing where it was clicked, so the tear goes through there)
  return round(sideways(straight, pxPerMm, (s) => wander(s) - mid * Math.exp(-(((s - back / pxPerMm) / 14) ** 2))));
}

/** A drawn line made into a tear: the jag of the fibres along it, and on to the card's edge where it was drawn close to it. */
export function tearAlong(points: readonly Vec2[], w: number, h: number, pxPerMm: number, seed: number): Vec2[] {
  const line = [...points];
  const near = 9 * pxPerMm;
  const toEdge = (p: Vec2, from: Vec2): Vec2 | null => {
    if (Math.min(p[0], p[1], w - p[0], h - p[1]) > near) return null;
    const dx = p[0] - from[0], dy = p[1] - from[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / l) * (near + 2 * pxPerMm), p[1] + (dy / l) * (near + 2 * pxPerMm)];
  };
  const step = 0.5 * pxPerMm, even = resample(line, step), back = Math.min(even.length - 1, 12);
  const a = toEdge(even[0], even[back]), b = toEdge(even[even.length - 1], even[even.length - 1 - back]);
  if (a) even.unshift(a);
  if (b) even.push(b);
  return round(sideways(resample(even, step), pxPerMm, jag(seed)));
}

/** One or two short cracks that run off the tear, where the card gave way a second time. Each starts on the tear. */
export function sideCracks(line: readonly Vec2[], pxPerMm: number, seed: number): { at: number; line: Vec2[] }[] {
  let len = 0;
  for (let i = 1; i < line.length; i++) len += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  len /= pxPerMm;
  if (len < 30) return [];
  const n = len > 90 && rnd(seed, 'two') < 0.7 ? 2 : 1;
  return Array.from({ length: n }, (_, k) => {
    const at = Math.floor(line.length * (n === 1 ? 0.3 + 0.4 * rnd(seed, 'where') : 0.2 + 0.4 * k + 0.2 * rnd(seed, `where${k}`)));
    const p = line[at], q = line[Math.min(line.length - 1, at + 8)], o = line[Math.max(0, at - 8)];
    const a = Math.atan2(q[1] - o[1], q[0] - o[0]) + (rnd(seed, `side${k}`) < 0.5 ? -1 : 1) * (0.6 + 0.6 * rnd(seed, `turn${k}`));
    const far = (7 + 15 * rnd(seed, `far${k}`)) * pxPerMm;
    const straight = resample([p, [p[0] + Math.cos(a) * far, p[1] + Math.sin(a) * far]], 0.5 * pxPerMm);
    const bent = sideways(straight, pxPerMm, (s) => (jag(seed + k + 1)(s) + 2 * wave(seed + k, 'crack', s / 11)) * Math.min(1, s / 3));
    return { at, line: bent };
  });
}
