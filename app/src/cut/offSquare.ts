/**
 * A hand does not cut a square corner (CUT-NEW-1; pieces made from now on, drawV 4). Each straight side that meets another at
 * about a right angle is turned a little about its middle, by the maker's skill; the corner is where the two turned lines meet.
 * Curves, points and sharp stars are left as they are. A perfect hand (God-like) turns nothing.
 */
import { rdpIndices, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';

/** How far a side is turned (degrees, the usual), at the five levels. A corner is off by the two sides' turns together. */
const TURN_DEG = [3.6, 2.4, 1.1, 0.25, 0];
/** ... and never is an end of a side moved by more than this (mm). */
const MOST_MM = [3.5, 2.4, 1.3, 0.35, 0];

const at = (table: number[], ladder: number): number => {
  const t = Math.min(1, Math.max(0, ladder)) * 4, i = Math.min(3, Math.floor(t));
  return table[i] + (table[i + 1] - table[i]) * (t - i);
};

/** A straight side: from point `from` to point `to` of the ring (indices; `to` may be smaller, going round). */
interface Side {
  from: number;
  to: number;
  /** Arc length (px) at its two ends, the second always larger. */
  s0: number;
  s1: number;
  dir: Vec2;
}

/** The ring with its square corners off square, the same number of points. The same ring where there is nothing to do. */
export function offSquareRing(ring: Ring, pxPerMm: number, marginMm: number, ladder: number, seed: number): Ring {
  const deg = at(TURN_DEG, ladder), mm = pxPerMm, n = ring.length;
  if (!(deg > 0) || n < 8) return ring;
  const kept = rdpIndices(ring, 0.8 * mm, true);
  if (kept.length < 3) return ring;
  const arc = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) arc[i] = arc[i - 1] + Math.hypot(ring[i % n][0] - ring[i - 1][0], ring[i % n][1] - ring[i - 1][1]);
  const P = arc[n];
  const sideOf = (from: number, to: number): Side => {
    const dx = ring[to][0] - ring[from][0], dy = ring[to][1] - ring[from][1], L = Math.hypot(dx, dy) || 1;
    return { from, to, s0: arc[from], s1: arc[to] + (to <= from ? P : 0), dir: [dx / L, dy / L] };
  };
  // stretches between kept points; two that carry straight on are one side (a wavering line is split in two)
  let parts = kept.map((i, k) => sideOf(i, kept[(k + 1) % kept.length]));
  const straight = (a: Side, b: Side) => a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] > Math.cos((7 * Math.PI) / 180) && a.to === b.from;
  for (let k = 0; k < parts.length && parts.length > 3; k++) {
    const j = (k + 1) % parts.length;
    if (!straight(parts[k], parts[j])) continue;
    parts[k] = sideOf(parts[k].from, parts[j].to);
    parts.splice(j, 1);
    k = Math.max(-1, k - 2);
  }
  parts = parts.filter((q) => q.s1 - q.s0 >= 9 * mm).sort((a, b) => a.s0 - b.s0);
  const m = parts.length;
  if (m < 2) return ring;
  // square corners: one side ends near where the next begins, at about a right angle
  const gap = (4 + 2 * Math.abs(marginMm)) * mm;
  const square = parts.map((a, k) => {
    const b = parts[(k + 1) % m];
    let d = b.s0 - a.s1;
    while (d < -1e-6) d += P;
    const cos = a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1];
    return d <= gap && Math.abs(cos) < Math.sin((11 * Math.PI) / 180);
  });
  if (!square.some(Boolean)) return ring;
  const rng = new Rng(hashSeed(seed, 'off-square'));
  const sign = rng.chance(0.5) ? 1 : -1, most = at(MOST_MM, ladder) * mm;
  /** Each side's turned line: its middle, its new direction, and the tangent of the turn. */
  const lines = parts.map((q, k) => {
    const half = Math.hypot(ring[q.to][0] - ring[q.from][0], ring[q.to][1] - ring[q.from][1]) / 2;
    const turns = square[k] || square[(k + m - 1) % m];
    // (mostly the other way round from the side before, so that two corners are not both nearly square)
    const way = sign * (k % 2 ? -1 : 1) * (rng.chance(0.2) ? -1 : 1), size = deg * rng.range(0.55, 1.45);
    const tan = turns ? way * Math.min(Math.tan((size * Math.PI) / 180), most / Math.max(1, half)) : 0;
    const mid: Vec2 = [(ring[q.from][0] + ring[q.to][0]) / 2, (ring[q.from][1] + ring[q.to][1]) / 2];
    const nrm: Vec2 = [-q.dir[1], q.dir[0]];
    return { mid, half, tan, nrm, dir: [q.dir[0] + nrm[0] * tan, q.dir[1] + nrm[1] * tan] as Vec2 };
  });
  const atStart: Vec2[] = lines.map((l) => [-l.nrm[0] * l.tan * l.half, -l.nrm[1] * l.tan * l.half]);
  const atEnd: Vec2[] = lines.map((l) => [l.nrm[0] * l.tan * l.half, l.nrm[1] * l.tan * l.half]);
  const meet = (p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 => {
    const den = d[0] * e[1] - d[1] * e[0], t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
    return [p[0] + d[0] * t, p[1] + d[1] * t];
  };
  for (let k = 0; k < m; k++) {
    if (!square[k]) continue;
    const j = (k + 1) % m, a = lines[k], b = lines[j];
    const was = meet(a.mid, parts[k].dir, b.mid, parts[j].dir), now = meet(a.mid, a.dir, b.mid, b.dir);
    atEnd[k] = atStart[j] = [now[0] - was[0], now[1] - was[1]];
  }
  // the whole ring follows: straight along each side from one end to the other, and between the sides likewise
  const knots: { s: number; d: Vec2 }[] = [];
  parts.forEach((q, k) => knots.push({ s: q.s0, d: atStart[k] }, { s: q.s1, d: atEnd[k] }));
  const first = knots[0].s;
  return ring.map((p, i) => {
    const s = arc[i] < first ? arc[i] + P : arc[i];
    let k = knots.length - 1;
    while (k > 0 && knots[k].s > s) k--;
    const a = knots[k], b = knots[(k + 1) % knots.length];
    const to = k + 1 < knots.length ? b.s : b.s + P;
    const t = to > a.s ? Math.min(1, (s - a.s) / (to - a.s)) : 0;
    return [p[0] + a.d[0] + (b.d[0] - a.d[0]) * t, p[1] + a.d[1] + (b.d[1] - a.d[1]) * t];
  });
}
