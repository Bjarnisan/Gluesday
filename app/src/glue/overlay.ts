/**
 * Glue that sits ON TOP of a piece's edge (drawn after the paper): glitter-glue beads squeezed
 * along the cut edge, hot-glue blobs that climbed over the edge. Built lazily on the CPU per piece
 * version, at cell resolution (~0.25 mm), and drawn with the glue surface shader.
 */
import type { BuiltPiece } from '../build/types';
import { Rng, hashSeed } from '../util/random';
import { GlueField } from './field';
import { lobeTail, renderHot, type HotLobe, type HotTail } from './hotGlue';
import { lerp, noise1 } from './noise';
import { countOf, messCountScale } from './painters';
import { hotOverdose } from './hotEnds';

export interface OverlayMap {
  data: Uint8ClampedArray;
  /** Low-res size (cells). */
  w: number;
  h: number;
  /** Piece texels per cell. */
  cell: number;
}

/** Walk a ring from vertex `start` for `lenPx` of arc length; returns texel points. */
function walkRing(ring: [number, number][], start: number, lenPx: number): [number, number][] {
  const out: [number, number][] = [ring[start]];
  let acc = 0;
  const n = ring.length;
  for (let k = 0; k < n && acc < lenPx; k++) {
    const a = ring[(start + k) % n];
    const b = ring[(start + k + 1) % n];
    acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.push(b);
  }
  return out;
}

/** Resample a polyline to roughly `step` spacing. */
function resample(pts: [number, number][], step: number): [number, number][] {
  if (pts.length < 2) return pts;
  const out: [number, number][] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    let t = step - carry;
    while (t <= L) {
      out.push([ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L]);
      t += step;
    }
    carry = L - (t - step);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function buildOverlayMap(piece: BuiltPiece, pxPerMm: number): OverlayMap | null {
  const type = piece.look.glue.type;
  if (type !== 'glitter-glue' && type !== 'hot-glue') return null;
  const M = piece.look.glue.mess;
  const A = piece.look.glue.amount;
  const rng = new Rng(hashSeed(piece.seed, 'glue-overlay', type));
  const rings = piece.rings.map((r) => r.map(([x, y]) => [x - piece.x, y - piece.y] as [number, number]));
  const total = rings.reduce((s, r) => s + r.length, 0);
  if (!total) return null;
  const f = new GlueField({ width: piece.width, height: piece.height, pxPerMm, maxCells: 400_000 });
  f.setNoShape();
  let perimeterPx = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    perimeterPx += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const perimMm = perimeterPx / pxPerMm;
  // discrete mess scales with the piece size (a word of 80 letters ~ one piece of the same size)
  let area2 = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const cnt = messCountScale(Math.abs(area2) / 2 / (pxPerMm * pxPerMm));
  const pick = () => {
    // ring weighted by vertex count, then a random start vertex
    let k = rng.int(0, total - 1);
    for (const r of rings) {
      if (k < r.length) return { ring: r, start: k };
      k -= r.length;
    }
    return { ring: rings[0], start: 0 };
  };
  let painted = false;
  if (type === 'glitter-glue') {
    // decorative / squeezed beads over the edge: none for a careful gluer
    const nSeg = countOf(rng, ((perimMm / 120) * lerp(0, 2.5, M) + rng.range(0, 1.5) * M) * Math.min(1, cnt * 1.5));
    for (let s = 0; s < nSeg; s++) {
      const { ring, start } = pick();
      const len = Math.min(perimMm * 0.5, rng.range(6, 30) * lerp(0.6, 1.4, A)) * pxPerMm;
      const pts = resample(walkRing(ring, start, len), 0.4 * pxPerMm);
      if (pts.length < 2) continue;
      const w0 = rng.range(0.7, 1.3) * lerp(0.8, 1.25, A);
      const seed = rng.int(0, 1 << 30);
      for (let i = 1; i < pts.length; i++) {
        const t = i / (pts.length - 1);
        // bead wobbles across the edge and tapers at both ends
        const taper = Math.min(1, t * 6, (1 - t) * 6);
        const r = w0 * (0.75 + 0.5 * noise1(i * 0.35, seed)) * (0.45 + 0.55 * taper);
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const nx = -(by - ay), ny = bx - ax;
        const nl = Math.hypot(nx, ny) || 1;
        const off = (noise1(i * 0.2, seed + 9) - 0.5) * 0.9;
        const ox = (nx / nl) * off, oy = (ny / nl) * off;
        f.capsule(ax / pxPerMm + ox, ay / pxPerMm + oy, bx / pxPerMm + ox, by / pxPerMm + oy, r, { surf: 1, height: 0.55 + 0.4 * taper, glit: 1 });
        painted = true;
      }
    }
  } else {
    // hot glue that climbed over the edge: rounded blobs centred on it (some with a nozzle tail)
    const nBlobs = countOf(rng, (M * rng.range(1, 5) + (M > 0.3 ? 1 : 0)) * cnt * Math.max(0, hotOverdose(piece.look.cut?.skill ?? 0.5) - 0.6));
    const ringsMm = rings.map((r) => r.map(([x, y]) => [x / pxPerMm, y / pxPerMm] as [number, number]));
    const lobes: HotLobe[] = [];
    const tails: HotTail[] = [];
    for (let b = 0; b < nBlobs; b++) {
      const { ring, start } = pick();
      const n = ring.length;
      if (n < 4) continue;
      const [x, y] = ring[start];
      const p0 = ring[(start - 2 + n) % n], p1 = ring[(start + 2) % n];
      const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      let nx = -(p1[1] - p0[1]) / tl, ny = (p1[0] - p0[0]) / tl;
      // outward = away from the paper (even-odd test a little way along the normal)
      if (pointInRings(ringsMm, x / pxPerMm + nx * 0.4, y / pxPerMm + ny * 0.4)) {
        nx = -nx;
        ny = -ny;
      }
      const r = rng.range(1.1, 2.4) * lerp(0.85, 1.15, A);
      const off = r * rng.range(0.1, 0.45);
      const L: HotLobe = {
        x: x / pxPerMm + nx * off,
        y: y / pxPerMm + ny * off,
        a: r * rng.range(1.3, 2.6),
        b: r * rng.range(0.6, 0.9),
        ang: Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.3,
        T: Math.min(2, Math.max(0.55, r * rng.range(0.4, 0.7))),
      };
      lobes.push(L);
      if (rng.chance(0.35)) tails.push(lobeTail(rng, L, Math.atan2(ny, nx) + rng.gauss(), 1).tail);
    }
    if (lobes.length) {
      renderHot(f, { lobes, tails, seed: rng.int(0, 1 << 30), wobble: 0.35, tuck: false });
      painted = true;
    }
  }
  if (!painted) return null;
  if (type !== 'hot-glue') f.fadeBorder(1);
  return { data: f.toRGBALow(), w: f.w, h: f.h, cell: f.cell };
}

/** Even-odd point-in-rings test (mm). */
export function pointInRings(rings: [number, number][][], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
