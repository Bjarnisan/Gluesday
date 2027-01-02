/**
 * Where a fold (raytrace/shape/grips.ts) meets the edge of its piece the outline has a small kink: bent there, the sheet was drawn in by some tenths of a mm, and the cut runs to it from either
 * side. Ruled on past the fold the edge said that nothing had happened to the paper. How the edge lifts and dips there comes with the height of the fold itself. Sizes by eye. Pure; mm of the
 * flat sheet.
 */
import { pointInRing, type Ring } from '../../geometry/polygon';
import type { Kink } from '../../raytrace/shape/kinks';
import { hashSeed, mulberry32 } from '../../util/random';
import { along, relay, toLine } from './corners';

type P = [number, number];
/** How far in, and over how much of the edge to each side. */
const DEEP_MM = [0.22, 0.48] as const, HALF_MM = [1.2, 2.2] as const;
/** An edge that is not straight there (a step, a corner) keeps its own shape: it may stray so far from the straight way. */
const STRAIGHT_MM = 0.2;

export interface Nicked { key: string; rings: Ring[]; /** Each: where the fold meets the edge, drawn in. */ at: P[]; /** The distance to the outline, mm, + inside, with that taken into account. */ edge: (d: number, u: number, v: number) => number }

/** Where a line crosses a ring: mm along the ring from its first point. */
function crossings(line: readonly P[], r: Ring): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey);
    for (let k = 1; k < line.length; k++) {
      const [px, py] = line[k - 1], dx = line[k][0] - px, dy = line[k][1] - py, det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((ax - px) * ey - (ay - py) * ex) / det, s = ((ax - px) * dy - (ay - py) * dx) / det;
      if (t >= 0 && t < 1 && s >= 0 && s < 1) out.push(run + s * l);
    }
    run += l;
  }
  return out;
}

export function nicked(rings: readonly Ring[], folds: readonly Kink[], seed: number): Nicked | null {
  const cuts: { ring: number; s0: number; s1: number; line: P[]; gone: Ring; at: P; half: number }[] = [], r = mulberry32(hashSeed(seed, 'nicks'));
  for (const k of folds) if (!k.beside) rings.forEach((g, ring) => {
    const at = along(g);
    for (const s of crossings(k.at, g)) {
      const deep = DEEP_MM[0] + (DEEP_MM[1] - DEEP_MM[0]) * r(), half = HALF_MM[0] + (HALF_MM[1] - HALF_MM[0]) * r(), s0 = s - half, s1 = s + half, a = at(s0), b = at(s1), c = at(s), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (Array.from({ length: 9 }, (_, i) => at(s0 + ((i + 0.5) * 2 * half) / 9)).some((p) => toLine([a, b], p[0], p[1]) > STRAIGHT_MM) || cuts.some((e) => Math.hypot(e.at[0] - c[0], e.at[1] - c[1]) < e.half + half + 0.5)) continue;
      let n: P = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      if (!pointInRing(c[0] + n[0] * 0.6, c[1] + n[1] * 0.6, g)) n = [-n[0], -n[1]];
      const tip: P = [c[0] + n[0] * deep, c[1] + n[1] * deep], line: P[] = [a, tip, b];
      cuts.push({ ring, s0, s1, line, gone: [a, c, b, tip], at: tip, half });
    }
  });
  if (!cuts.length) return null;
  const out = rings.map((g) => g.slice() as Ring);
  relay(out, cuts);
  return {
    key: `nicks ${cuts.map((c) => `${c.at[0].toFixed(2)},${c.at[1].toFixed(2)}`).join(';')}`, rings: out, at: cuts.map((c) => c.at),
    edge: (d, u, v) => {
      for (const c of cuts) {
        if (Math.hypot(u - c.at[0], v - c.at[1]) > c.half + 1) continue;
        const to = toLine(c.line, u, v);
        d = pointInRing(u, v, c.gone) ? Math.min(d, -to) : Math.min(d, to);
      }
      return d;
    },
  };
}
