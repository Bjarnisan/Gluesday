/**
 * The folded-over slivers a dull, loose pair of scissors leaves along an edge (references/01-scissors-cuts NOTES 1g), for
 * pieces made from now on (drawV 5, CutParams.lips).
 *
 * The snips mark them on the line they are cutting (cut/snips.ts). Everything that happens to the outline afterwards (jogs,
 * chews, notches, straight snips) moved the edge away from under them, so one could stand out past the paper as a loose curl,
 * or lie across a notch as half a ring. Here each is laid on the edge the piece ends with: its fold along a straight stretch of
 * that edge, its own cut side two or three straight snips inside the paper. Where the paper it sat on was cut away, it went
 * with it.
 */
import { pointInRings, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';

/** How deep a sliver lies on the face, and how long its fold is (mm). */
const DEEP_MM = [0.35, 1.2] as const;
const LONG_MM = [2.5, 7] as const;
/** How far the edge under the fold may be from straight (mm). */
const STRAIGHT_MM = 0.25;
/** A sliver whose stretch of edge is this far from the final outline went with the offcut (mm). */
const GONE_MM = 2.5;

interface Spot { ring: Ring; arc: number[]; total: number; s: number; d: number }

function nearestSpot(rings: readonly Ring[], x: number, y: number): Spot | null {
  let best: Spot | null = null;
  for (const ring of rings) {
    const arc = [0];
    for (let i = 1; i <= ring.length; i++) arc.push(arc[i - 1] + Math.hypot(ring[i % ring.length][0] - ring[i - 1][0], ring[i % ring.length][1] - ring[i - 1][1]));
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      const t = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
      const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
      if (!best || d < best.d) best = { ring, arc, total: arc[ring.length], s: arc[i] + t * Math.sqrt(l), d };
    }
  }
  return best;
}

function pointAt(sp: Spot, s: number): Vec2 {
  const u = ((s % sp.total) + sp.total) % sp.total, n = sp.ring.length;
  let i = 0;
  while (i < n - 1 && sp.arc[i + 1] < u) i++;
  const a = sp.ring[i], b = sp.ring[(i + 1) % n], f = (u - sp.arc[i]) / (sp.arc[i + 1] - sp.arc[i] || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** Lays every sliver of `flaps` on the edge of `rings` (px). Each comes out as [fold end, cut corner, cut corner, fold end]. */
export function layLips(flaps: readonly Ring[], rings: readonly Ring[], pxPerMm: number, seed: number): Ring[] {
  const mm = pxPerMm, out: Ring[] = [];
  flaps.forEach((f, k) => {
    if (f.length < 3) return;
    const p = f[0], q = f[f.length - 1], len0 = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!(len0 > 0)) return;
    const sp = nearestSpot(rings, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    if (!sp || sp.d > GONE_MM * mm) return;
    let deep0 = 0;
    for (const v of f) deep0 = Math.max(deep0, Math.abs((v[0] - p[0]) * (q[1] - p[1]) - (v[1] - p[1]) * (q[0] - p[0])) / len0);
    const rng = new Rng(hashSeed(seed, 'lip', k));
    for (let len = Math.min(LONG_MM[1] * mm, Math.max(LONG_MM[0] * mm, len0)); len >= LONG_MM[0] * mm - 1e-6; len -= 0.5 * mm) {
      const a = pointAt(sp, sp.s - len / 2), b = pointAt(sp, sp.s + len / 2);
      const dx = b[0] - a[0], dy = b[1] - a[1], chord = Math.hypot(dx, dy);
      if (chord < 0.9 * len) continue;
      let nx = -dy / chord, ny = dx / chord;
      if (!pointInRings((a[0] + b[0]) / 2 + nx * 0.6 * mm, (a[1] + b[1]) / 2 + ny * 0.6 * mm, rings)) { nx = -nx; ny = -ny; }
      // how far the edge itself lies inside (+) and outside the chord
      let least = 0, most = 0;
      for (let i = 1; i < 12; i++) {
        const v = pointAt(sp, sp.s - len / 2 + (len * i) / 12), d = (v[0] - a[0]) * nx + (v[1] - a[1]) * ny;
        least = Math.min(least, d);
        most = Math.max(most, d);
      }
      if (most - least > STRAIGHT_MM * mm) continue;
      // the fold just inside the edge, everywhere along it
      const in_ = most + 0.04 * mm;
      const P: Vec2 = [a[0] + nx * in_, a[1] + ny * in_], Q: Vec2 = [b[0] + nx * in_, b[1] + ny * in_];
      let deep = Math.min(DEEP_MM[1] * mm, Math.max(DEEP_MM[0] * mm, 0.6 * deep0));
      const t1 = rng.range(0.15, 0.4), t2 = rng.range(0.6, 0.85), less = rng.range(0.35, 0.8), first = rng.chance(0.5);
      for (let tries = 0; tries < 3; tries++, deep *= 0.65) {
        const c = (t: number, d: number): Vec2 => [P[0] + (Q[0] - P[0]) * t + nx * d, P[1] + (Q[1] - P[1]) * t + ny * d];
        const c1 = c(t1, first ? deep : deep * less), c2 = c(t2, first ? deep * less : deep);
        const inside = [c1, c2, [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2], [(P[0] + c1[0]) / 2, (P[1] + c1[1]) / 2], [(Q[0] + c2[0]) / 2, (Q[1] + c2[1]) / 2]]
          .every((v) => pointInRings(v[0], v[1], rings));
        if (!inside) continue;
        const lip: Ring = [P, c1, c2, Q];
        if (signedArea(lip) < 0) lip.reverse();
        out.push(lip);
        return;
      }
    }
  });
  return out;
}
